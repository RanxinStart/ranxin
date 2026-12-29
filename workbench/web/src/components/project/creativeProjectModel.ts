import { parseMarkdown } from "@/lib/markdown";
import type { ArtifactKind, ArtifactView, ProjectDetail } from "@/types/workbench";

export interface StudioAsset {
  artifact: ArtifactView;
  title: string;
  description: string;
  filename: string;
  directory: string;
  groupTitle: string;
  groupPath: string;
  key: string;
  unmapped: boolean;
}

export interface StudioNode {
  key: string;
  title: string;
  description: string;
  kind: "project" | "work" | "group" | "resource";
  count: number;
  children: StudioNode[];
  asset?: StudioAsset;
}

export interface StudioRelation {
  from: string;
  to: string;
  label: string;
}

export interface StudioModel {
  root: StudioNode;
  works: StudioNode[];
  assets: StudioAsset[];
  highlights: StudioAsset[];
  relations: StudioRelation[];
  viewStatus: "ready" | "absent" | "invalid";
  overviewCopy?: { label: string; text: string };
}

export const studioKindLabels: Record<ArtifactKind, string> = {
  image: "图片",
  svg: "SVG",
  html: "HTML 页面",
  json: "JSON",
  video: "视频",
  file: "附件",
};

function resolveOverviewCopy(project: ProjectDetail): StudioModel["overviewCopy"] {
  const view = project.creativeView;
  const action = view?.status === "ready" ? view.data.overviewCopy : undefined;
  if (!action) return undefined;
  if (action.text !== undefined) return { label: action.label, text: action.text };
  // 只从本项目说明的同名唯一标题后读取完整的纯文本代码块，不读取任意路径。
  const blocks = parseMarkdown(project.brief.content);
  const matches = blocks.flatMap((block, index) =>
    block.type === "heading" &&
    block.children.length === 1 &&
    block.children[0]?.type === "text" &&
    block.children[0].value === action.briefHeading
      ? [index]
      : [],
  );
  if (matches.length !== 1 || matches[0] === undefined) return undefined;
  const block = blocks[matches[0] + 1];
  if (
    block?.type !== "code" ||
    block.lang !== "text" ||
    block.unclosed ||
    !block.value.trim() ||
    block.value.length > 16000
  )
    return undefined;
  return { label: action.label, text: block.value };
}

export function buildStudioModel(project: ProjectDetail): StudioModel {
  const viewStatus = project.creativeView?.status ?? "absent";
  const view = project.creativeView?.status === "ready" ? project.creativeView.data : undefined;
  const groups = new Map<string, StudioNode>(
    view?.groups.map((g) => [
      g.id,
      {
        key: `group:${g.id}`,
        count: 0,
        title: g.title,
        description: g.description ?? "",
        kind: g.parentId ? "group" : "work",
        children: [],
      },
    ]),
  );
  const works: StudioNode[] = [];
  for (const g of view?.groups ?? []) {
    const group = groups.get(g.id);
    const parent = g.parentId ? groups.get(g.parentId) : undefined;
    if (group) (parent?.children ?? works).push(group);
  }

  const fallback: StudioNode = {
    key: "system:unmapped",
    count: 0,
    kind: "group",
    title: "待整理",
    description: "尚未归入项目自定义集合，按已登记文件名和目录浏览。",
    children: [],
  };
  const groupPaths = new Map<StudioNode, string>();
  function indexGroupPath(node: StudioNode, parents: string) {
    const path = parents ? `${parents} ${node.title}` : node.title;
    groupPaths.set(node, path);
    for (const child of node.children) indexGroupPath(child, path);
  }
  for (const work of works) indexGroupPath(work, "");
  const inventory = new Map(project.artifacts.map((asset) => [asset.id, asset]));
  const mappings = new Map(view?.resources.map((mapping) => [mapping.artifactId, mapping]));
  // 已编目的资源按侧车文件顺序；未编目条目保持登记的实际更新时间顺序。
  const inventoryOrder = [
    ...(view?.resources.map((entry) => inventory.get(entry.artifactId)) ?? []),
    ...project.artifacts
      .filter((asset) => !mappings.has(asset.id))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.path.localeCompare(b.path)),
  ];
  const assets: StudioAsset[] = [];
  for (const artifact of inventoryOrder) {
    if (!artifact) continue;
    const mapping = mappings.get(artifact.id);
    const assigned = mapping ? groups.get(mapping.groupId) : undefined;
    const group = assigned ?? fallback;
    const sep = artifact.path.lastIndexOf("/");
    const filename = artifact.path.slice(sep + 1);
    const asset = {
      artifact,
      title: assigned ? (mapping?.title ?? artifact.title) : filename,
      description: mapping?.description ?? artifact.note,
      filename,
      directory: sep < 0 ? "项目根目录" : artifact.path.slice(0, sep),
      groupTitle: group.title,
      groupPath: groupPaths.get(group) ?? group.title,
      key: `asset:${artifact.id}`,
      unmapped: !assigned,
    };
    assets.push(asset);
    group.children.push({
      key: asset.key,
      kind: "resource",
      title: asset.title,
      description: asset.description,
      count: 1,
      children: [],
      asset,
    });
  }
  const root: StudioNode = {
    key: "system:project",
    title: project.title,
    kind: "project",
    description: view?.summary ?? "",
    children: fallback.children.length ? [...works, fallback] : works,
    count: 0,
  };
  function count(node: StudioNode): number {
    node.count = node.asset ? 1 : node.children.reduce((sum, child) => sum + count(child), 0);
    return node.count;
  }
  count(root);

  const byId = new Map(assets.map((entry) => [entry.artifact.id, entry]));
  const labels = new Map(view?.relationTypes?.map((item) => [item.id, item.label]));
  const relations: StudioRelation[] = [];
  for (const relation of view?.relations ?? []) {
    const from = groups.get(relation.from)?.key ?? byId.get(relation.from)?.key;
    const to = groups.get(relation.to)?.key ?? byId.get(relation.to)?.key;
    const label = labels.get(relation.typeId);
    if (from && to && label) relations.push({ from, to, label });
  }
  return {
    root,
    works,
    assets,
    highlights: (view?.highlights ?? []).flatMap((id) => byId.get(id) ?? []),
    relations,
    viewStatus,
    overviewCopy: resolveOverviewCopy(project),
  };
}

function studioSearchText(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s._/\\·・–—-]+/gu, " ")
    .trim();
}

export function studioAssetFilter(assets: StudioAsset[], query: string, kind: ArtifactKind | "") {
  const candidates = kind ? assets.filter((asset) => asset.artifact.kind === kind) : assets;
  const phrase = studioSearchText(query);
  if (!phrase) return [...candidates];
  const terms = phrase.split(" ");
  const ranked = candidates.flatMap((asset) => {
    const names = [
      asset.title,
      asset.artifact.title,
      asset.filename,
      asset.filename.replace(/\.[^.]+$/u, ""),
    ].map(studioSearchText);
    const path = studioSearchText(asset.artifact.path);
    const matches = (fields: string[]) =>
      terms.every((term) => fields.some((field) => field.includes(term)));

    if (names.includes(phrase) || path === phrase) return [{ asset, rank: 0 }];
    if (names.some((name) => name.includes(phrase))) return [{ asset, rank: 1 }];
    if (matches(names)) return [{ asset, rank: 2 }];
    const context = [
      ...names,
      path,
      studioSearchText(asset.groupPath),
      studioSearchText(studioKindLabels[asset.artifact.kind]),
    ];
    if (matches(context)) return [{ asset, rank: 3 }];
    if (matches([...context, studioSearchText(asset.description)])) return [{ asset, rank: 4 }];
    return [];
  });
  // 同档命中和空搜索保持项目自己的手工排序。
  return ranked.sort((a, b) => a.rank - b.rank).map(({ asset }) => asset);
}

export function assetsInBranch(node: StudioNode): StudioAsset[] {
  return node.asset ? [node.asset] : node.children.flatMap(assetsInBranch);
}

export function studioImageSource(entry: StudioAsset): string | undefined {
  const { kind, storage, previewUrl, fileState } = entry.artifact;
  return storage === "saved" && !fileState && (kind === "image" || kind === "svg")
    ? (previewUrl ?? undefined)
    : undefined;
}

export function buildStudioOverview(model: StudioModel) {
  const counts = new Map<ArtifactKind, number>();
  const highlightKeys = new Set(model.highlights.map((entry) => entry.key));
  let pendingCount = 0;
  let unmappedCount = 0;
  for (const entry of model.assets) {
    const { kind } = entry.artifact;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    if (entry.artifact.storage === "pending") pendingCount++;
    if (entry.unmapped) unmappedCount++;
  }
  const kinds = [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([kind, count]) => ({ kind, count, percent: (count / model.assets.length) * 100 }));

  const sampleLanes: StudioAsset[][] = [];
  const collections = model.works.map((node) => {
    // 缩略图来自本集合且已经登记，不把别的集合或未选的归档图当作封面。
    const images = assetsInBranch(node).filter(
      (item) =>
        studioImageSource(item) &&
        item.artifact.status !== "discarded" &&
        item.artifact.status !== "archived",
    );
    const sampleCandidates = images.filter((entry) => !highlightKeys.has(entry.key));
    sampleLanes.push([
      ...sampleCandidates.filter((entry) => entry.artifact.status === "selected"),
      ...sampleCandidates.filter((entry) => entry.artifact.status !== "selected"),
    ]);
    const cover =
      images.find((entry) => highlightKeys.has(entry.key)) ??
      images.find((entry) => entry.artifact.status === "selected") ??
      images[0];
    return { node, cover, childGroups: node.children.filter((child) => !child.asset) };
  });

  // 每轮先取各集合的一份，避免项目看板被资源最多的集合或重复精选填满。
  const samples: StudioAsset[] = [];
  const maxSamples = 5;
  for (let round = 0; round < maxSamples && samples.length < maxSamples; round++) {
    for (const lane of sampleLanes) {
      const entry = lane[round];
      if (entry) samples.push(entry);
      if (samples.length === maxSamples) break;
    }
  }

  const nodeTitles = new Map<string, string>();
  function indexTitles(node: StudioNode) {
    nodeTitles.set(node.key, node.title);
    for (const child of node.children) indexTitles(child);
  }
  indexTitles(model.root);
  const relationships = model.relations.slice(0, 3).flatMap((relation) => {
    const source = nodeTitles.get(relation.from);
    const target = nodeTitles.get(relation.to);
    return source && target ? [{ relation, source, target }] : [];
  });
  const recent = model.assets
    .map((entry) => ({ entry, time: Date.parse(entry.artifact.updatedAt) }))
    .filter(({ time }) => Number.isFinite(time))
    .sort((a, b) => b.time - a.time || a.entry.artifact.path.localeCompare(b.entry.artifact.path))
    .slice(0, 4)
    .map(({ entry }) => entry);

  return {
    kinds,
    collections,
    samples,
    relationships,
    recent,
    pendingCount,
    unmappedCount,
    illustratedHighlights: model.highlights.some(studioImageSource),
  };
}

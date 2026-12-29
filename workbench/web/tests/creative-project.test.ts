import { expect, test } from "bun:test";
import {
  buildStudioModel,
  buildStudioOverview,
  studioAssetFilter,
  studioImageSource,
} from "../src/components/project/creativeProjectModel";
import {
  branchPath,
  expandTopology,
  focusTopology,
  initialTopology,
  layoutTopology,
  locateTopology,
  studioHeadHeight,
  studioNodeWidth,
  toggleTopology,
} from "../src/components/project/creativeTopology";
import { studioFolderLocation } from "../src/components/project/studioResourceManagement";
import type { ArtifactView, ProjectDetail } from "../src/types/workbench";

function row(id: string, path: string, options: Partial<ArtifactView> = {}): ArtifactView {
  return {
    id,
    path,
    title: id,
    note: "",
    status: "discarded",
    storage: "saved",
    updatedAt: "2026-12-26T00:00:00Z",
    versionKey: "v0.0",
    versionConflict: false,
    kind: "html",
    fileUrl: "/file",
    previewUrl: null,
    ...options,
  };
}

const project: ProjectDetail = {
  id: "studio-example",
  title: "创作项目",
  status: "draft",
  createdAt: "2026-12-25T00:00:00Z",
  updatedAt: "2026-12-26T00:00:00Z",
  brief: { content: "", sha256: "", bytes: 0 },
  artifacts: [
    row("first", "html/v12/index.html"),
    row("other", "html/v8/index.html"),
    row("photo", "images/sample.png", { kind: "image" }),
    row("unlisted", "html/demo/index.html"),
  ],
  versions: [],
  snapshots: [],
  creativeView: {
    status: "ready",
    data: {
      schemaVersion: 1,
      summary: "项目展示说明",
      groups: [
        { id: "output", title: "展示入口" },
        { id: "demo", title: "示例网页", parentId: "output" },
        { id: "poster", title: "展示图" },
      ],
      resources: [
        { artifactId: "first", groupId: "demo", title: "交互展示", description: "项目指定名称" },
        { artifactId: "other", groupId: "demo", title: "验证页面" },
        { artifactId: "photo", groupId: "poster", title: "样图" },
      ],
      highlights: ["first"],
      relationTypes: [{ id: "ref", label: "辅助说明" }],
      relations: [
        { from: "first", to: "photo", typeId: "ref" },
        { from: "photo", to: "first", typeId: "ref" },
      ],
    },
  },
};

test("项目展示使用明确的集合与语义名，未编目资源保留名称和目录", () => {
  const model = buildStudioModel(project);
  expect(model.works.map((w) => w.title)).toEqual(["展示入口", "展示图"]);
  expect(model.highlights.map((a) => a.title)).toEqual(["交互展示"]);
  expect(model.root.children.map((w) => w.count)).toEqual([2, 1, 1]);
  expect(model.assets.at(-1)).toMatchObject({
    title: "index.html",
    directory: "html/demo",
    groupTitle: "待整理",
    unmapped: true,
  });
  expect(model.assets[0]?.artifact).toBe(project.artifacts[0]);
  expect(model.relations).toHaveLength(2);
  expect(studioAssetFilter(model.assets, "index.html demo", "html").map((a) => a.key)).toEqual([
    "asset:unlisted",
  ]);
  expect(studioAssetFilter(model.assets, "展示", "image")).toHaveLength(1);
});

test("文件名及展示标题优先于路径、祖先集合和长说明，所有检索词均须命中", () => {
  const data = project.creativeView;
  if (data?.status !== "ready") throw new Error("fixture creative view missing");
  const model = buildStudioModel({
    ...project,
    artifacts: [
      row("description", "html/showcase.html"),
      row("path", "html/WebGL/透明半身/canvas.html"),
      row("guess", "html/PixiJS-透明半身.html"),
      row("label", "html/canvas.html"),
      row("exact", "html/WebGL-透明半身.html"),
      row("image", "images/WebGL-透明半身.webp", { kind: "image" }),
    ],
    creativeView: {
      status: "ready",
      data: {
        ...data.data,
        resources: [
          {
            artifactId: "description",
            groupId: "demo",
            description: "旧版记录：WebGL 的透明半身渲染",
          },
          { artifactId: "path", groupId: "demo", title: "渲染视图" },
          { artifactId: "guess", groupId: "demo" },
          { artifactId: "label", groupId: "demo", title: "WebGL·透明半身试作" },
          { artifactId: "exact", groupId: "demo", title: "展示窗口" },
          { artifactId: "image", groupId: "poster" },
        ],
      },
    },
  });
  const ids = (query: string, kind: ArtifactView["kind"] | "" = "html") =>
    studioAssetFilter(model.assets, query, kind).map(({ artifact }) => artifact.id);
  expect(ids(" ＷｅｂＧＬ＿透明半身 ")).toEqual(["exact", "label", "path", "description"]);
  expect(ids("透明半身 WebGL")).toEqual(["label", "exact", "path", "description"]);
  expect(ids("HTML\\WebGL/透明半身/Canvas.HTML")).toEqual(["path", "label"]);
  expect(ids("展示入口 示例网页 渲染视图")).toEqual(["path"]);
  expect(ids("WebGL 不存在")).toEqual([]);
  expect(ids("webgl 透明半身", "image")).toEqual(["image"]);
  expect(ids("    ")).toEqual(["description", "path", "guess", "label", "exact"]);
  expect(ids("", "")).toEqual(["description", "path", "guess", "label", "exact", "image"]);
});

test("旧项目与无效配置不按状态、编号或重复文件名猜测归属", () => {
  for (const status of ["absent", "invalid"] as const) {
    const model = buildStudioModel({
      ...project,
      creativeView: status === "absent" ? { status } : { status, message: "invalid" },
    });
    expect(model.viewStatus).toBe(status);
    expect(model.works).toEqual([]);
    expect(model.highlights).toEqual([]);
    expect(model.root.children[0]?.title).toBe("待整理");
    expect(model.assets.every((item) => item.unmapped)).toBe(true);
    expect(
      model.assets
        .filter((item) => item.title === "index.html")
        .map((item) => item.directory)
        .sort(),
    ).toEqual(["html/demo", "html/v12", "html/v8"]);
  }
});

test("聚焦只打开当前分支的直接子节点，失焦保留，手动折叠直到重新聚焦", () => {
  const { root } = buildStudioModel(project);
  const output = root.children[0];
  const other = root.children[1];
  if (!output || !other) throw new Error("fixture groups missing");
  const initial = initialTopology(root, []);
  const focused = focusTopology(initial, output);
  expect(focused.open.has(output.key)).toBe(true);
  expect(focused.open.has("group:demo")).toBe(false);
  const switched = focusTopology(focused, other);
  expect(switched.open.has(output.key)).toBe(true);
  const manual = toggleTopology(switched, output);
  expect(manual.open.has(output.key)).toBe(false);
  expect(focusTopology(manual, output)).toBe(manual);
  expect(focusTopology(focusTopology(manual, other), output).open.has(output.key)).toBe(true);
});

test("图外定位打开目标路径，非目标分支与已打开状态不变", () => {
  const model = buildStudioModel(project);
  const state = initialTopology(model.root, []);
  expect(locateTopology(state, model.root, "asset:missing")).toBe(state);
  const located = locateTopology(state, model.root, "asset:first");
  expect(located.focused).toBe("asset:first");
  expect([...located.open]).toEqual(["system:project", "group:output", "group:demo"]);
  expect(layoutTopology(model.root, located, model.relations).byKey.has("asset:first")).toBe(true);
});

test("轮换聚焦不累积布局偏移，详情只推开同列跟随节点且不重叠", () => {
  const { root, relations } = buildStudioModel(project);
  const marks = [
    "group:output",
    "group:demo",
    "asset:first",
    "asset:other",
    "group:poster",
    "asset:photo",
  ];
  let state = initialTopology(root, []);
  function check() {
    const scene = layoutTopology(root, state, relations);
    expect(scene.byKey.get(root.key)?.y).toBe(26);
    for (const [i, p] of scene.nodes.entries())
      expect(
        scene.nodes
          .slice(i + 1)
          .every((q) => q.x !== p.x || p.y + p.height <= q.y || q.y + q.height <= p.y),
      ).toBe(true);
    return scene;
  }
  for (let round = 0; round < 24; round++) {
    for (const key of marks) {
      const node = branchPath(root, key)?.at(-1);
      if (!node) throw new Error(key);
      state = focusTopology(state, node);
      check();
    }
  }
  const base = layoutTopology(root, { ...state, focused: null }, relations);
  const highlighted = layoutTopology(root, { ...state, focused: "asset:first" }, relations);
  const first = base.byKey.get("asset:first");
  if (!first) throw new Error("fixture resource missing");
  expect(highlighted.byKey.get("asset:first")?.y).toBe(first.y);
  expect(highlighted.byKey.get("asset:other")?.y).toBeGreaterThan(first.y + studioHeadHeight);
  expect(highlighted.byKey.get("group:poster")).toEqual(base.byKey.get("group:poster"));
  expect(highlighted.semantic).toHaveLength(2);
});

test("概览看板按实际登记统计、排序和选择集合缩略图", () => {
  const model = buildStudioModel({
    ...project,
    artifacts: project.artifacts.map((item) => {
      if (item.id === "photo") {
        return {
          ...item,
          status: "draft",
          previewUrl: "/saved-photo",
          updatedAt: "2026-12-27T00:00:00Z",
        };
      }
      if (item.id === "first") return { ...item, updatedAt: "bad-date" };
      if (item.id === "unlisted") return { ...item, storage: "pending" };
      return item;
    }),
  });
  const board = buildStudioOverview(model);
  expect(board.kinds).toEqual([
    { kind: "html", count: 3, percent: 75 },
    { kind: "image", count: 1, percent: 25 },
  ]);
  expect(board.relationships.map(({ source, target }) => [source, target])).toEqual([
    ["交互展示", "样图"],
    ["样图", "交互展示"],
  ]);
  expect(board.pendingCount).toBe(1);
  expect(board.samples.map((entry) => entry.artifact.id)).toEqual(["photo"]);
  expect(board.unmappedCount).toBe(1);
  expect(board.illustratedHighlights).toBe(false);
  expect(board.recent.map((entry) => entry.artifact.id)).toEqual(["photo", "unlisted", "other"]);
  expect(board.collections[0]?.childGroups.map((entry) => entry.title)).toEqual(["示例网页"]);
  expect(board.collections[0]?.cover).toBeUndefined();
  expect(board.collections[1]?.cover?.artifact.id).toBe("photo");
  const photo = board.collections[1]?.cover;
  if (!photo) throw new Error("photo missing");
  expect(studioImageSource(photo)).toBe("/saved-photo");
  expect(
    studioImageSource({ ...photo, artifact: { ...photo.artifact, storage: "pending" } }),
  ).toBeUndefined();
  const withPhotoHighlight = buildStudioOverview({ ...model, highlights: [photo] });
  expect(withPhotoHighlight.illustratedHighlights).toBe(true);
  expect(withPhotoHighlight.samples).toEqual([]);
  expect(buildStudioOverview(buildStudioModel({ ...project, artifacts: [] })).kinds).toEqual([]);
});

test("末级文件共用一个外框和一条归属线，2–3 纵排，4 以上近方形网格", () => {
  const sample = buildStudioModel(project);
  const source = sample.root.children[0]!.children[0]!.children[0]!;
  for (const count of [2, 3, 4, 5, 6, 9, 16]) {
    const files = Array.from({ length: count }, (_, i) => ({ ...source, key: "asset:f" + i }));
    const folder = { ...sample.root.children[0]!, children: files };
    const root = { ...sample.root, children: [folder] };
    const state = expandTopology(root, initialTopology(root, []));
    const scene = layoutTopology(root, state, []);
    const group = scene.fileGroups[0]!;
    expect(scene.fileGroups).toHaveLength(1);
    expect(scene.ownership).toHaveLength(1);
    expect(group.parent.node.key).toBe(folder.key);
    expect(group.columns).toBe(count <= 3 ? 1 : Math.ceil(Math.sqrt(count)));
    expect(group.files).toHaveLength(count);
    expect(new Set(group.files.map((file) => file.x)).size).toBe(group.columns);
    expect(new Set(group.files.map((file) => file.y)).size).toBe(Math.ceil(count / group.columns));
    for (const file of group.files) {
      expect(file.x).toBeGreaterThan(group.x);
      expect(file.y).toBeGreaterThan(group.y);
      expect(file.x + studioNodeWidth).toBeLessThan(group.x + group.width);
      expect(file.y + file.height).toBeLessThan(group.y + group.height);
      expect(scene.byKey.get(file.node.key)).toBe(file);
    }
    const selected = layoutTopology(root, focusTopology(state, files[0]!), []);
    const frame = selected.fileGroups[0]!;
    expect(frame.height).toBeGreaterThan(group.height);
    expect(frame.x).toBe(group.x);
    expect(frame.y).toBe(group.y);
    for (const [index, file] of frame.files.entries()) {
      for (const other of frame.files.slice(index + 1)) {
        expect(file.x !== other.x || file.y + file.height <= other.y).toBe(true);
      }
      expect(file.y + file.height).toBeLessThan(frame.y + frame.height);
    }
    expect(layoutTopology(root, toggleTopology(state, folder), []).fileGroups).toHaveLength(0);
  }
});

test("混合层级资源框与子目录共存，资源聚焦不重叠且语义关系仍指向文件", () => {
  const sample = buildStudioModel(project);
  const source = sample.root.children[0]!.children[0]!.children[0]!;
  const files = Array.from({ length: 9 }, (_, i) => ({ ...source, key: "asset:g" + i }));
  const deep = { ...sample.root.children[0]!.children[0]!, children: [files[0]!] };
  const mixed = { ...sample.root.children[0]!, children: [deep, ...files.slice(1, 5)] };
  const other = { ...sample.root.children[1]!, children: files.slice(5) };
  const root = { ...sample.root, children: [mixed, other] };
  const state = expandTopology(root, initialTopology(root, []));
  const scene = layoutTopology(root, focusTopology(state, files[1]!), [
    { from: files[1]!.key, to: files[5]!.key, label: "关联" },
  ]);
  const first = scene.fileGroups.find((g) => g.parent.node.key === mixed.key)!;
  const second = scene.fileGroups.find((g) => g.parent.node.key === other.key)!;
  expect(scene.fileGroups.some((g) => g.parent.node.key === deep.key)).toBe(false);
  expect(scene.byKey.get(files[0]!.key)!.x).toBeGreaterThan(first.x + first.width);
  expect(second.y).toBeGreaterThan(first.y + first.height);
  expect(scene.semantic[0]?.from).toBe(scene.byKey.get(files[1]!.key));
  expect(scene.semantic[0]?.to).toBe(scene.byKey.get(files[5]!.key));
});

test("图片和 SVG 可共享真实缩略图，待落盘、缺失或不可读取时回退图标", () => {
  const entry = buildStudioModel(project).assets.find((asset) => asset.artifact.kind === "image")!;
  const withPreview = { ...entry, artifact: { ...entry.artifact, previewUrl: "/api/preview" } };
  expect(studioImageSource(withPreview)).toBe("/api/preview");
  expect(
    studioImageSource({ ...withPreview, artifact: { ...withPreview.artifact, kind: "svg" } }),
  ).toBe("/api/preview");
  expect(
    studioImageSource({ ...withPreview, artifact: { ...withPreview.artifact, kind: "html" } }),
  ).toBeUndefined();
  for (const fileState of ["missing", "unavailable"] as const) {
    expect(
      studioImageSource({ ...withPreview, artifact: { ...withPreview.artifact, fileState } }),
    ).toBeUndefined();
  }
  expect(
    studioImageSource({
      ...withPreview,
      artifact: { ...withPreview.artifact, storage: "pending" },
    }),
  ).toBeUndefined();
});

test("目录定位由集合内可用文件决定，而项目根目录不依赖文件", () => {
  const model = buildStudioModel(project);
  expect(studioFolderLocation(model.root)).toEqual({ artifactIds: [] });
  const work = model.works[0]!;
  expect(studioFolderLocation(work)).toEqual({ artifactIds: ["first", "other"] });
  const demo = work.children[0]!;
  expect(studioFolderLocation(demo)).toEqual({ artifactIds: ["first", "other"] });
  expect(studioFolderLocation(demo.children[0]!)).toBeUndefined();
  const missing = buildStudioModel({
    ...project,
    artifacts: project.artifacts.map((asset) =>
      asset.id === "first"
        ? { ...asset, storage: "pending" }
        : asset.id === "other"
          ? { ...asset, fileState: "missing" }
          : asset,
    ),
  });
  expect(studioFolderLocation(missing.works[0]!)).toBeUndefined();
});

test("项目自定义概览复制使用精确的当前说明文本，缺失或歧义时不展示", () => {
  const view = project.creativeView;
  if (view?.status !== "ready") throw new Error("fixture creative view missing");
  const heading = "从角色图提取服饰";
  const label = "复制服饰提取提示词";
  const prompt = "提取[款名]，保留原配色。\n\n仅展示指定部件。";
  const section = "### " + heading + "\n\n```text\n" + prompt + "\n```";
  const configured = {
    ...project,
    creativeView: {
      status: "ready" as const,
      data: { ...view.data, overviewCopy: { label, briefHeading: heading } },
    },
  };
  const copyFrom = (content: string) =>
    buildStudioModel({ ...configured, brief: { ...project.brief, content } }).overviewCopy;
  expect(copyFrom(section + "\n\n### 其他\n```text\n其他内容\n```")).toEqual({
    label,
    text: prompt,
  });
  expect(copyFrom(section.replaceAll("\n", "\r\n"))).toEqual({ label, text: prompt });
  expect(copyFrom(section.replace(heading, "其他"))).toBeUndefined();
  expect(copyFrom(section + "\n" + section)).toBeUndefined();
  expect(copyFrom(section.slice(0, -3))).toBeUndefined();
  expect(copyFrom(section.replace("```text", "```js"))).toBeUndefined();
  expect(copyFrom(section.replace(prompt, " "))).toBeUndefined();
  expect(copyFrom("```text\n" + section.replaceAll("```", "~~~") + "\n```")).toBeUndefined();
  expect(buildStudioModel(project).overviewCopy).toBeUndefined();
  expect(
    buildStudioModel({
      ...project,
      creativeView: {
        status: "ready",
        data: { ...view.data, overviewCopy: { label, text: prompt } },
      },
    }).overviewCopy,
  ).toEqual({ label, text: prompt });
});

test("服饰素材概览引用项目现有完整模板而不是历史款式提示词", async () => {
  const base = new URL("../../projects/clothing-materials/", import.meta.url);
  const creativeView = await Bun.file(new URL("creative-view.json", base)).json();
  const brief = await Bun.file(new URL("brief.md", base)).text();
  const copy = buildStudioModel({
    ...project,
    brief: { ...project.brief, content: brief },
    creativeView: { status: "ready", data: creativeView },
  }).overviewCopy;
  const expected = brief
    .replaceAll("\r\n", "\n")
    .split("### 从角色图提取服饰")[1]
    ?.split("```text\n")[1]
    ?.split("\n```")[0];
  expect(expected).toBeTruthy();
  expect(copy).toEqual({ label: "复制服饰提取提示词", text: expected });
});

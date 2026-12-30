import { nodeLinkLeafGrid } from "./nodeLinkGeometry";

export interface NodeLinkRegionCategory {
  id: string;
  title: string;
  children?: NodeLinkRegionCategory[];
}

interface RegionDocument {
  id: string;
  categoryId: string | null;
}

interface RegionGroup {
  id: string;
  title: string;
  ids: string[];
}

interface Region {
  id: string;
  title: string;
  groups: RegionGroup[];
}

export interface NodeLinkRegionBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 目录是分区的唯一事实来源，不按文档标题或节点 ID 猜分类。 */
export function nodeLinkRegions(
  categories: readonly NodeLinkRegionCategory[],
  documents: readonly RegionDocument[],
  entryId?: string,
): Region[] {
  const assigned = new Set(entryId ? [entryId] : []);
  function groups(category: NodeLinkRegionCategory, parents: string[] = []): RegionGroup[] {
    const title = [...parents, category.title].join(" / ");
    const ids = documents
      .filter((doc) => doc.categoryId === category.id && !assigned.has(doc.id))
      .map((doc) => {
        assigned.add(doc.id);
        return doc.id;
      });
    return [
      ...(ids.length ? [{ id: category.id, title, ids }] : []),
      ...(category.children ?? []).flatMap((child) => groups(child, [...parents, category.title])),
    ];
  }
  const regions = categories.flatMap((category) => {
    // 一级分类本身也可直接拥有文档。
    const direct = groups({ ...category, children: [] });
    const children = (category.children ?? []).flatMap((child) => groups(child));
    const members = direct.concat(children);
    return members.length ? [{ id: category.id, title: category.title, groups: members }] : [];
  });
  const remaining = documents.filter((doc) => !assigned.has(doc.id)).map((doc) => doc.id);
  if (remaining.length)
    regions.push({
      id: "uncategorized",
      title: "其他已收录文档",
      groups: [{ id: "uncategorized", title: "未分类", ids: remaining }],
    });
  return regions;
}

/** 分区图：同组沿用公共末级网格，区域内顺序装箱，根节点独立于分类。 */
export function nodeLinkRegionLayout(
  regions: readonly Region[],
  entryId?: string,
  nodeW = 204,
  nodeH = 64,
  wide = false,
) {
  const gutter = 16;
  const left = 42;
  const pad = 14;
  const groupHeader = 26;
  const regionHeader = 40;
  const prepared = regions.map((region) => ({
    ...region,
    groups: region.groups.map((group) => ({
      ...group,
      grid: nodeLinkLeafGrid(
        group.ids.map(() => nodeH),
        nodeW,
        groupHeader,
      ),
    })),
  }));
  // 常规图允许五个独立子区并排；后续更多文档的单区不会被截断。
  const innerWidth = Math.max(
    5 * (nodeW + 24) + 4 * gutter,
    ...prepared.flatMap((region) => region.groups.map((group) => group.grid.width)),
  );
  const regionWidth = innerWidth + 2 * pad;
  const positions = new Map<string, NodeLinkRegionBox>();
  const sections: (NodeLinkRegionBox & { id: string; title: string; ids: string[] })[] = [];
  const panels: (NodeLinkRegionBox & RegionGroup & { columns: number })[] = [];
  const columns = wide && regions.length > 1 ? 2 : 1;
  const columnGap = 36;
  let y = 16;
  if (entryId) {
    positions.set(entryId, { x: left + pad, y, w: nodeW, h: nodeH });
    y += nodeH + 30;
  }
  let rowHeight = 0;
  for (const [index, region] of prepared.entries()) {
    const regionLeft = left + (index % columns) * (regionWidth + columnGap);
    const top = y;
    let x = regionLeft + pad;
    let rowY = top + regionHeader;
    let panelRowHeight = 0;
    for (const { grid, ...group } of region.groups) {
      if (x + grid.width > regionLeft + pad + innerWidth && panelRowHeight) {
        x = regionLeft + pad;
        rowY += panelRowHeight + gutter;
        panelRowHeight = 0;
      }
      panels.push({
        ...group,
        x,
        y: rowY,
        w: grid.width,
        h: grid.height,
        columns: grid.columns,
      });
      group.ids.forEach((id, index) => {
        const position = grid.positions[index];
        if (position)
          positions.set(id, {
            x: x + position.x,
            y: rowY + position.y,
            w: nodeW,
            h: nodeH,
          });
      });
      x += grid.width + gutter;
      panelRowHeight = Math.max(panelRowHeight, grid.height);
    }
    const h = rowY + panelRowHeight + pad - top;
    sections.push({
      id: region.id,
      title: region.title,
      ids: region.groups.flatMap((group) => group.ids),
      x: regionLeft,
      y: top,
      w: regionWidth,
      h,
    });
    rowHeight = Math.max(rowHeight, h);
    if ((index + 1) % columns === 0 || index === prepared.length - 1) {
      y = top + rowHeight + gutter;
      rowHeight = 0;
    }
  }
  return {
    width: left + columns * regionWidth + (columns - 1) * columnGap + 28,
    height: Math.max(y, 96),
    positions,
    sections,
    panels,
  };
}

/** 双向引用使用不同的端口偏移，箭头仍指向实际目标文档。 */
export function nodeLinkRegionCurve(from: NodeLinkRegionBox, to: NodeLinkRegionBox, lane = 0) {
  const fx = from.x + from.w / 2;
  const fy = from.y + from.h / 2;
  const tx = to.x + to.w / 2;
  const ty = to.y + to.h / 2;
  if (Math.abs(fx - tx) / from.w >= Math.abs(fy - ty) / from.h) {
    const direction = Math.sign(tx - fx);
    const x1 = direction > 0 ? from.x + from.w : from.x;
    const x2 = direction > 0 ? to.x : to.x + to.w;
    const middle = (x1 + x2) / 2;
    return `M ${x1} ${fy + lane} C ${middle} ${fy + lane} ${middle} ${ty + lane} ${x2} ${ty + lane}`;
  }
  const direction = Math.sign(ty - fy);
  const y1 = direction > 0 ? from.y + from.h : from.y;
  const y2 = direction > 0 ? to.y : to.y + to.h;
  const middle = (y1 + y2) / 2;
  return `M ${fx + lane} ${y1} C ${fx + lane} ${middle} ${tx + lane} ${middle} ${tx + lane} ${y2}`;
}

/** 同一方向的多处文档引用只绘制一条边，保留反向边和独立端口。 */
export function nodeLinkRegionLinks(
  edges: readonly { from: string; to: string }[],
  positions: ReadonlyMap<string, NodeLinkRegionBox>,
) {
  const pairs = new Map<string, { from: string; to: string }>();
  for (const edge of edges) pairs.set(`${edge.from}/${edge.to}`, edge);
  return [...pairs.values()].flatMap(({ from, to }) => {
    const a = positions.get(from);
    const b = positions.get(to);
    const lane = pairs.has(`${to}/${from}`) ? (from < to ? -7 : 7) : 0;
    return a && b ? [{ from, to, path: nodeLinkRegionCurve(a, b, lane) }] : [];
  });
}

/** 概览线按区域汇总，不表示额外文档依赖；宽屏分列时沿各列左侧走线。 */
export function nodeLinkRegionTrunks(
  root: NodeLinkRegionBox | undefined,
  sections: readonly NodeLinkRegionBox[],
): string[] {
  if (!root || !sections.length) return [];
  const columns = new Map<number, number>();
  for (const section of sections)
    columns.set(section.x, Math.max(columns.get(section.x) ?? 0, section.y + 20));
  return [...columns].map(
    ([x, bottom]) =>
      `M ${root.x + root.w / 2} ${root.y + root.h} V ${root.y + root.h + 14} H ${x - 22} V ${bottom}`,
  );
}

export function nodeLinkRegionOverview(
  scene: ReturnType<typeof nodeLinkRegionLayout>,
  links: readonly { from: string; to: string }[],
  entryId?: string,
) {
  const entryPeers = new Set(links.filter((link) => link.from === entryId).map((link) => link.to));
  const sections = scene.sections.map((section) => ({
    ...section,
    count: section.ids.filter((id) => entryPeers.has(id)).length,
  }));
  const linkedSections = sections.filter((section) => section.count > 0);
  const trunks = nodeLinkRegionTrunks(
    entryId ? scene.positions.get(entryId) : undefined,
    linkedSections,
  );
  return { entryPeers, sections, linkedSections, trunks };
}

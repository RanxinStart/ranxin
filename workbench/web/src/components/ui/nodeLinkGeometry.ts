interface Point {
  x: number;
  y: number;
}

export function nodeLinkCurve(from: Point, to: Point, maxBend = 42) {
  const bend = Math.sign(to.x - from.x) * Math.min(maxBend, Math.abs(to.x - from.x) / 2);
  return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`;
}

// 同一语义归属的末级节点共用此网格；调用方负责筛出真正的叶节点。
export const nodeLinkGroupPadding = 12;
export function nodeLinkLeafGrid(heights: readonly number[], nodeWidth: number, header = 0) {
  const gap = 10;
  const padding = nodeLinkGroupPadding;
  const columns = heights.length < 4 ? 1 : Math.ceil(Math.sqrt(heights.length));
  const positions: Point[] = [];
  let y = padding + header;
  for (let index = 0; index < heights.length; index += columns) {
    const row = heights.slice(index, index + columns);
    row.forEach((_, col) => {
      positions.push({ x: padding + col * (nodeWidth + gap), y });
    });
    y += Math.max(...row) + gap;
  }
  return {
    columns,
    positions,
    width: padding * 2 + columns * nodeWidth + (columns - 1) * gap,
    height: heights.length ? y - gap + padding : 0,
  };
}

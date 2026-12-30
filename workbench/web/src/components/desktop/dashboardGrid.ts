export type DashboardCardSize = "1x1" | "1x2" | "2x1" | "2x2" | "2x3";
export type DashboardCard = { key: string; size: DashboardCardSize };
type DashboardPlacement = {
  key: string;
  column: number;
  row: number;
  width: number;
  height: number;
};
type DashboardLayout = {
  columns: number;
  columnWidth: number;
  rows: number;
  unusedCells: number;
  cards: DashboardPlacement[];
};

const spans = {
  "1x1": [1, 1],
  "1x2": [1, 2],
  "2x1": [2, 1],
  "2x2": [2, 2],
  "2x3": [2, 3],
} as const satisfies Record<DashboardCardSize, readonly [number, number]>;

export const dashboardGap = 16;
const minColumnWidth = 340;
const maxColumnWidth = 420;
// 占位行使用 32 位掩码，24 列足以覆盖常见超宽及 8K 屏幕。
const maxColumns = 24;

function pack(
  cards: readonly DashboardCard[],
  columns: number,
  columnWidth: number,
): DashboardLayout {
  const occupied: number[] = [];
  let area = 0;
  const placed = cards.map(({ key, size }) => {
    const [width, height] = columns === 1 ? spans["1x1"] : spans[size];
    const bits = (1 << width) - 1;
    for (let row = 0; ; row++) {
      for (let column = 0; column <= columns - width; column++) {
        const mask = bits << column;
        if (occupied.slice(row, row + height).some((line) => (line & mask) !== 0)) continue;
        for (let line = row; line < row + height; line++)
          occupied[line] = (occupied[line] ?? 0) | mask;
        area += width * height;
        return { key, column: column + 1, row: row + 1, width, height };
      }
    }
  });

  // 同一行先左后右，同时作为 DOM 和键盘顺序。
  placed.sort((a, b) => a.row - b.row || a.column - b.column);
  return {
    columns,
    columnWidth,
    rows: occupied.length,
    unusedCells: occupied.length * columns - area,
    cards: placed,
  };
}

export function layoutDashboard(
  cards: readonly DashboardCard[],
  width: number,
  options: { minColumnWidth?: number; maxColumns?: number; gap?: number } = {},
): DashboardLayout {
  const measuredWidth = Number.isFinite(width) ? Math.max(width, 0) : 0;
  const gap = options.gap ?? dashboardGap;
  const availableColumns = Math.floor(
    (measuredWidth + gap) / ((options.minColumnWidth ?? minColumnWidth) + gap),
  );
  const columns = Math.max(
    1,
    Math.min(maxColumns, options.maxColumns ?? maxColumns, availableColumns),
  );
  // 格子容量由窗口独立决定。项目少时保留空余，不能用减少列数来拉宽卡片。
  const columnWidth =
    columns === 1
      ? measuredWidth
      : Math.min(maxColumnWidth, (measuredWidth - (columns - 1) * gap) / columns);
  return pack(cards, columns, columnWidth);
}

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
// 限制候选检查次数，避免拖动窗口时阻塞界面。
const searchBudget = 24000;
const maxSearchCards = 64;

function holes(occupied: readonly number[]): number {
  let count = 0;
  let below = 0;
  for (let row = occupied.length - 1; row >= 0; row--) {
    const line = occupied[row] ?? 0;
    // 下方或右方仍有卡片的空格是内部空洞；右下角自然余量不计入。
    let gaps = (below | ((1 << (32 - Math.clz32(line))) - 1)) & ~line;
    while (gaps) {
      gaps &= gaps - 1;
      count++;
    }
    below |= line;
  }
  return count;
}

function compact(
  cards: readonly DashboardCard[],
  columns: number,
  area: number,
  initial: DashboardPlacement[],
  initialOccupied: number[],
): { placed: DashboardPlacement[]; rows: number } {
  let best = initial;
  let rows = initialOccupied.length;
  let bestHoles = holes(initialOccupied);
  const lowerBound = cards.reduce(
    (bound, card) => Math.max(bound, spans[card.size][1]),
    Math.ceil(area / columns),
  );
  if (columns === 1 || cards.length > maxSearchCards || (rows === lowerBound && bestHoles === 0))
    return { placed: best, rows };

  let remaining = searchBudget;
  for (let target = lowerBound; target <= rows && remaining > 0; target++) {
    if (target === rows && bestHoles === 0) break;
    const occupied = Array<number>(target).fill(0);
    const placed: DashboardPlacement[] = [];
    const visited = new Set<string>();

    function search(index: number): boolean {
      if (index === cards.length) {
        const score = holes(occupied);
        if (target < rows || score < bestHoles) {
          best = placed.slice();
          rows = target;
          bestHoles = score;
        }
        return bestHoles === 0 && rows === target;
      }
      const card = cards[index];
      if (!card || remaining <= 0) return false;
      const [width, height] = spans[card.size];
      const state = `${index}:${occupied.join(",")}`;
      if (visited.has(state)) return false;
      visited.add(state);
      const bits = (1 << width) - 1;
      // 以声明次序放置并优先左上位置，只有更紧凑时才替代原结果。
      for (let row = 0; row <= target - height; row++) {
        for (let column = 0; column <= columns - width; column++) {
          if (remaining-- <= 0) return false;
          const mask = bits << column;
          let fits = true;
          for (let line = row; line < row + height; line++) {
            if (((occupied[line] ?? 0) & mask) !== 0) {
              fits = false;
              break;
            }
          }
          if (!fits) continue;
          for (let line = row; line < row + height; line++)
            occupied[line] = (occupied[line] ?? 0) | mask;
          placed.push({ key: card.key, column: column + 1, row: row + 1, width, height });
          if (search(index + 1)) return true;
          placed.pop();
          for (let line = row; line < row + height; line++)
            occupied[line] = (occupied[line] ?? 0) & ~mask;
        }
      }
      return false;
    }

    if (search(0) || rows === target) break;
  }
  return { placed: best, rows };
}

function pack(
  cards: readonly DashboardCard[],
  columns: number,
  columnWidth: number,
): DashboardLayout {
  const occupied: number[] = [];
  let area = 0;
  const initial = cards.map(({ key, size }) => {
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

  const { placed, rows } = compact(cards, columns, area, initial, occupied);
  // 同一行先左后右，同时作为 DOM 和键盘顺序。
  placed.sort((a, b) => a.row - b.row || a.column - b.column);
  return {
    columns,
    columnWidth,
    rows,
    unusedCells: rows * columns - area,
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

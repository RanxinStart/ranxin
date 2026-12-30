export type DashboardCardSize =
  "1x1" | "1x2" | "2x1" | "2x2" | "2x3" | "2x4" | "2x5" | "2x6" | "4x2" | "4x3";
export type DashboardCard = { key: string; size: DashboardCardSize };
export type DashboardCards =
  readonly DashboardCard[] | ((columns: number, columnWidth: number) => readonly DashboardCard[]);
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
  "2x4": [2, 4],
  "2x5": [2, 5],
  "2x6": [2, 6],
  "4x2": [4, 2],
  "4x3": [4, 3],
} as const satisfies Record<DashboardCardSize, readonly [number, number]>;

function effectiveSpan(size: DashboardCardSize, columns: number): readonly [number, number] {
  return columns === 1 ? spans["1x1"] : [Math.min(columns, spans[size][0]), spans[size][1]];
}

export const dashboardGap = 16;
const minColumnWidth = 340;
const maxColumnWidth = 420;
// 任意列数的位掩码，不因固定整数位宽限制超宽容器。
// 限制候选检查次数，避免拖动窗口时阻塞界面。
const searchBudget = 24000;
const maxSearchCards = 64;

function holes(occupied: readonly bigint[]): number {
  let count = 0;
  let below = 0n;
  for (let row = occupied.length - 1; row >= 0; row--) {
    const line = occupied[row] ?? 0n;
    // 下方或右方仍有卡片的空格是内部空洞；右下角自然余量不计入。
    const right = line === 0n ? 0n : (1n << BigInt(line.toString(2).length)) - 1n;
    let gaps = (below | right) & ~line;
    while (gaps) {
      gaps &= gaps - 1n;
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
  initialOccupied: bigint[],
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
    const occupied = Array<bigint>(target).fill(0n);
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
      const [width, height] = effectiveSpan(card.size, columns);
      const state = `${index}:${occupied.join(",")}`;
      if (visited.has(state)) return false;
      visited.add(state);
      const bits = (1n << BigInt(width)) - 1n;
      // 以声明次序放置并优先左上位置，只有更紧凑时才替代原结果。
      for (let row = 0; row <= target - height; row++) {
        for (let column = 0; column <= columns - width; column++) {
          if (remaining-- <= 0) return false;
          const mask = bits << BigInt(column);
          let fits = true;
          for (let line = row; line < row + height; line++) {
            if (((occupied[line] ?? 0n) & mask) !== 0n) {
              fits = false;
              break;
            }
          }
          if (!fits) continue;
          for (let line = row; line < row + height; line++)
            occupied[line] = (occupied[line] ?? 0n) | mask;
          placed.push({ key: card.key, column: column + 1, row: row + 1, width, height });
          if (search(index + 1)) return true;
          placed.pop();
          for (let line = row; line < row + height; line++)
            occupied[line] = (occupied[line] ?? 0n) & ~mask;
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
  const occupied: bigint[] = [];
  let area = 0;
  const initial = cards.map(({ key, size }) => {
    const [width, height] = effectiveSpan(size, columns);
    const bits = (1n << BigInt(width)) - 1n;
    for (let row = 0; ; row++) {
      for (let column = 0; column <= columns - width; column++) {
        const mask = bits << BigInt(column);
        if (occupied.slice(row, row + height).some((line) => (line & mask) !== 0n)) continue;
        for (let line = row; line < row + height; line++)
          occupied[line] = (occupied[line] ?? 0n) | mask;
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
  cards: DashboardCards,
  width: number,
  options: { minColumnWidth?: number; maxColumnWidth?: number; gap?: number } = {},
): DashboardLayout {
  const measuredWidth = Number.isFinite(width) ? Math.max(width, 0) : 0;
  const gap = options.gap ?? dashboardGap;
  const minimum = options.minColumnWidth ?? minColumnWidth;
  const maximum = Math.max(minimum, options.maxColumnWidth ?? maxColumnWidth);
  const availableColumns = Math.floor((measuredWidth + gap) / (minimum + gap));
  const columns = Math.max(1, availableColumns);
  // 格子容量由窗口独立决定。项目少时保留空余，不能用减少列数来拉宽卡片。
  const columnWidth =
    columns === 1
      ? measuredWidth
      : Math.min(maximum, (measuredWidth - (columns - 1) * gap) / columns);
  return pack(
    typeof cards === "function" ? cards(columns, columnWidth) : cards,
    columns,
    columnWidth,
  );
}

export type DashboardRowSize = { minHeight?: number; maxHeight?: number };

// 基础横纵轨道近方形；视口高度只决定完整可见行数，不决定卡片高度。
export function layoutDashboardRows(
  columnWidth: number,
  height: number,
  gap = dashboardGap,
  { minHeight = 1, maxHeight = Number.POSITIVE_INFINITY }: DashboardRowSize = {},
) {
  const availableHeight = Number.isFinite(height) ? Math.max(0, height) : 0;
  const width = Number.isFinite(columnWidth) ? Math.floor(Math.max(0, columnWidth)) : 0;
  const rowHeight = Math.max(minHeight, Math.min(maxHeight, width));
  return { rowHeight, capacity: Math.floor((availableHeight + gap) / (rowHeight + gap)) };
}

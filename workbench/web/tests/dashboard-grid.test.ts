import { describe, expect, test } from "bun:test";
import {
  type DashboardCard,
  layoutDashboard,
  layoutDashboardRows,
} from "../src/components/desktop/dashboardGrid";
import { mergeStorageVolumes, storageDashboardCardSize } from "../src/lib/storageDashboard";

const mixed: DashboardCard[] = [
  { key: "featured", size: "2x2" },
  { key: "collections", size: "2x1" },
  { key: "kinds", size: "1x1" },
  { key: "relations", size: "1x1" },
  { key: "recent", size: "1x1" },
];

describe("dashboard grid", () => {
  test("fills gaps without overlap or per-card position declarations", () => {
    const layout = layoutDashboard(mixed, 1630);
    expect(layout.columns).toBe(4);
    expect(layout.rows).toBe(3);
    expect(layout.unusedCells).toBe(3);
    expect(layout.cards.map(({ key, column, row }) => [key, column, row])).toEqual([
      ["featured", 1, 1],
      ["collections", 3, 1],
      ["kinds", 3, 2],
      ["relations", 4, 2],
      ["recent", 1, 3],
    ]);
    const wide = layoutDashboard(mixed, 3400);
    expect(wide.columns).toBe(9);
    expect(wide.rows).toBe(2);
    expect(wide.cards.every(({ row }) => row === 1)).toBe(true);
  });

  test("uses actual width, increasing columns rather than stretching sparse cards", () => {
    const small: DashboardCard[] = [{ key: "single", size: "1x1" }];
    for (const cards of [small, mixed]) {
      const desktop = layoutDashboard(cards, 1628);
      const ultra = layoutDashboard(cards, 3398);
      expect(desktop.columns).toBe(4);
      expect(ultra.columns).toBe(9);
      expect(ultra.columnWidth).toBeLessThan(desktop.columnWidth);
      expect(desktop.columnWidth).toBeLessThanOrEqual(420);
      expect(ultra.columnWidth).toBeLessThanOrEqual(420);
      expect(layoutDashboard(cards, 10000).columnWidth).toBeLessThanOrEqual(420);
    }
    expect(layoutDashboard(small, 3398).cards[0]?.width).toBe(1);
    expect(layoutDashboard(small, 3398).unusedCells).toBe(8);
  });

  test("keeps narrow cards in document order without logical spacer rows", () => {
    expect(layoutDashboard(mixed, 390)).toEqual({
      columns: 1,
      columnWidth: 390,
      rows: mixed.length,
      unusedCells: 0,
      cards: mixed.map(({ key }, i) => ({ key, column: 1, row: i + 1, width: 1, height: 1 })),
    });
    expect(layoutDashboard([], 3440).cards).toEqual([]);
    expect(layoutDashboard(mixed, Number.NaN).columns).toBe(1);
  });

  test("packs all card sizes deterministically within the grid", () => {
    const sizes = ["1x1", "1x2", "2x1", "2x2", "2x3"] as const;
    const cards = Array.from({ length: 19 }, (_, i) => ({
      key: String(i),
      size: sizes[(i * 7) % sizes.length] ?? "1x1",
    }));
    for (const width of [0, 340, 696, 1100, 1680, 3440, 7680, 20000]) {
      const layout = layoutDashboard(cards, width);
      const filled = new Set<string>();
      expect(layout).toEqual(layoutDashboard(cards, width));
      expect(layout.cards).toHaveLength(cards.length);
      for (const card of layout.cards) {
        expect(card.row).toBeGreaterThan(0);
        expect(card.column).toBeGreaterThan(0);
        expect(card.column + card.width - 1).toBeLessThanOrEqual(layout.columns);
        for (let dy = 0; dy < card.height; dy++) {
          for (let dx = 0; dx < card.width; dx++) {
            const cell = `${card.column + dx}:${card.row + dy}`;
            expect(filled.has(cell)).toBe(false);
            filled.add(cell);
          }
        }
      }
      const portrait = layout.cards.find((card) => card.key === "2");
      expect(portrait?.height).toBe(layout.columns === 1 ? 1 : 3);
      expect(filled.size + layout.unusedCells).toBe(layout.rows * layout.columns);
    }
  });

  test("increases column capacity on ultra-wide monitoring windows", () => {
    const cards = [{ key: "gpu", size: "2x3" }] as const;
    const options = { minColumnWidth: 142 };
    expect(layoutDashboard(cards, 280, options).cards[0]?.height).toBe(1);
    expect(layoutDashboard(cards, 300, options).cards[0]?.height).toBe(3);
    expect(layoutDashboard(cards, 760, options).columns).toBe(4);
    expect(layoutDashboard(cards, 2560, options).columns).toBe(16);
    expect(layoutDashboard(cards, 7680, options).columns).toBe(48);
  });

  test("height adds visible rows without stretching tracks at the same width", () => {
    const bounds = { minHeight: 156 };
    expect(layoutDashboardRows(160, 200, 10, bounds)).toEqual({ rowHeight: 160, capacity: 1 });
    expect(layoutDashboardRows(160, 700, 10, bounds)).toEqual({ rowHeight: 160, capacity: 4 });
    expect(layoutDashboardRows(160, 1800, 10, bounds)).toEqual({ rowHeight: 160, capacity: 10 });
  });

  test("tracks follow measured column width but keep room for labels and controls", () => {
    const bounds = { minHeight: 156, maxHeight: 196 };
    expect(layoutDashboardRows(145, 700, 10, bounds)).toEqual({ rowHeight: 156, capacity: 4 });
    expect(layoutDashboardRows(185.8, 700, 10, bounds)).toEqual({ rowHeight: 185, capacity: 3 });
    expect(layoutDashboardRows(250, 700, 10, bounds)).toEqual({ rowHeight: 196, capacity: 3 });
    expect(layoutDashboardRows(160, 100, 10, bounds)).toEqual({ rowHeight: 160, capacity: 0 });
    expect(layoutDashboardRows(Number.NaN, Number.NaN, 10, bounds)).toEqual({
      rowHeight: 156,
      capacity: 0,
    });
  });

  test("compacts the six resource-monitor tiles without changing their declared spans", () => {
    const cards = [
      { key: "gpu", size: "2x2" },
      { key: "video", size: "2x1" },
      { key: "jobs", size: "2x2" },
      { key: "cpu", size: "1x1" },
      { key: "ram", size: "1x1" },
      { key: "policy", size: "2x1" },
    ] as const satisfies readonly DashboardCard[];
    const options = { minColumnWidth: 145, maxColumnWidth: 196, gap: 10 };
    const expected = [
      [320, 2, 7, 0],
      [480, 3, 6, 4],
      [620, 4, 4, 2],
      [882, 5, 3, 1],
      [1100, 7, 2, 0],
      [1500, 9, 2, 4],
      [3440, 22, 2, 30],
      [7680, 49, 2, 84],
    ] as const;
    for (const [width, columns, rows, unused] of expected) {
      const layout = layoutDashboard(cards, width, options);
      expect([layout.columns, layout.rows, layout.unusedCells]).toEqual([columns, rows, unused]);
      expect(layout.cards.map((card) => card.key).sort()).toEqual(
        cards.map((card) => card.key).sort(),
      );
      for (const card of layout.cards) {
        const original = cards.find(({ key }) => key === card.key);
        expect(`${card.width}x${card.height}`).toBe(original?.size);
      }
      const occupied = new Set<string>();
      for (const card of layout.cards) {
        for (let y = card.row; y < card.row + card.height; y++) {
          for (let x = card.column; x < card.column + card.width; x++) {
            expect(x).toBeLessThanOrEqual(columns);
            expect(y).toBeLessThanOrEqual(rows);
            expect(occupied.has(`${x}:${y}`)).toBe(false);
            occupied.add(`${x}:${y}`);
          }
        }
      }
      expect(occupied.size).toBe(14);
      expect(layout.columnWidth).toBeLessThanOrEqual(196);
    }
    const desktop = layoutDashboard(cards, 1500, options);
    const gpu = desktop.cards.find(({ key }) => key === "gpu");
    const cpu = desktop.cards.find(({ key }) => key === "cpu");
    const ram = desktop.cards.find(({ key }) => key === "ram");
    expect([gpu?.column, gpu?.row]).toEqual([1, 1]);
    expect(cpu?.row).toBe(1);
    expect(ram?.row).toBe(1);
    expect(ram?.column).toBe((cpu?.column ?? 0) + 1);
    expect(layoutDashboard(cards, 280, options).cards.map(({ key }) => key)).toEqual(
      cards.map(({ key }) => key),
    );
  });
});

describe("adaptive storage card", () => {
  test("chooses bounded tiers from volume count and actual grid columns", () => {
    expect(storageDashboardCardSize(0, 8)).toBe("2x1");
    expect(storageDashboardCardSize(1, 8)).toBe("2x1");
    expect(storageDashboardCardSize(3, 8)).toBe("2x2");
    expect(storageDashboardCardSize(6, 3)).toBe("2x3");
    expect(storageDashboardCardSize(6, 8)).toBe("4x2");
    expect(storageDashboardCardSize(50, 3)).toBe("2x6");
    expect(storageDashboardCardSize(50, 8)).toBe("4x3");
    expect(storageDashboardCardSize(12, 3, 178)).toBe("2x5");
    expect(storageDashboardCardSize(2, 2, 196)).toBe("2x1");
    for (const width of [275, 320, 480, 640, 1547, 3440]) {
      const layout = layoutDashboard(
        (columns) => [
          { key: "storage", size: storageDashboardCardSize(14, columns) },
          { key: "gpu", size: "2x2" },
        ],
        width,
        { minColumnWidth: 145, gap: 10 },
      );
      const storage = layout.cards.find((card) => card.key === "storage");
      expect(storage?.width).toBeLessThanOrEqual(layout.columns);
      expect(storage?.height).toBeLessThanOrEqual(6);
    }
    const fallback = layoutDashboard([{ key: "wide", size: "4x3" }], 320, {
      minColumnWidth: 145,
      gap: 10,
    });
    expect(fallback.cards[0]?.width).toBe(2);
  });
  test("retains known volumes across missing, stale and partial data; complete snapshots can remove them", () => {
    const previous = [
      { id: "a", label: "A", totalBytes: 100, freeBytes: 20 },
      { id: "b", label: "B", totalBytes: 100, freeBytes: 40 },
    ];
    const a = { ...previous[0]!, freeBytes: 30 };
    expect(mergeStorageVolumes(previous, { state: "loading" })).toEqual(previous);
    expect(mergeStorageVolumes(previous, { state: "unavailable" })).toEqual(previous);
    expect(
      mergeStorageVolumes(previous, { state: "ready", partial: true, at: 10, volumes: [a] }),
    ).toEqual([a, previous[1]]);
    expect(
      mergeStorageVolumes([], { state: "stale", partial: false, at: 10, volumes: [a] }),
    ).toEqual([a]);
    expect(
      mergeStorageVolumes(previous, { state: "stale", partial: false, at: 11, volumes: [a] }),
    ).toEqual(previous);
    expect(
      mergeStorageVolumes(previous, { state: "ready", partial: false, at: 11, volumes: [] }),
    ).toEqual([]);
  });
});

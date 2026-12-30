import { describe, expect, test } from "bun:test";
import { type DashboardCard, layoutDashboard } from "../src/components/desktop/dashboardGrid";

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

  test("limits the number of columns in the monitoring window", () => {
    const cards = [{ key: "gpu", size: "2x3" }] as const;
    const options = { minColumnWidth: 142, maxColumns: 6 };
    expect(layoutDashboard(cards, 280, options).cards[0]?.height).toBe(1);
    expect(layoutDashboard(cards, 300, options).cards[0]?.height).toBe(3);
    expect(layoutDashboard(cards, 760, options).columns).toBe(4);
    expect(layoutDashboard(cards, 2560, options).columns).toBe(6);
  });
});

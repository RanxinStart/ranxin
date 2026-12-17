import { expect, test } from "bun:test";
import { reorderApp } from "../src/lib/appOrder";

test("drag moves a pinned app toward the drop target without mutating preferences", () => {
  const original = ["A", "B", "C", "D"];
  expect(reorderApp(original, "A", "C")).toEqual(["B", "C", "A", "D"]);
  expect(reorderApp(original, "D", "B")).toEqual(["A", "D", "B", "C"]);
  expect(reorderApp(original, "A", "A")).toBeUndefined();
  expect(reorderApp(original, "A", "unregistered")).toBeUndefined();
  expect(original).toEqual(["A", "B", "C", "D"]);
});

import { expect, test } from "bun:test";
import {
  advanceSwitch,
  hasSwitchTarget,
  switchOrder,
  useSwitchSession,
} from "../src/lib/appSwitcher";

test("switcher prioritizes recently used apps from the visible Dock only", () => {
  const dock = ["A", "B", "C", "D"];
  expect(switchOrder(dock, ["B", "D", "X", "B"])).toEqual(["B", "D", "A", "C"]);
  expect(dock).toEqual(["A", "B", "C", "D"]);
  expect(advanceSwitch(dock, "D", false)).toBe("A");
  expect(advanceSwitch(dock, "A", true)).toBe("D");
  expect(advanceSwitch(dock, undefined, true)).toBe("D");
  expect(advanceSwitch([], undefined, false)).toBeUndefined();
});

test("one app is selectable whether active or minimized", () => {
  const reactions: string[] = [];
  let active: string | undefined;
  const picker = useSwitchSession(
    () => ["A"],
    () => active,
    (id) => reactions.push(id),
  );
  expect(hasSwitchTarget([])).toBe(false);
  expect(hasSwitchTarget(["A"])).toBe(true);
  expect(picker.step(false)).toBe(true);
  expect(reactions).toEqual([]);
  picker.commitSwitch();
  expect(reactions).toEqual(["A"]);
  active = "A";
  expect(picker.step(false)).toBe(true);
  expect(picker.selected.value).toBe("A");
  expect(picker.step(true)).toBe(true);
  expect(picker.selected.value).toBe("A");
});

test("holding Alt previews a stable order, reverse works, release activates once", () => {
  const reactions: string[] = [];
  let order = ["A", "B", "C"];
  const picker = useSwitchSession(
    () => order,
    () => "A",
    (id) => reactions.push(id),
  );
  picker.step(false);
  expect(picker.selected.value).toBe("B");
  order = ["A", "C", "B", "D"];
  picker.step(false);
  expect(picker.selected.value).toBe("C");
  expect(picker.candidates.value).toEqual(["A", "B", "C"]);
  picker.step(true);
  expect(picker.selected.value).toBe("B");
  expect(reactions).toEqual([]);
  picker.commitSwitch();
  picker.commitSwitch();
  expect(reactions).toEqual(["B"]);
});

test("pointer selection, cancellation and disappearing targets never launch accidentally", () => {
  const ids = ["A", "B", "C"];
  const reactions: string[] = [];
  const picker = useSwitchSession(
    () => ids,
    () => "A",
    (id) => reactions.push(id),
  );
  picker.step(false);
  picker.selectSwitch("C");
  expect(picker.selected.value).toBe("C");
  ids.pop();
  picker.syncOpenItems();
  expect(picker.candidates.value).toEqual([]);
  picker.commitSwitch();
  expect(reactions).toEqual([]);
  picker.step(false);
  picker.cancel();
  picker.commitSwitch("B");
  expect(reactions).toEqual([]);
  picker.step(false);
  picker.commitSwitch("B");
  picker.commitSwitch();
  expect(reactions).toEqual(["B"]);
});

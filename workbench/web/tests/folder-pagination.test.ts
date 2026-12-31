import { expect, test } from "bun:test";
import {
  folderDragPage,
  folderPagination,
  folderWheelStep,
} from "../src/components/desktop/folderPagination";

test("更多 App 整整一页不为分页栏预留空间", () => {
  expect(folderPagination(19, 630, 458)).toEqual({
    columns: 5,
    rows: 4,
    capacity: 20,
    pageCount: 1,
  });
});

test("创作空间超过实际容量才出现第二页", () => {
  expect(folderPagination(21, 630, 494)).toEqual({
    columns: 5,
    rows: 4,
    capacity: 20,
    pageCount: 2,
  });
  expect(folderPagination(20, 630, 494).pageCount).toBe(1);
  expect(folderPagination(0, 630, 494).pageCount).toBe(0);
});

test("窄屏及筛选占用高度时重新计算实际容量", () => {
  expect(folderPagination(18, 340, 470)).toEqual({
    columns: 3,
    rows: 3,
    capacity: 9,
    pageCount: 2,
  });
  expect(folderPagination(18, 340, 270)).toEqual({
    columns: 3,
    rows: 2,
    capacity: 6,
    pageCount: 3,
  });
  expect(folderPagination(1, 90, 80).pageCount).toBe(1);
});

test("拖动左右切页、小距离回弹、首尾不越界", () => {
  expect(folderDragPage(0, -100, 630, 3)).toBe(1);
  expect(folderDragPage(1, 100, 630, 3)).toBe(0);
  expect(folderDragPage(1, -20, 630, 3)).toBe(1);
  expect(folderDragPage(0, 100, 630, 3)).toBe(0);
  expect(folderDragPage(2, -100, 630, 3)).toBe(2);
});

test("滚轮翻页按方向响应并过滤同一连续手势的惯性", () => {
  const first = folderWheelStep(undefined, 120, 0, 0);
  expect(first.step).toBe(1);
  const tail = folderWheelStep(first.gesture, 90, 0, 100);
  expect(tail.step).toBe(0);
  const later = folderWheelStep(tail.gesture, -120, 0, 330);
  expect(later.step).toBe(-1);
});

test("精准滚轮小位移累加并支持行和页单位", () => {
  const first = folderWheelStep(undefined, 12, 0, 0);
  expect(first.step).toBe(0);
  const second = folderWheelStep(first.gesture, 15, 0, 50);
  expect(second.step).toBe(0);
  expect(folderWheelStep(second.gesture, 12, 0, 100).step).toBe(1);
  expect(folderWheelStep(undefined, -1, 1, 0).step).toBe(-1);
  expect(folderWheelStep(undefined, 1, 2, 0).step).toBe(1);
  expect(folderWheelStep(first.gesture, 27, 0, 300).step).toBe(0);
});

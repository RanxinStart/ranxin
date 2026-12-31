// 两个桌面文件夹使用一致的网格。先判断无分页栏时能否容纳全部条目。
const cellWidth = 96;
const columnGap = 12;
// 图标、两行标题、图文间距和条目内边距。
const rowHeight = 100;
const rowGap = 10;
const verticalPadding = 20;
const pagerHeight = 40;

export function folderPagination(count: number, width: number, height: number) {
  const columns = Math.max(
    1,
    Math.min(5, Math.floor((width + columnGap) / (cellWidth + columnGap))),
  );
  const rowsFor = (available: number) =>
    Math.max(
      1,
      Math.min(4, Math.floor((available - verticalPadding + rowGap) / (rowHeight + rowGap))),
    );
  const fullRows = rowsFor(height);
  const rows = count <= columns * fullRows ? fullRows : rowsFor(height - pagerHeight);
  const capacity = columns * rows;
  return { columns, rows, capacity, pageCount: Math.ceil(count / capacity) };
}

export function folderDragPage(
  start: number,
  displacement: number,
  width: number,
  pageCount: number,
) {
  const threshold = Math.min(64, Math.max(32, width * 0.15));
  const step = Math.abs(displacement) >= threshold ? -Math.sign(displacement) : 0;
  return Math.max(0, Math.min(pageCount - 1, start + step));
}

// 滚轮的一次连续输入最多翻一页；触控板惯性尾部不重复触发。
export type FolderWheelGesture = { lastAt: number; distance: number; handled: boolean };

export function folderWheelStep(
  previous: FolderWheelGesture | undefined,
  delta: number,
  mode: number,
  now: number,
) {
  const gesture =
    previous && now - previous.lastAt < 220
      ? previous
      : { lastAt: now, distance: 0, handled: false };
  const distance = gesture.distance + delta * (mode === 1 ? 40 : mode === 2 ? 120 : 1);
  const step = !gesture.handled && Math.abs(distance) >= 36 ? Math.sign(distance) : 0;
  return { gesture: { lastAt: now, distance, handled: gesture.handled || step !== 0 }, step };
}

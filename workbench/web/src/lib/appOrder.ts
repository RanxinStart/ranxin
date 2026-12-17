// 拖到目标后，在移动方向一侧插入；同一函数也供键盘排序。
export function reorderApp(paths: readonly string[], source: string, target: string) {
  const from = paths.indexOf(source);
  const to = paths.indexOf(target);
  if (from < 0 || to < 0 || from === to) return;
  const next = [...paths];
  next.splice(from, 1);
  next.splice(to, 0, source);
  return next;
}

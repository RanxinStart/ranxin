interface FileTreeRow {
  path: string;
  label: string;
  depth: number;
  folder: boolean;
}
interface Entry {
  path: string;
  file: boolean;
  children: Map<string, Entry>;
}

// 文件改成同名目录时，删除记录和新目录都应保留。
export function fileTreeRows(
  paths: readonly string[],
  opened: ReadonlySet<string>,
  expand = false,
): FileTreeRow[] {
  const root: Entry = { path: "", file: false, children: new Map() };
  for (const path of paths) {
    let parent = root;
    for (const label of path.split("/")) {
      let next = parent.children.get(label);
      if (!next) {
        next = {
          path: parent.path ? `${parent.path}/${label}` : label,
          file: false,
          children: new Map(),
        };
        parent.children.set(label, next);
      }
      parent = next;
    }
    parent.file = true;
  }
  const rows: FileTreeRow[] = [];
  function visit(parent: Entry, depth: number) {
    const children = [...parent.children].sort(([a], [b]) => a.localeCompare(b, "zh-CN"));
    for (const [label, entry] of children) {
      if (!entry.children.size) continue;
      rows.push({ label, depth, path: entry.path, folder: true });
      if (expand || opened.has(entry.path)) visit(entry, depth + 1);
    }
    for (const [label, entry] of children) {
      if (entry.file) rows.push({ label, depth, path: entry.path, folder: false });
    }
  }
  visit(root, 0);
  return rows;
}

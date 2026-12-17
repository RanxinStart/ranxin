export function previewGroup<T extends { id: string } | { dir: string }>(
  label: string,
  entries: T[],
  title: (item: T) => string,
  note?: (item: T) => string,
  limit: 3 | 6 = 3,
) {
  return {
    label,
    total: entries.length,
    rows: entries.slice(0, limit).map((item) => ({
      id: "id" in item ? item.id : item.dir,
      title: title(item),
      ...("summary" in item && typeof item.summary === "string" && { summary: item.summary }),
      note: note?.(item),
    })),
  };
}

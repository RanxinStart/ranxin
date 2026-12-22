import type { RouteLocationRaw } from "vue-router";

type ActivityApp = "/baselines" | "/services" | "/git";

const detailKey = { "/baselines": "task", "/services": "service", "/git": "project" } as const;

// 每次点击都是打开详情的意图，即使同一窗口仍保留上次路由。
export function activityDetailTarget(
  path: ActivityApp,
  id: string,
  request: string,
): RouteLocationRaw {
  return { path, query: { [detailKey[path]]: id, activity: request } };
}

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

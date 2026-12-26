import type { ArtifactStatus, ArtifactView, DriftState } from "@/types/workbench";

export type ProjectResource = ArtifactView & { drift?: DriftState };

const labels = ["图片", "视频", "HTML 页面", "页面配套文件", "附件", "废稿"] as const;

const collator = new Intl.Collator("zh-CN", { numeric: true });
function filename(item: ProjectResource) {
  return item.path.split("/").at(-1) ?? item.path;
}

// 文件名仅用于把相近名称并排，不能据此推断两个产物是同一作品或替换关系。
export function galleryItems(items: ProjectResource[], byName: boolean) {
  return [...items].sort((a, b) => {
    const byFile = byName ? collator.compare(filename(a), filename(b)) : 0;
    return byFile || b.updatedAt.localeCompare(a.updatedAt);
  });
}

function category(item: ProjectResource) {
  if (item.status === "discarded") return "废稿";
  if (item.path.startsWith("html/")) return item.kind === "html" ? "HTML 页面" : "页面配套文件";
  if (item.path.startsWith("images/") && (item.kind === "image" || item.kind === "svg"))
    return "图片";
  if (item.kind === "video") return "视频";
  return "附件";
}

// 画廊和检视器共用同一份可见条目，切换视图不改变顺序和快照漂移信息。
export function resourceGroups(
  resources: ProjectResource[],
  search: string,
  status: ArtifactStatus | "",
  versionLabels?: ReadonlyMap<string, string>,
) {
  const keyword = search.trim().toLowerCase();
  const groups = new Map<string, ProjectResource[]>();
  for (const item of resources) {
    if (status && status !== item.status) continue;
    if (
      keyword &&
      ![
        item.title,
        item.path,
        item.note,
        item.versionKey,
        versionLabels?.get(item.versionKey),
      ].some((field) => field?.toLowerCase().includes(keyword))
    )
      continue;
    const label = category(item);
    const list = groups.get(label);
    if (list) list.push(item);
    else groups.set(label, [item]);
  }
  return labels.flatMap((label) => {
    const items = groups.get(label);
    return items ? [{ label, items }] : [];
  });
}

export function availableFile(item: ProjectResource) {
  return (
    item.storage === "saved" &&
    !item.fileState &&
    item.drift !== "missing" &&
    item.drift !== "pending"
  );
}

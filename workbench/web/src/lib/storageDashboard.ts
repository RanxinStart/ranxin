import type { StorageUsage, VolumeCapacity } from "@shared/storage-usage";
import type { DashboardCardSize } from "@/components/desktop/dashboardGrid";

export const storageVolumeLimit = 12;

// 仅在有效卷数跨档或宽度允许双列时改变跨度。采样数字、状态文字不参与。
export function storageDashboardCardSize(
  count: number,
  columns: number,
  columnWidth = 156,
): DashboardCardSize {
  const visible = Math.min(storageVolumeLimit, count);
  const dual = visible >= 5 && columns >= 4;
  // 所需高度以紧凑条目预算（64px）和标题、脚注、内边距（62px）估算。
  // 使用资源监控同一行高轨道；比固定每两盘增加一整行更接近内容高度。
  const rowHeight = Math.max(156, Math.floor(columnWidth));
  const contentHeight = 62 + Math.ceil(visible / (dual ? 2 : 1)) * 64;
  const rows = Math.max(1, Math.ceil((contentHeight + 10) / (rowHeight + 10)));
  const singleSizes = ["2x1", "2x2", "2x3", "2x4", "2x5", "2x6"] as const;
  return dual ? (rows <= 2 ? "4x2" : "4x3") : singleSizes[Math.min(rows, singleSizes.length) - 1]!;
}

// 部分/失败采样不能证明原卷已移除；完整快照才更新卷数。
export function mergeStorageVolumes(previous: VolumeCapacity[], current?: StorageUsage) {
  if (!current || !("volumes" in current)) return previous;
  if (current.state === "stale") return previous.length ? previous : current.volumes;
  if (current.state === "ready" && !current.partial) return current.volumes;
  const byId = new Map(previous.map((volume) => [volume.id, volume]));
  for (const volume of current.volumes) byId.set(volume.id, volume);
  return [...byId.values()];
}

import { computed, shallowRef } from "vue";
import type { ArtifactView, DriftState } from "../types/workbench";

export type ViewerKind = "image" | "video";
type MediaAsset = ArtifactView & { drift?: DriftState };
const windows = { image: "/images", video: "/video" } as const;
const current = { image: shallowRef<ArtifactView>(), video: shallowRef<ArtifactView>() };

export function mediaFor(kind: ViewerKind) {
  return computed(() => current[kind].value);
}

export function requestMedia(artifact: MediaAsset): string | undefined {
  if (artifact.storage !== "saved" || artifact.drift === "missing" || artifact.drift === "pending")
    return;
  const { fileUrl, kind } = artifact;
  if (
    !fileUrl ||
    !/^\/files\/projects\/[a-z0-9]+(?:-[a-z0-9]+)*\/(?:html|images|attachments)\/[^?#\\]+$/.test(
      fileUrl,
    ) ||
    /%(?:2f|5c|3a|00)/i.test(fileUrl) ||
    fileUrl.split("/").some((part) => /^(?:\.|%2e){1,2}$/i.test(part))
  )
    return;

  const viewer =
    kind === "video" && /\.mp4$/i.test(fileUrl)
      ? "video"
      : (kind === "image" && /\.(?:png|jpe?g|webp|avif|gif)$/i.test(fileUrl)) ||
          (kind === "svg" && /\.svg$/i.test(fileUrl))
        ? "image"
        : undefined;
  if (!viewer) return;
  const previous = current[viewer].value;
  if (
    previous?.fileUrl !== fileUrl ||
    previous.id !== artifact.id ||
    previous.updatedAt !== artifact.updatedAt
  ) {
    // 源文件只在会话内传递给查看器；不写入路由、收藏或持久化设置。
    current[viewer].value = { ...artifact, previewUrl: viewer === "image" ? fileUrl : null };
  }
  return windows[viewer];
}

export function forgetMediaWindow(id: string) {
  for (const kind of ["image", "video"] as const) {
    if (windows[kind] === id) current[kind].value = undefined;
  }
}

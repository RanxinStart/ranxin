import { computed, shallowRef } from "vue";
import type { ArtifactView, DriftState } from "../types/workbench";

export type ViewerKind = "image" | "video";
type MediaAsset = ArtifactView & { drift?: DriftState };
const windows = { image: "/images", video: "/video" } as const;
const current = { image: shallowRef<ArtifactView>(), video: shallowRef<ArtifactView>() };

export function mediaFor(kind: ViewerKind) {
  return computed(() => current[kind].value);
}

export function viewerSource(
  artifact: MediaAsset,
): { kind: ViewerKind; project: string; fileUrl: string } | undefined {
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
  const project = fileUrl.split("/")[3];
  if (viewer && project) return { kind: viewer, project, fileUrl };
}

export function requestMedia(artifact: MediaAsset): string | undefined {
  const source = viewerSource(artifact);
  if (!source) return;
  const { kind: viewer, fileUrl } = source;
  const previous = current[viewer].value;
  if (
    previous?.fileUrl !== fileUrl ||
    previous.id !== artifact.id ||
    previous.updatedAt !== artifact.updatedAt
  ) {
    // 完整文件地址仅在本次查看会话使用，最近记录另存注册 ID。
    current[viewer].value = { ...artifact, previewUrl: viewer === "image" ? fileUrl : null };
  }
  return windows[viewer];
}

export function forgetMediaWindow(id: string) {
  for (const kind of ["image", "video"] as const) {
    if (windows[kind] === id) current[kind].value = undefined;
  }
}

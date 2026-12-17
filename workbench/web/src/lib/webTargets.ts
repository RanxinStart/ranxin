import { shallowRef } from "vue";

type Preview = { path: string; label: string; url: URL; id: string };
const previews = new Map<string, Preview>();
export const browserRequest = shallowRef<URL>();

// 只存进程内的显式点击，不把文件地址、外部网址和令牌写入 URL、收藏或可恢复窗口。
export function previewByPath(path: string) {
  return previews.get(path);
}
export function forgetPreview(path: string) {
  previews.delete(path);
}
export function filePreview(url: URL, origin: string) {
  return (
    url.origin === origin &&
    !url.username &&
    !url.password &&
    !url.search &&
    /^\/files\/projects\/[a-z0-9]+(?:-[a-z0-9]+)*\/(?:html|images|attachments)\/(?:[^/]+\/)*[^/]+\.html?$/i.test(
      url.pathname,
    ) &&
    !/%(?:2f|5c|00|3a)/i.test(url.pathname)
  );
}

export function requestPreview(url: URL, origin: string) {
  if (!filePreview(url, origin)) return;
  for (const entry of previews.values()) if (entry.url.href === url.href) return entry;
  const key = crypto.randomUUID().replaceAll("-", "");
  let label = url.pathname.split("/").at(-1) ?? "HTML";
  try {
    label = decodeURIComponent(label);
  } catch {
    return;
  }
  const entry = { path: "/html/" + key, id: "preview-" + key, label, url };
  previews.set(entry.path, entry);
  return entry;
}

export type SavedDownload = { filename: string; path: string; token: string };
const headers = { "x-ranxin-action": "download-local" };

async function result(response: Response): Promise<SavedDownload> {
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const error = data as { error?: unknown } | undefined;
    throw Error(
      typeof error?.error === "string" ? error.error : "下载失败，HTTP " + response.status,
    );
  }
  const saved = data as Partial<SavedDownload> | undefined;
  if (
    !saved ||
    typeof saved.filename !== "string" ||
    typeof saved.path !== "string" ||
    typeof saved.token !== "string"
  )
    throw Error("工作台未返回已保存文件的位置");
  return { filename: saved.filename, path: saved.path, token: saved.token };
}

export async function downloadFile(filename: string, data: Blob) {
  return result(
    await fetch("/api/downloads/file?" + new URLSearchParams({ name: filename }), {
      method: "POST",
      headers: { ...headers, "content-type": "application/octet-stream" },
      body: data,
    }),
  );
}

export async function downloadRegisteredFile(project: string, id: string) {
  return result(
    await fetch("/api/downloads/artifact?" + new URLSearchParams({ project, id }), {
      method: "POST",
      headers,
    }),
  );
}

export const downloadRegisteredImage = downloadRegisteredFile;

export async function revealDownload(saved: SavedDownload) {
  const response = await fetch(
    "/api/downloads/reveal?" + new URLSearchParams({ token: saved.token }),
    {
      method: "POST",
      headers,
    },
  );
  if (!response.ok) {
    const data = (await response.json().catch(() => undefined)) as { error?: unknown } | undefined;
    throw Error(typeof data?.error === "string" ? data.error : "无法打开下载文件位置");
  }
}

export function downloadMessage(saved: SavedDownload) {
  return "已保存 · " + saved.path;
}

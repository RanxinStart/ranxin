import { client } from "@/api";

export async function readYandeImage(url: string, signal?: AbortSignal) {
  try {
    const response = await client.post<Blob>(
      "/yande/image",
      { url },
      {
        headers: { "x-ranxin-action": "yande" },
        responseType: "blob",
        signal,
        timeout: 70000,
      },
    );
    return response.data;
  } catch (error) {
    const response = (error as { response?: { data?: unknown; status?: number } }).response;
    if (response?.status === 404) throw Error("请保存当前工作并重开工作台，启用图片接口");
    const data = response?.data;
    if (data instanceof Blob && data.type.includes("application/json")) {
      const reason = JSON.parse(await data.text());
      throw Error(reason.error || "下载失败");
    }
    throw error;
  }
}

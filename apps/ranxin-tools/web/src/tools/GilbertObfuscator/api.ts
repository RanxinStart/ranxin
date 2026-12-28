import { sessionVersion } from "../../auth/useAuth";
import { apiClient } from "../../composables/useApi";
import {
  type GilbertImage,
  parseSavedImage,
  parseSavedImages,
  parseSavedImageUpload,
  requireSavedImageRemoval,
} from "./composables/savedImageRecords";
import { genTimestampName } from "./composables/useGilbert";

const galleryPath = "/gilbert-images";
const maxBytes = 60 * 1024 * 1024;
const png = "image/png";

function verifySession(session: number) {
  if (sessionVersion.value !== session) throw new Error("登录身份已改变，请刷新图库后重试");
}

export async function listSavedImages(): Promise<GilbertImage[]> {
  return parseSavedImages(await apiClient.get(galleryPath));
}

/** 业务 API 使用当前身份，签名地址直传不携带登录凭证。 */
export async function saveImagePng(
  blob: Blob,
  width: number,
  height: number,
  session: number,
): Promise<GilbertImage> {
  if (!blob.size || blob.type !== png) throw new Error("请保存非空 PNG 图片");
  if (blob.size > maxBytes) throw new Error("图片超过 60 MB，请使用更小的源图");
  const filename = genTimestampName();
  const config = { toolsSessionVersion: session };
  const upload = parseSavedImageUpload(
    await apiClient.post(
      `${galleryPath}/upload-url`,
      { filename, content_type: png, size_bytes: blob.size },
      config,
    ),
  );
  verifySession(session);
  const put = await fetch(upload.upload_url, {
    method: "PUT",
    credentials: "omit",
    redirect: "error",
    headers: { "Content-Type": png },
    body: blob,
  });
  if (!put.ok) throw new Error(`上传失败（HTTP ${put.status}）`);
  verifySession(session);
  const record = parseSavedImage(
    await apiClient.post(galleryPath, { cos_key: upload.cos_key, filename, width, height }, config),
  );
  verifySession(session);
  if (
    record.cos_key !== upload.cos_key ||
    record.filename !== filename ||
    record.width !== width ||
    record.height !== height
  ) {
    throw new Error("云端返回的保存记录与请求不一致，请刷新列表确认");
  }
  return record;
}

export async function deleteSavedImage(id: string, session: number) {
  const response: unknown = await apiClient.delete(`${galleryPath}/${encodeURIComponent(id)}`, {
    toolsSessionVersion: session,
  });
  verifySession(session);
  requireSavedImageRemoval(response);
}

/** 打开和下载都取原始 PNG 字节，避免经缩略图或画布二次编码。 */
export async function fetchSavedPng(record: GilbertImage, signal?: AbortSignal): Promise<File> {
  const session = sessionVersion.value;
  const image = parseSavedImage(record);
  if (image.size_bytes > maxBytes) throw new Error("图片超过 60 MB");
  const url = new URL(image.cos_url);
  const target =
    import.meta.env.DEV && url.hostname === "cos.ranxin.cc"
      ? `/cos-proxy${url.pathname}${url.search}`
      : image.cos_url;
  const response = await fetch(target, {
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!response.ok) throw new Error(`图片读取失败（HTTP ${response.status}）`);
  if (Number(response.headers.get("content-length")) > maxBytes) throw new Error("图片超过 60 MB");
  const blob = await response.blob();
  if (blob.size > maxBytes) throw new Error("图片超过 60 MB");
  const header = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  if (![137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => header[i] === byte))
    throw new Error("云端未返回 PNG 图片，请刷新后重试");
  verifySession(session);
  return new File([blob], image.filename, { type: png });
}

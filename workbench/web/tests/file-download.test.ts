import { expect, test } from "bun:test";
import {
  downloadFile,
  downloadMessage,
  downloadRegisteredFile,
  revealDownload,
} from "../src/lib/fileDownload";

test("downloads use the local Bun API without requiring a file picker or path input", async () => {
  const prior = globalThis.fetch;
  const calls: { url: string; options?: RequestInit }[] = [];
  const saved = { filename: "图.png", path: "D:\\Downloads\\图.png", token: "id" };
  globalThis.fetch = (async (url, options) => {
    calls.push({ url: String(url), options });
    return Response.json(saved);
  }) as typeof fetch;
  try {
    const data = new Blob(["original"], { type: "image/png" });
    expect(await downloadFile("图.png", data)).toEqual(saved);
    expect(calls[0]?.url).toContain("/api/downloads/file?name=");
    expect(calls[0]?.options?.body).toBe(data);
    expect(calls[0]?.options?.headers).toMatchObject({
      "x-ranxin-action": "download-local",
      "content-type": "application/octet-stream",
    });
    expect(await downloadRegisteredFile("project", "a-1")).toEqual(saved);
    expect(calls[1]?.url).toBe("/api/downloads/artifact?project=project&id=a-1");
    await revealDownload(saved);
    expect(calls[2]?.url).toBe("/api/downloads/reveal?token=id");
    expect(calls[2]?.url).not.toContain("Downloads");
    expect(downloadMessage(saved)).toContain(saved.path);
  } finally {
    globalThis.fetch = prior;
  }
});
test("auth and disk errors are reported, never fallback to a permission popup", async () => {
  const prior = globalThis.fetch;
  globalThis.fetch = (async () =>
    Response.json({ error: "无法访问系统下载文件夹" }, { status: 400 })) as typeof fetch;
  try {
    await expect(downloadFile("foo.txt", new Blob(["abc"]))).rejects.toThrow(
      "无法访问系统下载文件夹",
    );
  } finally {
    globalThis.fetch = prior;
  }
});

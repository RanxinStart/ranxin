import { expect, test } from "bun:test";
import { createWorkbenchServer } from "../src/app.ts";
import { imageAddress, imageType } from "../src/modules/yande/image.ts";
import { galleryQueries, queryURL, readPosts } from "../src/modules/yande/service.ts";

test("gallery query is limited to the public post endpoint", () => {
  const url = queryURL(
    new URLSearchParams({ url: "https://other.example", tags: "a & b", limit: "100", page: "2" }),
  );
  expect(url.href).toBe("https://yande.re/post.json?tags=a+%26+b&limit=100&page=2");
  for (const params of ["limit=101", "page=-1", "page=1.2", `tags=${"a".repeat(301)}`])
    expect(() => queryURL(new URLSearchParams(params))).toThrow();
});
test("gallery sanitizes metadata and never substitutes a full image for a preview", () => {
  const file = "https://files.yande.re/image.jpg";
  const [post] = readPosts(
    `<html><pre>[${JSON.stringify({ id: 42, file_url: file, sample_url: file, preview_url: "https://other.example/test", source: "javascript:void(0)", tags: "x&amp;y" })}]</pre></html>`,
  );
  expect(post).toMatchObject({ original: file, sample: "", thumb: "", source: "", tags: "x&y" });
  expect(() => readPosts("<pre>[null]</pre>")).toThrow();
  expect(() => readPosts("<html>not JSON</html>")).toThrow();
});
test("one metadata query per page, coalesced requests, bounded parallelism and retry", async () => {
  let calls = 0;
  const query = galleryQueries(new AbortController().signal, async (url) => {
    calls++;
    await Bun.sleep(10);
    if (url.searchParams.get("page") === "3") throw Error("test");
    return [];
  });
  const a = new URLSearchParams(),
    b = new URLSearchParams("page=2"),
    c = new URLSearchParams("page=3");
  const both = Promise.all([query(a), query(a), query(b)]);
  await expect(query(c)).rejects.toThrow("已有两个查询");
  await both;
  await query(a);
  expect(calls).toBe(2);
  await expect(query(c)).rejects.toThrow("test");
  await expect(query(c)).rejects.toThrow("test");
  expect(calls).toBe(4);
});
test("workbench API rejects foreign pages, invalid queries and unmarked requests before launching Chrome", async () => {
  const server = createWorkbenchServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("no local server");
    const url = `http://127.0.0.1:${addr.port}/api/yande/posts`;
    const headers = { "x-ranxin-action": "yande" };
    expect((await fetch(url)).status).toBe(403);
    expect(
      (await fetch(url, { headers: { ...headers, origin: "https://other.example" } })).status,
    ).toBe(403);
    expect((await fetch(`${url}?page=0`, { headers })).status).toBe(400);
    expect((await fetch(url, { method: "HEAD", headers })).status).toBe(200);
    const image = new URL("image", url);
    const body = JSON.stringify({ url: "http://localhost/image.jpg" });
    const send = (extra: Record<string, string>) =>
      fetch(image, {
        method: "POST",
        headers: { "content-type": "application/json", ...extra },
        body,
      });
    expect((await send({})).status).toBe(403);
    expect((await send({ ...headers, origin: "https://other.example" })).status).toBe(403);
    expect((await send(headers)).status).toBe(400);
  } finally {
    server.close();
  }
});

test("image saving accepts only gallery media and verifies the response bytes", () => {
  const hash = "a".repeat(32);
  const thumb = `https://assets.yande.re/data/preview/aa/aa/${hash}.jpg`;
  const full = `https://files.yande.re/image/${hash}/yande.re%2012345.png`;
  for (const value of [thumb, full, full.replace("/image/", "/sample/")])
    expect(imageAddress(value)).toBe(value);
  for (const value of [
    null,
    "file:///photo.png",
    `${full}?extra=1`,
    full.replace("files.yande.re", "files.yande.re.example"),
    full.replace("yande.re%20", "..%2f"),
  ])
    expect(() => imageAddress(value)).toThrow();
  expect(imageType(Buffer.from("ffd8ffe0", "hex"))).toBe("image/jpeg");
  expect(imageType(Buffer.from("89504e470d0a1a0a", "hex"))).toBe("image/png");
  expect(imageType(Buffer.from("RIFF1234WEBP"))).toBe("image/webp");
  expect(() => imageType(Buffer.from("<html>not a picture</html>"))).toThrow();
});

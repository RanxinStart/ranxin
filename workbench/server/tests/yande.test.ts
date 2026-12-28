import { expect, test } from "bun:test";
import { createWorkbenchServer } from "../src/app.ts";
import {
  downloadImage,
  downloadThumbnails,
  imageAddress,
  imageType,
  streamImage,
  thumbnailAddresses,
} from "../src/modules/yande/image.ts";
import { fetchPosts, galleryQueries, queryURL, readPosts } from "../src/modules/yande/service.ts";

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
    JSON.stringify([
      {
        id: 42,
        file_url: file,
        file_size: 684032,
        sample_url: file,
        preview_url: "https://other.example/test",
        source: "javascript:void(0)",
        tags: "x&y",
      },
    ]),
  );
  expect(post).toMatchObject({
    original: file,
    fileSize: 684032,
    sample: "",
    thumb: "",
    source: "",
    tags: "x&y",
  });
  expect(() => readPosts("[null]")).toThrow();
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
test("workbench API rejects foreign pages, invalid queries and unmarked requests before network requests", async () => {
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
    const preview = new URL("preview?url=http%3A%2F%2Flocalhost%2Fimage.jpg", url);
    expect((await fetch(preview)).status).toBe(403);
    expect(
      (
        await fetch(preview, {
          headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "image" },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await fetch(preview, {
          headers: { "sec-fetch-site": "same-origin", "sec-fetch-dest": "image" },
        })
      ).status,
    ).toBe(400);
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
    const retry = (extra: Record<string, string>, urls: unknown) =>
      fetch(new URL("thumbnails", url), {
        method: "POST",
        headers: { "content-type": "application/json", ...extra },
        body: JSON.stringify(urls),
      });
    expect((await retry({}, [])).status).toBe(403);
    expect((await retry({ ...headers, origin: "https://other.example" }, [])).status).toBe(403);
    expect((await retry(headers, ["http://localhost/a.jpg"])).status).toBe(400);
  } finally {
    server.close();
  }
});

test("thumbnail recovery allows at most one batch of preview assets and excludes full images", () => {
  const hash = "a".repeat(32);
  const preview = `https://assets.yande.re/data/preview/aa/aa/${hash}.jpg`;
  const batch = Array(20).fill(preview);
  expect(thumbnailAddresses(batch)).toEqual(batch);
  for (const invalid of [
    [],
    preview,
    [...batch, preview],
    [preview, null],
    [`https://files.yande.re/image/${hash}/original.png`],
    [`https://files.yande.re/sample/${hash}/sample.jpg`],
    [preview.replace(".re/", ".re.example/")],
    [`${preview}?url=other`],
  ])
    expect(() => thumbnailAddresses(invalid)).toThrow();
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

test("native gallery networking rejects redirects and oversized or non-image responses", async () => {
  const signal = new AbortController().signal;
  const url = queryURL(new URLSearchParams("limit=10"));
  const hash = "a".repeat(32);
  const thumb = "https://assets.yande.re/data/preview/aa/aa/" + hash + ".jpg";
  const other = thumb.replace(hash, "b".repeat(32));
  const file = "https://files.yande.re/image/" + hash + "/original.jpg";
  const jpeg = Buffer.from("ffd8ffe0", "hex");
  const fetcher = (async (input: string, init: RequestInit) => {
    expect(init.redirect).toBe("error");
    expect(init.credentials).toBe("omit");
    if (input === url.href)
      return new Response(JSON.stringify([{ id: 42, preview_url: thumb, file_url: file }]));
    if (input === other) return new Response("unavailable", { status: 503 });
    return new Response(jpeg);
  }) as typeof fetch;
  expect((await fetchPosts(url, signal, fetcher))[0]?.id).toBe(42);
  expect((await downloadImage(file, signal, fetcher)).body).toEqual(jpeg);
  expect(await downloadThumbnails([thumb, other], signal, fetcher)).toEqual([
    "data:image/jpeg;base64," + jpeg.toString("base64"),
    "",
  ]);
  const oversized = (async () =>
    new Response(jpeg, { headers: { "content-length": "104857601" } })) as typeof fetch;
  await expect(downloadImage(file, signal, oversized)).rejects.toThrow("超过大小限制");
  const excessiveChunk = (async () => new Response(new Uint8Array(512 * 1024 + 1))) as typeof fetch;
  expect(await downloadThumbnails([thumb], signal, excessiveChunk)).toEqual([""]);
  const html = (async () => new Response("<html>error</html>")) as typeof fetch;
  await expect(downloadImage(file, signal, html)).rejects.toThrow("不是支持的图片格式");
  const redirect = (async () =>
    new Response(null, { status: 302, headers: { location: "http://127.0.0.1" } })) as typeof fetch;
  await expect(downloadImage(file, signal, redirect)).rejects.toThrow("HTTP 302");
});
test("image stream returns verified bytes before the remainder arrives", async () => {
  const hash = "a".repeat(32);
  const url = "https://files.yande.re/image/" + hash + "/original.jpg";
  const prefix = Buffer.from("ffd8ffe00000000000000000", "hex");
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const fetcher = (async () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(prefix);
          void gate.then(() => {
            controller.enqueue(new Uint8Array([1, 2, 3]));
            controller.close();
          });
        },
      }),
    )) as typeof fetch;
  const { body, type } = await streamImage(url, new AbortController().signal, fetcher);
  expect(type).toBe("image/jpeg");
  const chunks = body[Symbol.asyncIterator]();
  expect(Buffer.from((await chunks.next()).value)).toEqual(prefix);
  finish();
  expect(Buffer.from((await chunks.next()).value)).toEqual(Buffer.from([1, 2, 3]));
  expect((await chunks.next()).done).toBe(true);
});

import { expect, test } from "bun:test";
import { addMediaVisit, visits } from "../src/lib/mediaHistory";
import {
  forgetMediaWindow,
  mediaFor,
  modelImagePreview,
  modelPngBlob,
  requestMedia,
  requestModelImageViewer,
} from "../src/lib/mediaViewer";
import type { ArtifactView } from "../src/types/workbench";

function media(kind: ArtifactView["kind"], file: string): ArtifactView {
  return {
    id: "a-test",
    kind,
    title: "样本",
    path: file,
    fileUrl: "/files/projects/sample/attachments/" + file,
    previewUrl: null,
    status: "draft",
    storage: "saved",
    note: "",
    versionKey: "v1",
    versionConflict: false,
    updatedAt: "2026-12-17T00:00:00Z",
  };
}

test("image and video get separate fixed window ids; close clears only that viewer", () => {
  const clip = media("video", "clip.MP4");
  const image = media("svg", "diagram.svg");
  expect(requestMedia(clip)).toBe("/video");
  expect(requestMedia(image)).toBe("/images");
  expect(mediaFor("video").value?.fileUrl).toBe(clip.fileUrl);
  expect(mediaFor("image").value?.previewUrl).toBe(image.fileUrl);
  const same = mediaFor("video").value;
  expect(requestMedia({ ...clip })).toBe("/video");
  expect(mediaFor("video").value).toBe(same);
  expect(requestMedia(media("video", "next.mp4"))).toBe("/video");
  forgetMediaWindow("/video");
  expect(mediaFor("video").value).toBeUndefined();
  expect(mediaFor("image").value?.kind).toBe("svg");
  forgetMediaWindow("/images");
});

test("viewers reject paths that are not registered-file routes, absence and mismatched types", () => {
  const clip = media("video", "clip.mp4");
  for (const fileUrl of [
    "https://other.test/clip.mp4",
    "//127.0.0.1/files/projects/sample/attachments/clip.mp4",
    "/files/projects/sample/attachments/../clip.mp4",
    "/files/projects/sample/attachments/%2e%2e/clip.mp4",
    "/files/projects/sample/attachments/x%5cclip.mp4",
    "/files/projects/sample/attachments/clip.mp4?x=2",
    "/files/projects/sample/attachments/clip.svg",
  ])
    expect(requestMedia({ ...clip, fileUrl })).toBeUndefined();
  expect(requestMedia({ ...clip, storage: "pending" })).toBeUndefined();
  expect(requestMedia({ ...clip, drift: "missing" })).toBeUndefined();
});

test("recent media stores only registered identity, deduplicates and separates kinds", () => {
  const clip = media("video", "clip.mp4");
  const image = media("svg", "drawing.svg");
  const once = addMediaVisit([], "video", clip, 10);
  expect(once).toEqual([{ project: "sample", artifact: "a-test", title: "样本", at: 10 }]);
  expect(addMediaVisit(once, "video", clip, 25)).toEqual([{ ...once[0], at: 25 }]);
  expect(addMediaVisit(once, "video", image, 40)).toBe(once);
  expect(addMediaVisit([], "image", image, 40)).toHaveLength(1);
  expect(
    addMediaVisit([], "image", { ...image, fileUrl: "https://other.test/drawing.svg" }, 40),
  ).toEqual([]);
});

test("recent media keeps a bounded newest-first list and strips injected paths", () => {
  const data = Array.from({ length: 70 }, (_, i) => ({
    project: "sample",
    artifact: "a-" + i,
    title: "Title",
    at: i + 1,
    fileUrl: "file:///secret",
  }));
  const recent = visits([...data, { ...data[0], project: "../other", at: 500 }]);
  expect(recent).toHaveLength(40);
  expect(recent[0]?.at).toBe(70);
  expect(recent[0]).not.toHaveProperty("fileUrl");
  expect(recent.some((item) => item.project !== "sample")).toBe(false);
});

test("a memory-only model PNG uses the image viewer without registering media or navigating to a URL", async () => {
  const png = modelPngBlob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=",
  );
  if (!png) throw new Error("Valid PNG not accepted");
  expect(modelPngBlob("https://example.test/image.png")).toBeUndefined();
  expect(modelPngBlob("iVBORw0KGgoAAAANSUhEUg")).toBeUndefined();
  expect(modelPngBlob("iVBORw0KGgoAAAANSUhEUg!!")).toBeUndefined();
  expect(
    requestModelImageViewer("result.png", new Blob(["x".repeat(34)], { type: "text/html" })),
  ).toBeUndefined();
  expect(requestModelImageViewer("result.png", png)).toBe("/images");
  expect(mediaFor("image").value).toBeUndefined();
  const old = modelImagePreview.value?.objectUrl;
  expect(old?.startsWith("blob:")).toBe(true);
  if (!old) throw new Error("Missing preview URL");
  expect(await (await fetch(old)).blob().then((blob) => blob.type)).toBe("image/png");
  forgetMediaWindow("/video");
  expect(modelImagePreview.value?.objectUrl).toBe(old);
  requestMedia(media("image", "next.png"));
  expect(modelImagePreview.value).toBeUndefined();
  await expect(fetch(old)).rejects.toThrow();
  requestModelImageViewer("result.png", png);
  forgetMediaWindow("/images");
  expect(modelImagePreview.value).toBeUndefined();
});

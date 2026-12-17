import { expect, test } from "bun:test";
import { forgetMediaWindow, mediaFor, requestMedia } from "../src/lib/mediaViewer";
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

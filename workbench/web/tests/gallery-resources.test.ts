import { expect, test } from "bun:test";
import {
  galleryItems,
  type ProjectResource,
  resourceGroups,
} from "../src/components/project/projectResources";

function image(versionKey: string, path: string, date: string): ProjectResource {
  return {
    id: path,
    title: path,
    path,
    updatedAt: date,
    versionKey,
    versionConflict: false,
    kind: "image",
    status: "selected",
    storage: "saved",
    fileUrl: "/file",
    previewUrl: "/file",
    note: "",
  };
}

test("cross-version gallery keeps individual works and labels, without changing the manifest order", () => {
  const a = image("v1", "images/brush-v1.png", "2026-12-01T12:03:00Z");
  const b = image("v2", "images/v2/text.png", "2026-12-02T12:03:00Z");
  const c = image("v10", "images/v10/brush.png", "2026-12-13T12:03:00Z");
  const items = [a, b, c];
  expect(galleryItems(items, false)).toEqual([c, b, a]);
  expect(galleryItems(items, true).slice(-1)).toEqual([b]);
  expect(items).toEqual([a, b, c]);
  const labels = new Map([["v2", "桌面图标"]]);
  expect(resourceGroups(items, "桌面", "selected", labels)).toEqual([
    { label: "图片", items: [b] },
  ]);
  expect(resourceGroups(items, "桌面", "draft", labels)).toEqual([]);
});

test("discarded work stays separate and MP4 files retain their preview context", () => {
  const current = image("v7", "images/v7/a.png", "");
  const discarded = { ...image("v0.0", "images/v6/a.png", ""), status: "discarded" as const };
  const movie = { ...image("v7", "attachments/v7/movie.mp4", ""), kind: "video" as const };
  const supporting = { ...movie, path: "html/v7/movie.mp4" };
  expect(resourceGroups([discarded, movie, current, supporting], "", "")).toEqual([
    { label: "图片", items: [current] },
    { label: "视频", items: [movie] },
    { label: "页面配套文件", items: [supporting] },
    { label: "废稿", items: [discarded] },
  ]);
});

import { expect, test } from "bun:test";
import { isPreferenceValue } from "../../shared/preferences";
import type { GalleryPost } from "../../shared/yande";
import { findWindowApp, groups } from "../src/components/desktop/desktopApps";
import {
  comparisonDragOffset,
  comparisonImage,
  comparisonPost,
  fitImage,
  previewURL,
  thumbnailQueue,
  zoomAt,
} from "../src/lib/yande";
import {
  defaultSaveOptions,
  imageName,
  migrateSaveOptions,
  writeImage,
} from "../src/lib/yandeSave";
import { filterFavorites } from "../src/lib/yandeStorage";

const post: GalleryPost = {
  id: 1,
  thumb: "thumb",
  sample: "sample",
  original: "full",
  tags: "",
  source: "",
  rating: "s",
  score: 0,
  width: 2000,
  height: 3000,
};
test("comparison drag snaps symmetrically and respects unavailable posts", () => {
  expect(comparisonDragOffset(0, -10, 20, -3, 3)).toBe(-1);
  expect(comparisonDragOffset(0, 10, 20, -3, 3)).toBe(1);
  expect(comparisonDragOffset(0, 9, 20, -3, 3)).toBe(0);
  expect(comparisonDragOffset(0, -80, 20, -1, 2)).toBe(-1);
  expect(comparisonDragOffset(1, 80, 20, -1, 2)).toBe(2);
  expect(comparisonDragOffset(2, -40, 20, -3, 3)).toBe(0);
});
test("comparison selects at most three neighbors and never silently changes quality", () => {
  const posts = Array.from({ length: 7 }, (_, i) => ({ ...post, id: i + 1 }));
  expect(comparisonPost(posts, 3, -3)?.id).toBe(1);
  expect(comparisonPost(posts, 3, 3)?.id).toBe(7);
  expect(comparisonPost(posts, 3, 0)).toBeUndefined();
  expect(comparisonPost(posts, 0, -1)).toBeUndefined();
  expect(comparisonPost(posts, 3, 4)).toBeUndefined();
  expect(comparisonImage(posts[1], "original")).toBe("full");
  expect(comparisonImage(posts[1], "sample")).toBe("sample");
  expect(comparisonImage({ ...post, sample: "" }, "sample")).toBe("");
});
test("default file name excludes tags and only migrates the previous default", () => {
  const target = { id: 42, url: "https://files.yande.re/image/yande.re%2042%20many%20tags.png" };
  expect(imageName(target, defaultSaveOptions)).toBe("yande_42");
  expect(
    migrateSaveOptions({ ...defaultSaveOptions, pattern: "{YYYY}{MM}{DD}_{name}" }).pattern,
  ).toBe("yande_{id}");
  expect(
    migrateSaveOptions({ ...defaultSaveOptions, pattern: "{name}", regex: "hello" }).pattern,
  ).toBe("{name}");
});
test("local favorites filter by tags, rating and post number without contacting the site", () => {
  const items = [
    { ...post, id: 128, tags: "landscape river", savedAt: 2 },
    { ...post, id: 452, tags: "landscape night", rating: "q", savedAt: 1 },
  ];
  expect(filterFavorites(items, "")).toEqual(items);
  expect(filterFavorites(items, "LANDSCAPE rating:safe")).toEqual(items.slice(0, 1));
  expect(filterFavorites(items, "#452")).toEqual(items.slice(1));
  expect(filterFavorites(items, "night river")).toEqual([]);
});
test("save templates apply replacements before adding dates and sanitize paths", () => {
  const target = { id: 42, url: "https://files.yande.re/image/yande.re%2042%20landscape.png" };
  const format = {
    ...defaultSaveOptions,
    pattern: "{YYYY}{MM}{DD}_{name}_{id}",
    regex: "^(yande\\.re) (\\d+).*$",
    replacement: "$1_$2",
  };
  expect(imageName(target, format, new Date(2026, 1, 5))).toBe("20260205_yande.re_42_42");
  expect(imageName(target, { ...format, pattern: "CON" })).toBe("_CON");
  expect(imageName(target, { ...format, pattern: "a/b:c ?.." })).toBe("a_b_c _");
  expect(() => imageName(target, { ...format, regex: "[" })).toThrow();
});
test("saving chooses a numbered name and reports success only after closing", async () => {
  const written: string[] = [];
  const dir = {
    getFileHandle: async (name: string, options?: { create: boolean }) => {
      if (!options?.create && name !== "photo.jpg")
        throw new DOMException("not found", "NotFoundError");
      return {
        createWritable: async () => ({
          write: async () => written.push(name),
          close: async () => written.push("closed"),
        }),
      };
    },
  } as unknown as FileSystemDirectoryHandle;
  expect(await writeImage(dir, "photo", { blob: new Blob(["a"]), extension: "jpg" })).toBe(
    "photo (1).jpg",
  );
  expect(written).toEqual(["photo (1).jpg", "closed"]);
});
test("Yande is a standalone, pinnable app with compact geometry", () => {
  expect(findWindowApp("/yande")?.compactSize).toEqual({ w: 720, h: 520 });
  expect(groups.some((group) => group.paths.includes("/yande"))).toBe(true);
  expect(isPreferenceValue("ranxin:v5:desktop:pins:1", '["/yande"]')).toBe(true);
});
test("100 thumbnails are requested in five barriers of 20, including errors", () => {
  const queue = thumbnailQueue(Array(100).fill(post));
  expect(queue.first).toBe(20);
  for (let offset = 0; offset < 100; offset += 20) {
    expect(queue.waiting).toBe(20);
    for (let i = 19; i > 0; i--) expect(queue.settle(offset + i)).toBe(offset + 20);
    expect(queue.settle(offset + 1)).toBe(offset + 20);
    expect(queue.waiting).toBe(1);
    expect(queue.settle(offset)).toBe(Math.min(offset + 40, 100));
  }
  expect(queue.waiting).toBe(0);
});
test("missing thumbnails never block a partial batch or cause a full download", () => {
  const queue = thumbnailQueue([...Array(20).fill({ ...post, thumb: "" }), post]);
  expect(queue.first).toBe(21);
  expect(queue.unfinished).toEqual([20]);
  expect(previewURL(post)).toBe("sample");
  expect(previewURL({ ...post, sample: "full" })).toBe("thumb");
  expect(previewURL({ ...post, sample: "", thumb: "" })).toBe("");
});
test("fit is a single centered transform and zoom preserves the pointed pixel", () => {
  const fit = fitImage(2000, 1000, 800, 600);
  expect(fit).toEqual({ scale: 0.4, x: 0, y: 0 });
  const moved = zoomAt({ ...fit, x: 10, y: -20 }, 2, 110, 80);
  expect(moved).toEqual({ scale: 0.8, x: -90, y: -120 });
  expect(zoomAt(moved, 0.5, 110, 80)).toEqual({ ...fit, x: 10, y: -20 });
  expect(zoomAt(fit, 1000).scale).toBe(16);
});

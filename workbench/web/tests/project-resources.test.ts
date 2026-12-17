import { expect, test } from "bun:test";
import {
  availableFile,
  type ProjectResource,
  resourceGroups,
} from "../src/components/project/projectResources";

function resource(
  path: string,
  kind: ProjectResource["kind"],
  extra: Partial<ProjectResource> = {},
): ProjectResource {
  return {
    id: path,
    title: path,
    path,
    kind,
    status: "draft",
    note: "",
    storage: "saved",
    updatedAt: "",
    versionKey: "v1",
    versionConflict: false,
    fileUrl: "/file",
    previewUrl: null,
    ...extra,
  };
}

test("project views keep supporting images with their page and retain snapshot details", () => {
  const thumb = resource("html/thumb.webp", "image", { drift: "missing" });
  const page = resource("html/index.html", "html");
  const cover = resource("images/cover.svg", "svg");
  const copy = resource("attachments/note.txt", "file");
  const groups = resourceGroups([copy, thumb, cover, page], "", "");
  expect(groups.map((group) => group.label)).toEqual(["图片", "HTML 页面", "页面配套文件", "附件"]);
  expect(groups.flatMap((group) => group.items)).toEqual([cover, page, thumb, copy]);
});

test("resource search intersects state and hides groups with no hits", () => {
  const selected = resource("images/bg.webp", "image", { note: "Sea", status: "selected" });
  const other = resource("html/sea.html", "html");
  const items = [selected, other];
  expect(resourceGroups(items, "  sea ", "selected")).toEqual([
    { label: "图片", items: [selected] },
  ]);
  expect(resourceGroups(items, "images", "draft")).toEqual([]);
});

test("pending and missing files cannot be opened even when a stale URL exists", () => {
  const page = resource("html/index.html", "html");
  expect(availableFile({ ...page, storage: "pending" })).toBe(false);
  expect(availableFile({ ...page, drift: "missing" })).toBe(false);
  expect(availableFile({ ...page, drift: "pending" })).toBe(false);
  expect(availableFile({ ...page, drift: "changed" })).toBe(true);
});

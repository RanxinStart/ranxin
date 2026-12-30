import { expect, test } from "bun:test";
import { isPreferenceValue } from "../../shared/preferences";
import { canPreviewArtifact } from "../src/lib/artifact-preview";
import {
  forgetTextWindow,
  modelTextPreview,
  requestModelTextViewer,
  requestTextViewer,
  textArtifact,
  textFormat,
  textViewerSource,
} from "../src/lib/textViewer";
import type { ArtifactView } from "../src/types/workbench";

function asset(path: string, kind: ArtifactView["kind"] = "file"): ArtifactView {
  return {
    id: "a-test",
    path,
    kind,
    title: path,
    note: "",
    storage: "saved",
    status: "draft",
    updatedAt: "2026-12-27T00:00:00Z",
    versionKey: "v1",
    versionConflict: false,
    previewUrl: null,
    fileUrl: "/files/projects/sample/" + path.split("/").map(encodeURIComponent).join("/"),
  };
}
test("supported text formats use one fixed window, replacing the previous file", () => {
  for (const path of [
    "attachments/中文 #1.md",
    "html/app.ts",
    "html/app.vue",
    "attachments/plan.YAML",
    "attachments/hello.py",
    "attachments/Dockerfile",
    "attachments/readme.txt",
    "attachments/sample.rs",
  ]) {
    const item = asset(path);
    expect(canPreviewArtifact(item)).toBe(true);
    expect(requestTextViewer(item)).toBe("/text");
    expect(textArtifact.value?.path).toBe(path);
  }
  expect(requestTextViewer(asset("attachments/example.json", "json"))).toBe("/text");
  expect(textFormat("README.md")?.language).toBe("markdown");
  expect(textFormat("test.ts")?.label).toBe("TypeScript");
  expect(isPreferenceValue("ranxin:v5:desktop:pins:1", '["/text"]')).toBe(true);
  forgetTextWindow("/video");
  expect(textArtifact.value?.path).toBe("attachments/example.json");
  forgetTextWindow("/text");
  expect(textArtifact.value).toBeUndefined();
});
test("text preview refuses broken, unregistered, unsafe and non-text targets", () => {
  const item = asset("attachments/hello.md");
  for (const fileUrl of [
    "https://example.test/hello.md",
    "/files/projects/sample/attachments/other.md",
    "/files/projects/sample/attachments/../hello.md",
    "/files/projects/sample/attachments/hello.md?x=1",
    "/files/projects/sample/attachments/hello.md#fragment",
    "/files/projects/sample/attachments/hello%2f.md",
  ])
    expect(textViewerSource({ ...item, fileUrl })).toBeUndefined();
  for (const path of [
    "attachments/photo.png",
    "attachments/zip.zip",
    "attachments/../secret.md",
    "attachments/.env.md",
    "attachments/file.constructor",
    "attachments/test.exe",
  ])
    expect(textViewerSource(asset(path))).toBeUndefined();
  expect(textViewerSource({ ...item, storage: "pending" })).toBeUndefined();
  expect(textViewerSource({ ...item, fileState: "missing" })).toBeUndefined();
  expect(textViewerSource({ ...item, drift: "missing" })).toBeUndefined();
  expect(textViewerSource(asset("html/page.html", "html"))?.format.label).toBe("HTML 源码");
  expect(textViewerSource(asset("images/image.svg", "svg"))).toBeUndefined();
});

test("temporary model output replaces, but never impersonates, a registered text file", () => {
  requestTextViewer(asset("attachments/hello.md"));
  expect(requestModelTextViewer("result.html", "<script>alert(0)</script>")).toBeUndefined();
  expect(textArtifact.value?.path).toBe("attachments/hello.md");
  expect(requestModelTextViewer("result.json", '{"angle":"<img>"}')).toBe("/text");
  expect(textArtifact.value).toBeUndefined();
  expect(modelTextPreview.value).toEqual({
    filename: "result.json",
    text: '{"angle":"<img>"}',
    format: { language: "json", label: "JSON" },
  });
  expect(requestModelTextViewer("blank.txt", "")).toBe("/text");
  expect(modelTextPreview.value?.text).toBe("");
  expect(requestModelTextViewer("bad.csv", "a\0b")).toBeUndefined();
  expect(requestModelTextViewer("large.csv", "a".repeat(2 * 1024 * 1024 + 1))).toBeUndefined();
  requestTextViewer(asset("attachments/hello.md"));
  expect(modelTextPreview.value).toBeUndefined();
  requestModelTextViewer("result.csv", "a,b");
  expect(modelTextPreview.value?.format.label).toBe("CSV");
  forgetTextWindow("/text");
  expect(modelTextPreview.value).toBeUndefined();
  expect(textArtifact.value).toBeUndefined();
});

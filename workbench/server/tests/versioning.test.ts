import { describe, expect, test } from "bun:test";
import { groupByVersion, versionKeyOfPath } from "../src/lib/versioning.ts";

describe("versionKeyOfPath", () => {
  test("prefers the shallowest version directory", () => {
    expect(versionKeyOfPath("html/v1/index.html")).toEqual({ key: "v1", conflict: false });
    expect(versionKeyOfPath("html/v2/assets/cover-v9.png")).toEqual({
      key: "v2",
      conflict: true,
    });
  });

  test("falls back to the last version marker in the filename", () => {
    expect(versionKeyOfPath("images/cover-v1.6.png")).toEqual({ key: "v1.6", conflict: false });
    expect(versionKeyOfPath("images/cover-v1-v2.png")).toEqual({ key: "v2", conflict: true });
    expect(versionKeyOfPath("attachments/TransparentGridV2.cs")).toEqual({
      key: "v2",
      conflict: false,
    });
  });

  test("normalizes trailing zero and groups unmarked files as base", () => {
    expect(versionKeyOfPath("images/cover-v2.0.png")).toEqual({ key: "v2", conflict: false });
    expect(versionKeyOfPath("images/cover.png")).toEqual({ key: "base", conflict: false });
    expect(versionKeyOfPath("images/dev1.png")).toEqual({ key: "base", conflict: false });
  });
});

describe("groupByVersion", () => {
  const artifact = (id: string, path: string, updatedAt = "2026-11-01T00:00:00.000Z") => ({
    id,
    path,
    title: id,
    note: "",
    status: "draft" as const,
    storage: "saved" as const,
    updatedAt,
  });

  test("orders numeric versions ascending and base last", () => {
    const groups = groupByVersion([
      artifact("a-1", "images/plain.png"),
      artifact("a-2", "html/v10/index.html"),
      artifact("a-3", "html/v2/index.html"),
      artifact("a-4", "html/v1.6/index.html"),
    ]);
    expect(groups.map((group) => group.key)).toEqual(["v1.6", "v2", "v10", "base"]);
  });

  test("tracks latest update per group and flags conflicts", () => {
    const groups = groupByVersion([
      artifact("a-1", "html/v1/index.html", "2026-11-01T00:00:00.000Z"),
      artifact("a-2", "html/v1/cover-v2.png", "2026-11-02T00:00:00.000Z"),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.updatedAt).toBe("2026-11-02T00:00:00.000Z");
    expect(groups[0]?.conflict).toBe(true);
    expect(groups[0]?.artifactIds).toEqual(["a-1", "a-2"]);
  });
});

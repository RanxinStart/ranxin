import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hash, type Manifest } from "../src/lib/manifest.ts";
import { readWorkflow, recordSnapshot } from "../src/lib/workflow.ts";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "ranxin-workflow-"));
  roots.push(root);
  const dir = join(root, "projects", "home");
  mkdirSync(join(dir, "images"), { recursive: true });
  mkdirSync(join(dir, "html"), { recursive: true });
  mkdirSync(join(dir, "attachments"), { recursive: true });
  return { root, dir };
}

function manifestOf(dir: string, paths: string[]): Manifest {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: "home",
    title: "首页",
    status: "draft",
    createdAt: now,
    updatedAt: now,
    artifacts: paths.map((path, index) => {
      const content = readFileSync(join(dir, path));
      return {
        id: `a-123e4567-e89b-12d3-a456-42661417400${index}`,
        path,
        title: path,
        note: "",
        status: "draft",
        storage: "saved",
        updatedAt: now,
        sha256: hash(content),
        bytes: content.length,
      };
    }),
    events: [],
  };
}

const brief = {
  content: "# 首页\n",
  sha256: hash("# 首页\n"),
  bytes: Buffer.byteLength("# 首页\n"),
};

describe("recordSnapshot", () => {
  test("appends brief and artifact fingerprints without copying files", async () => {
    const { dir } = fixture();
    writeFileSync(join(dir, "images", "cover-v1.png"), "image");
    const manifest = manifestOf(dir, ["images/cover-v1.png"]);
    const snapshot = await recordSnapshot(dir, manifest, brief, { title: "第一次定稿" });
    expect(snapshot.title).toBe("第一次定稿");
    expect(snapshot.artifacts).toHaveLength(1);
    expect(snapshot.brief.sha256).toBe(brief.sha256);
    const workflow = readWorkflow(dir, "home");
    expect(workflow.snapshots).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(dir, "workflow.json"), "utf8")).snapshots).toHaveLength(1);
  });

  test("rejects drift and records nothing", async () => {
    const { dir } = fixture();
    writeFileSync(join(dir, "html", "index.html"), "v1");
    const manifest = manifestOf(dir, ["html/index.html"]);
    writeFileSync(join(dir, "html", "index.html"), "v2");
    await expect(recordSnapshot(dir, manifest, brief, {})).rejects.toThrow("不一致");
    expect(readWorkflow(dir, "home").snapshots).toHaveLength(0);
  });

  test("serializes concurrent snapshots", async () => {
    const { dir } = fixture();
    writeFileSync(join(dir, "html", "index.html"), "v1");
    const manifest = manifestOf(dir, ["html/index.html"]);
    await Promise.all([
      recordSnapshot(dir, manifest, brief, { title: "A" }),
      recordSnapshot(dir, manifest, brief, { title: "B" }),
    ]);
    expect(
      readWorkflow(dir, "home")
        .snapshots.map((snapshot) => snapshot.title)
        .sort(),
    ).toEqual(["A", "B"]);
  });

  test("rejects malformed workflow content", () => {
    const { dir } = fixture();
    writeFileSync(join(dir, "workflow.json"), '{"schemaVersion":1,"projectId":"home"}');
    expect(() => readWorkflow(dir, "home")).toThrow("无效快照文件");
  });
});

import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createWorkbenchServer } from "../src/app.ts";
import type { Artifact, Manifest } from "../src/lib/manifest.ts";
import type { RecycleFile } from "../src/modules/projects/recycle.ts";
import {
  applyArtifactRemoval,
  previewArtifactRemoval,
  type RemovalMode,
  type RemovalPreview,
  removeMissingArtifacts,
} from "../src/modules/projects/resource-removal.ts";
import { getProjectDetail } from "../src/modules/projects/service.ts";

const at = "2026-12-26T12:00:00.000Z";
const resources: Artifact[] = [
  {
    id: "a-123",
    path: "images/花饰 大图.png",
    title: "主图",
    status: "selected",
    storage: "saved",
    note: "历史说明",
    updatedAt: at,
  },
  {
    id: "a-456",
    path: "html/演示/正式展示.html",
    title: "展示页",
    status: "draft",
    storage: "saved",
    note: "",
    updatedAt: at,
  },
  {
    id: "a-789",
    path: "images/pending.png",
    title: "待出图",
    status: "draft",
    storage: "pending",
    note: "",
    updatedAt: at,
  },
];
const main = resources[0]!;
const html = resources[1]!;
const cleanup: Array<() => void | Promise<void>> = [];

afterEach(async () => {
  for (const action of cleanup.splice(0).reverse()) await action();
});

function setup() {
  const repo = resolve(import.meta.dir, "../../../");
  const root = mkdtempSync(join(tmpdir(), "ranxin-creative-removal-"));
  cleanup.push(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "projects", "home");
  const manifestFile = join(dir, "manifest.json");
  const metadata = () => JSON.parse(readFileSync(manifestFile, "utf8")) as Manifest;
  const artifact = join(dir, main.path);
  const page = join(dir, html.path);
  const view = join(dir, "creative-view.json");
  const groups = join(dir, "version-groups.json");
  const recycle = join(root, "test-recycle");
  const work = join(dir, "workflow.json");
  mkdirSync(join(dir, "images"), { recursive: true });
  mkdirSync(join(dir, "html", "演示"), { recursive: true });
  writeFileSync(artifact, "picture bytes");
  writeFileSync(page, "<html><h1>独立预览</h1></html>");
  writeFileSync(work, '{ "schemaVersion": 1, "projectId": "home", "snapshots": [] }\n');
  const manifest: Manifest = {
    schemaVersion: 1,
    id: "home",
    title: "资源试点",
    status: "draft",
    createdAt: at,
    updatedAt: at,
    artifacts: resources,
    events: [{ at, action: "project-created" }],
  };
  writeFileSync(manifestFile, JSON.stringify(manifest));
  writeFileSync(
    view,
    JSON.stringify({
      schemaVersion: 1,
      groups: [{ id: "work", title: "作品" }],
      resources: resources.map(({ id }) => ({ artifactId: id, groupId: "work" })),
      highlights: [main.id, html.id],
      relationTypes: [{ id: "related", label: "关联" }],
      relations: [
        { from: main.id, to: html.id, typeId: "related" },
        { from: html.id, to: main.id, typeId: "related" },
        { from: html.id, to: "work", typeId: "related" },
      ],
    }),
  );
  writeFileSync(
    groups,
    JSON.stringify({
      defaultVersion: "primary",
      labels: { primary: "主要", references: "参考" },
      assignments: { [main.id]: "references", [html.id]: "primary" },
    }),
  );
  return {
    root,
    dir,
    artifact,
    page,
    metadata,
    manifestFile,
    view,
    groups,
    recycle,
    work,
    config: {
      root,
      repositoryRoot: repo,
      rulesRoot: join(repo, "docs", "rules"),
      host: "127.0.0.1",
      port: 0,
      webDist: join(root, "dist"),
    },
  };
}

async function serve(recycle?: RecycleFile) {
  const fixture = setup();
  const server = createWorkbenchServer(fixture.config, undefined, undefined, recycle);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  cleanup.push(() => new Promise<void>((done) => server.close(() => done())));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Isolated server failed to start");
  const origin = "http://127.0.0.1:" + address.port;
  const endpoint = origin + "/api/projects/home/artifacts/" + main.id + "/removal";
  return {
    ...fixture,
    request: (preview: boolean, body: unknown, headers: Record<string, string> = {}) =>
      fetch(endpoint + (preview ? "/preview" : ""), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          "sec-fetch-site": "same-origin",
          "x-ranxin-action": "creative-resource-removal",
          ...headers,
        },
        body: JSON.stringify(body),
      }),
  };
}

test("missing resource is visible, but only explicit confirmation clears current registrations and keeps historical data", async () => {
  const f = await serve();
  unlinkSync(f.artifact);
  expect(getProjectDetail(f.root, "home").artifacts[0]).toMatchObject({
    fileState: "missing",
    fileUrl: null,
    previewUrl: null,
  });
  const workflow = readFileSync(f.work, "utf8");
  expect(f.metadata().artifacts).toHaveLength(3);
  const response = await f.request(true, { mode: "missing" });
  expect(response.status).toBe(200);
  const { result } = (await response.json()) as { result: RemovalPreview };
  expect(result).toMatchObject({ title: "主图", selected: true, path: main.path, mode: "missing" });
  expect(f.metadata().artifacts).toHaveLength(3);
  expect((await f.request(false, { mode: "missing", revision: result.revision })).status).toBe(200);
  expect(f.metadata().artifacts.map(({ id }) => id)).toEqual([html.id, "a-789"]);
  expect(f.metadata().events).toMatchObject([
    { action: "project-created" },
    { action: "artifact-removed-missing", artifact: main },
  ]);
  expect(readFileSync(f.work, "utf8")).toBe(workflow);
  expect(JSON.parse(readFileSync(f.groups, "utf8")).assignments).toEqual({ [html.id]: "primary" });
  expect(getProjectDetail(f.root, "home").creativeView).toMatchObject({
    status: "ready",
    data: {
      highlights: [html.id],
      relations: [{ from: html.id, to: "work", typeId: "related" }],
    },
  });
});

test("resource removal rejects forged origin, browser metadata, arbitrary paths and stale confirmations", async () => {
  const f = await serve();
  unlinkSync(f.artifact);
  for (const headers of [
    { origin: "null" },
    { origin: "http://127.0.0.1:23610" },
    { origin: "https://external.test" },
    { "sec-fetch-site": "same-site" },
    { "x-ranxin-action": "wrong" },
  ]) {
    expect((await f.request(true, { mode: "missing" }, headers)).status).toBe(403);
  }
  expect((await f.request(true, { mode: "missing", path: "C:/other" })).status).toBe(400);
  const plan = await previewArtifactRemoval(f.root, "home", main.id, "missing");
  const state = f.metadata();
  state.events.push({ at, action: "concurrent" });
  writeFileSync(f.manifestFile, JSON.stringify(state));
  expect((await f.request(false, { mode: "missing", revision: plan.revision })).status).toBe(409);
  const latest = await previewArtifactRemoval(f.root, "home", main.id, "missing");
  writeFileSync(f.artifact, "restored outside");
  expect((await f.request(false, { mode: "missing", revision: latest.revision })).status).toBe(409);
  expect(f.metadata().artifacts).toHaveLength(3);
  expect(readFileSync(f.artifact, "utf8")).toBe("restored outside");
});

test("external cleanup refuses dependent files, pending resources and partial batches", async () => {
  const f = setup();
  unlinkSync(f.artifact);
  const code = join(f.dir, "build.ts");
  writeFileSync(code, 'const path = "images/花饰%20大图.png";');
  await expect(previewArtifactRemoval(f.root, "home", main.id, "missing")).rejects.toThrow(
    /build\.ts/,
  );
  unlinkSync(code);
  writeFileSync(f.page, '<img src="../../images/花饰%20大图.png?x=1">');
  await expect(previewArtifactRemoval(f.root, "home", main.id, "missing")).rejects.toThrow(
    /正式展示\.html/,
  );
  const original = readFileSync(f.manifestFile, "utf8");
  expect(() => removeMissingArtifacts(f.root, "home", [main.id, html.id])).toThrow(/文件仍存在/);
  expect(() => removeMissingArtifacts(f.root, "home", [main.id, "a-789"])).toThrow(/仅可移除/);
  expect(readFileSync(f.manifestFile, "utf8")).toBe(original);
  unlinkSync(f.page);
  expect(removeMissingArtifacts(f.root, "home", [main.id, html.id])).toBe(2);
  expect(f.metadata().artifacts.map(({ id }) => id)).toEqual(["a-789"]);
});

test("refuses invalid sidecars or non-file replacements without making modifications", async () => {
  const f = setup();
  unlinkSync(f.artifact);
  mkdirSync(f.artifact);
  expect(getProjectDetail(f.root, "home").artifacts[0]).toMatchObject({ fileState: "unavailable" });
  await expect(previewArtifactRemoval(f.root, "home", main.id, "missing")).rejects.toThrow(
    /文件仍存在/,
  );
  rmdirSync(f.artifact);
  writeFileSync(
    f.view,
    '{"schemaVersion":1,"groups":[],"resources":[{"artifactId":"unknown","groupId":"missing"}]}',
  );
  await expect(previewArtifactRemoval(f.root, "home", main.id, "missing")).rejects.toThrow(
    /创作视图配置无效/,
  );
  expect(f.metadata().artifacts).toHaveLength(3);
});

test.skipIf(process.platform !== "win32")(
  "recycle confirms the original registration and clears metadata only after recycle",
  async () => {
    let moved = 0;
    let f: Awaited<ReturnType<typeof serve>>;
    f = await serve(async (file) => {
      expect(file).toBe(f.artifact);
      expect(f.metadata().artifacts.map(({ id }) => id)).toContain(main.id);
      renameSync(file, f.recycle);
      moved++;
    });
    const response = await f.request(true, { mode: "recycle" });
    expect(response.status).toBe(200);
    const { result } = (await response.json()) as { result: RemovalPreview };
    expect(moved).toBe(0);
    expect((await f.request(false, { mode: "recycle", revision: result.revision })).status).toBe(
      200,
    );
    expect(moved).toBe(1);
    expect(readFileSync(f.recycle, "utf8")).toBe("picture bytes");
    expect(existsSync(f.artifact)).toBe(false);
    expect(lstatSync(f.recycle).nlink).toBe(1);
    expect(f.metadata().events.at(-1)?.action).toBe("artifact-recycled");
  },
);

test.skipIf(process.platform !== "win32")(
  "recycle failure or concurrent metadata update restores independent bytes safely",
  async () => {
    for (const failAfterMoving of [false, true]) {
      const f = setup();
      const viewBefore = readFileSync(f.view, "utf8");
      const groupsBefore = readFileSync(f.groups, "utf8");
      const mode: RemovalMode = "recycle";
      const plan = await previewArtifactRemoval(f.root, "home", main.id, mode);
      await expect(
        applyArtifactRemoval(f.root, "home", main.id, mode, plan.revision, async (path) => {
          if (failAfterMoving) {
            renameSync(path, f.recycle);
            const revised = f.metadata();
            revised.events.push({ at, action: "concurrent" });
            writeFileSync(f.manifestFile, JSON.stringify(revised));
          } else {
            throw new Error("no bin");
          }
        }),
      ).rejects.toThrow(/已变化|不可安全更新/);
      expect(readFileSync(f.artifact, "utf8")).toBe("picture bytes");
      expect(lstatSync(f.artifact).nlink).toBe(1);
      expect(f.metadata().artifacts[0]?.id).toBe(main.id);
      expect(readFileSync(f.view, "utf8")).toBe(viewBefore);
      expect(readFileSync(f.groups, "utf8")).toBe(groupsBefore);
      expect(f.metadata().events.at(-1)?.action).toBe(
        failAfterMoving ? "concurrent" : "project-created",
      );
      expect(existsSync(join(f.root, ".local", "creative-removals", "home"))).toBe(false);
    }
  },
);

test.skipIf(process.platform !== "win32")(
  "recycle refuses resource hard links and post-preview control changes",
  async () => {
    const f = setup();
    const linked = join(f.dir, "images", "linked");
    linkSync(f.artifact, linked);
    await expect(previewArtifactRemoval(f.root, "home", main.id, "recycle")).rejects.toThrow(
      /单一普通文件/,
    );
    unlinkSync(linked);
    const plan = await previewArtifactRemoval(f.root, "home", main.id, "recycle");
    writeFileSync(f.artifact, "replaced bytes");
    const recycle = async () => {
      throw new Error("must not run");
    };
    await expect(
      applyArtifactRemoval(f.root, "home", main.id, "recycle", plan.revision, recycle),
    ).rejects.toThrow(/重新确认/);
    expect(readFileSync(f.artifact, "utf8")).toBe("replaced bytes");
  },
);
function registerHistoricalYaml(f: ReturnType<typeof setup>) {
  const m = f.metadata();
  const paths = ["attachments/old-1.yaml", "attachments/old-2.yaml", "attachments/old-3.yaml"];
  mkdirSync(join(f.dir, "attachments"), { recursive: true });
  for (const [i, path] of paths.entries()) {
    writeFileSync(join(f.dir, path), 'reference: "../images/花饰 大图.png"');
    m.artifacts.push({ ...main, id: `a-9${i}`, path, status: "archived" });
  }
  writeFileSync(f.manifestFile, JSON.stringify(m));
  return paths;
}

test("historical YAML references are warnings rather than live dependencies", async () => {
  const f = setup();
  const paths = registerHistoricalYaml(f);
  unlinkSync(f.artifact);
  const plan = await previewArtifactRemoval(f.root, "home", main.id, "missing");
  expect(plan.historicalReferences).toEqual(paths);
  await applyArtifactRemoval(f.root, "home", main.id, "missing", plan.revision);
  expect(f.metadata().artifacts.map(({ id }) => id)).not.toContain(main.id);
  for (const path of paths) {
    expect(readFileSync(join(f.dir, path), "utf8")).toBe('reference: "../images/花饰 大图.png"');
  }
});

test("three historical references never hide a current direct or indirect dependency", async () => {
  const f = setup();
  const paths = registerHistoricalYaml(f);
  unlinkSync(f.artifact);
  const plan = await previewArtifactRemoval(f.root, "home", main.id, "missing");
  expect(plan.historicalReferences).toEqual(paths);
  // A current HTML page using a historical configuration keeps its asset live.
  writeFileSync(f.page, '<script>fetch("../../attachments/old-1.yaml")</script>');
  await expect(
    applyArtifactRemoval(f.root, "home", main.id, "missing", plan.revision),
  ).rejects.toThrow(/正式展示\.html/);
  writeFileSync(f.page, '<img src="../../images/花饰%20大图.png">');
  await expect(previewArtifactRemoval(f.root, "home", main.id, "missing")).rejects.toThrow(
    /正式展示\.html/,
  );
  expect(f.metadata().artifacts.map(({ id }) => id)).toContain(main.id);
});

test("an unregistered or currently selected YAML source remains protected", async () => {
  const f = setup();
  const paths = registerHistoricalYaml(f);
  unlinkSync(f.artifact);
  const extra = join(f.dir, "live.yaml");
  writeFileSync(extra, 'file: "images/花饰 大图.png"');
  await expect(previewArtifactRemoval(f.root, "home", main.id, "missing")).rejects.toThrow(
    /live\.yaml/,
  );
  unlinkSync(extra);
  const m = f.metadata();
  const path = paths[0]!;
  m.artifacts.find((entry) => entry.path === path)!.status = "selected";
  writeFileSync(f.manifestFile, JSON.stringify(m));
  await expect(previewArtifactRemoval(f.root, "home", main.id, "missing")).rejects.toThrow(
    /old-1\.yaml/,
  );
});

test.skipIf(process.platform !== "win32")(
  "historical references permit explicitly confirmed recycle and preserve history",
  async () => {
    const f = setup();
    const paths = registerHistoricalYaml(f);
    const plan = await previewArtifactRemoval(f.root, "home", main.id, "recycle");
    expect(plan.historicalReferences).toEqual(paths);
    expect(existsSync(f.artifact)).toBe(true);
    await applyArtifactRemoval(f.root, "home", main.id, "recycle", plan.revision, async (file) => {
      renameSync(file, f.recycle);
    });
    expect(readFileSync(f.recycle, "utf8")).toBe("picture bytes");
    expect(f.metadata().events.at(-1)?.action).toBe("artifact-recycled");
    for (const path of paths) expect(existsSync(join(f.dir, path))).toBe(true);
  },
);

test("explicit historical group permits selected old YAML but preserves live paths", async () => {
  const f = setup();
  const paths = registerHistoricalYaml(f);
  const m = f.metadata();
  const old = m.artifacts.find((item) => item.path === paths[0])!;
  old.status = "selected";
  writeFileSync(f.manifestFile, JSON.stringify(m));
  const view = JSON.parse(readFileSync(f.view, "utf8"));
  view.groups.push({ id: "history", title: "历版", referenceMode: "historical" });
  view.resources.push({ artifactId: old.id, groupId: "history" });
  writeFileSync(f.view, JSON.stringify(view));
  unlinkSync(f.artifact);
  const plan = await previewArtifactRemoval(f.root, "home", main.id, "missing");
  expect(plan.historicalReferences).toEqual(paths);
  writeFileSync(f.page, '<script>fetch("../../attachments/old-1.yaml")</script>');
  await expect(previewArtifactRemoval(f.root, "home", main.id, "missing")).rejects.toThrow(
    /正式展示\.html/,
  );
});

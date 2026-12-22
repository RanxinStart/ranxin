import { resolve } from "node:path";
import { AppError } from "../server/src/error.ts";
import { catalog } from "../server/src/modules/jobs/catalog.ts";
import { registerSczq } from "../server/src/modules/jobs/lifecycle.ts";
import type { RecordDto } from "../shared/coordination.ts";
import { protectedText } from "../shared/coordination.ts";
import { DEV_API_PORT } from "../shared/ports.ts";
import type { Entry, Registry } from "../shared/registry.ts";

type Input = Record<string, unknown>;
type Service = {
  dir: string;
  name: string;
  project: string;
  externalId?: string;
  externalName?: string;
  kind: string;
  port: number;
  state: string;
  busy: boolean;
  manual: boolean;
  probes?: { ok: boolean; status: number | null; label: string }[];
  managedExternally?: boolean;
};
type Catalog = { projects: { dir: string; name: string }[]; services: Service[] };
type Route = "registry" | "services" | "baselines/coordination";
class Usage extends Error {}
const fail = (message: string): never => {
  throw new Usage(message);
};
function check(input: Input, keys: string[]) {
  if (
    !input ||
    Array.isArray(input) ||
    typeof input !== "object" ||
    Object.keys(input).some((k) => !keys.includes(k))
  )
    fail("输入包含不支持的字段，请查看 workbench/AI-MANAGEMENT.md");
}
function safe(value: string) {
  return protectedText(value)
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .slice(0, 180);
}
export async function manage(
  op: string,
  input: Input = {},
  port = Number(process.env.WORKBENCH_PORT ?? DEV_API_PORT),
) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail("工作台端口无效");
  const origin = "http://127.0.0.1:" + port;
  async function call<T>(path: Route, body?: Input): Promise<T> {
    const marker = path === "services" ? "run" : path === "registry" ? "registry" : "coordinate";
    const response = await fetch(origin + "/api/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: { origin, "x-ranxin-action": marker, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok)
      fail("工作台拒绝请求 HTTP " + response.status + "。请复查归属、版本、端口和运行状态。");
    return response.json() as Promise<T>;
  }
  const getProjects = () => call<Registry>("registry");
  const getServices = () => call<Catalog>("services");
  const getTasks = () => call<RecordDto[]>("baselines/coordination");
  const brief = (r: Entry) => ({
    dir: r.dir,
    name: safe(r.name),
    state: r.state,
    priority: r.priority,
    category: safe(r.category),
  });
  const serviceBrief = (r: Service) => ({
    id: r.dir,
    name: safe(r.name),
    project: r.project,
    externalId: r.externalId,
    externalName: r.externalName ? safe(r.externalName) : undefined,
    kind: r.kind,
    port: r.port,
    manual: r.manual,
    probes: r.probes?.map(({ label, status, ok }) => ({ label, status, ok })),
    managedExternally: r.managedExternally,
    state: r.kind === "watch" ? (r.busy ? "listening" : "unbound") : r.state,
  });
  const taskBrief = (r: RecordDto) => ({
    id: r.id,
    project: r.project,
    revision: r.revision,
    state: r.state,
    goal: safe(r.goal),
    owner: safe(r.owner),
  });
  switch (op) {
    case "projects": {
      check(input, []);
      const r = await getProjects();
      return { revision: r.revision, entries: r.entries.map(brief), candidates: r.candidates };
    }
    case "project-create":
    case "project-register":
    case "project-update":
    case "project-archive": {
      const update = op === "project-update" || op === "project-archive";
      check(
        input,
        op === "project-archive"
          ? ["dir", "revision"]
          : [
              "dir",
              "revision",
              "name",
              "category",
              "priority",
              "state",
              "description",
              "domain",
              "deployable",
              "todos",
            ],
      );
      const r = await getProjects();
      if (input.revision !== r.revision) fail("项目版本已变化，请重新查询 projects 并核对");
      const prior = r.entries.find((e) => e.dir === input.dir);
      if (update !== !!prior) fail("项目不存在或已登记");
      const { revision, ...changes } = input;
      const entry = {
        ...(prior ?? {
          priority: 1,
          state: "active",
          description: "",
          domain: "",
          deployable: false,
          todos: [],
          category: "工程",
        }),
        ...changes,
      };
      const result = await call<Registry>("registry", {
        action: update ? "edit" : op === "project-create" ? "create" : "register",
        revision,
        entry: op === "project-archive" ? { ...entry, state: "archived" } : entry,
      });
      const saved = result.entries.find((e) => e.dir === input.dir);
      return saved
        ? { revision: result.revision, entry: brief(saved) }
        : fail("写入结果未确认，请重新查询");
    }
    case "services": {
      check(input, []);
      const rows = await getServices();
      return {
        projects: rows.projects.map((p) => ({ dir: p.dir, name: safe(p.name) })),
        services: rows.services.map(serviceBrief),
      };
    }
    case "sczq-register": {
      check(input, ["script", "sha256", "withBatch"]);
      if (
        typeof input.script !== "string" ||
        typeof input.sha256 !== "string" ||
        typeof input.withBatch !== "boolean"
      )
        throw new Usage("需提供 script、sha256、withBatch");
      return registerSczq(catalog(resolve(import.meta.dir, "../..")), {
        script: input.script,
        sha256: input.sha256.toLowerCase(),
        withBatch: input.withBatch,
      });
    }
    case "service-add": {
      check(input, [
        "project",
        "name",
        "path",
        "kind",
        "port",
        "entry",
        "externalName",
        "externalId",
        "url",
      ]);

      const saved = await call<{ id: string }>("services", { ...input, action: "add" });
      const row = (await getServices()).services.find((r) => r.dir === saved.id);
      return row ? serviceBrief(row) : fail("登记结果未确认，请重新查询");
    }
    case "service-remove": {
      check(input, ["id", "port"]);
      const row = (await getServices()).services.find((r) => r.dir === input.id);
      if (
        !row?.manual ||
        row.port !== input.port ||
        (row.kind !== "health" && ["running", "starting", "stopping"].includes(row.state))
      )
        fail("仅允许移除已停止且 ID 与端口一致的手动登记");
      await call("services", { action: "remove", id: input.id });
      if ((await getServices()).services.some((r) => r.dir === input.id))
        fail("移除结果未确认，请重新查询");
      return { removed: input.id };
    }
    case "tasks": {
      check(input, []);
      return (await getTasks()).map(taskBrief);
    }
    case "task-create":
    case "task-update": {
      const update = op === "task-update";
      check(input, [
        "goal",
        "owner",
        "acceptance",
        "paths",
        "evidence",
        "next",
        "reviewer",
        "state",
        ...(update ? ["id", "revision"] : ["project"]),
      ]);
      const prior = update ? (await getTasks()).find((r) => r.id === input.id) : undefined;
      if (update && (!prior || input.revision !== prior.revision))
        fail("任务版本已变化，请重新查询并核对");
      const row = await call<RecordDto>("baselines/coordination", {
        paths: "",
        evidence: "",
        next: "",
        reviewer: "",
        state: "todo",
        revision: 0,
        ...prior,
        ...input,
      });
      return taskBrief(row);
    }
    default:
      return fail("未知操作。可用 projects、services、tasks 及 AI-MANAGEMENT.md 中列出的写操作");
  }
}
if (import.meta.main) {
  try {
    const [op, ...args] = process.argv.slice(2);
    if (!op || args.length)
      fail("用法：bun workbench/scripts/manage.ts 操作名。写入参数仅从标准输入接收 JSON");
    const read = ["projects", "services", "tasks"].includes(op ?? "");
    if (!read && process.stdin.isTTY) fail("写操作必须通过管道输入 JSON");
    const payload = read ? {} : JSON.parse((await Bun.stdin.text()).trim());
    console.log(JSON.stringify(await manage(op ?? "", payload), null, 2));
  } catch (e) {
    console.error(
      e instanceof Usage || e instanceof AppError
        ? e.message
        : "请核对标准输入 JSON 与本机工作台状态。请求结果未知时先重新查询，不要重复写入。",
    );
    process.exitCode = 1;
  }
}

import { begin, compare, list, remove } from "../workbench/server/src/modules/baselines/service.ts";

export async function runBaseline(root: string, op: string, id = "", value = "") {
  if (op === "begin") {
    const base = await begin(root, id || undefined);
    console.log(base.name, base.at, base.head, base.count, base.coverage);
    return;
  }
  if (op === "snapshots") {
    console.log((await list(root)).map((item) => item.name + ".baseline.json"));
    return;
  }
  if (op === "remove") return remove(root, id);
  if (op !== "report") throw new Error("未知基线操作");
  // Preserve the no-argument workflow while keeping named task snapshots independent.
  const base = id || (await list(root)).find((item) =>
    /^task-[0-9a-f-]{36}$/.test(item.name) || item.name === "current"
  )?.name;
  if (!base) throw new Error("请先运行 bun run ai:begin，或指定已有基线名称");
  const { changes: _changes, ...summary } = await compare(root, base, value);
  if (!id) summary.limitations.push("自动选择了最近的默认基线，并发任务请显式指定各自 ID。");
  console.log(JSON.stringify({ base, target: value || null, ...summary }, null, 2));
}

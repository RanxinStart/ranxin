import { realpathSync } from "node:fs";
import {
  baselineRecords,
  legacyBaselineDirectory,
} from "../workbench/server/src/modules/baselines/service.ts";
import {
  coordinationDirectory,
  legacyCoordination,
} from "../workbench/server/src/modules/baselines/coordination.ts";
import { legacyChecks } from "./check-results.mts";
import { initLocalRecords } from "./workbench-record-store.mts";

export async function migrateWorkbenchRecords(root: string, inspect: boolean) {
  const baselineDir = await legacyBaselineDirectory(root);
  const coordDir = await coordinationDirectory(root);
  const input = {
    baseline: baselineDir ? baselineRecords(baselineDir) : [],
    check: legacyChecks(root),
    coordination: coordDir ? legacyCoordination(coordDir) : [],
  };
  if (!inspect) return initLocalRecords(root, input);
  return {
    baseline: count(input.baseline),
    check: count(input.check),
    coordination: count(input.coordination),
  };
}
function count(rows: Iterable<unknown>) {
  let total = 0;
  for (const _row of rows) total++;
  return total;
}
if (import.meta.main) {
  const mode = process.argv[2];
  if (process.argv.length !== 3 || (mode !== "--inspect" && mode !== "--offline")) {
    console.error("用法：bun scripts/migrate-workbench-records.ts --inspect | --offline");
    process.exitCode = 1;
  } else {
    try {
      console.log(
        JSON.stringify(
          await migrateWorkbenchRecords(realpathSync(process.cwd()), mode === "--inspect"),
        ),
      );
    } catch {
      console.error("工作台记录检查或迁移失败。未改写旧文件；请检查记录格式、目录权限和文件链接。");
      process.exitCode = 1;
    }
  }
}

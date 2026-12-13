import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
const action = process.argv[2];
if (!["dev", "build", "test", "check", "typecheck", "lint"].includes(action))
  throw Error("未登记操作");
const windows = process.platform === "win32";
const args = windows
  ? [join(dirname(process.execPath), "node_modules/npm/bin/npm-cli.js"), "run", action]
  : ["run", action];
const result = spawnSync(windows ? process.execPath : "npm", args, {
  stdio: "inherit",
  shell: false,
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

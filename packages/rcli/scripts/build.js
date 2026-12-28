const { execFileSync } = require("node:child_process");
const { rmSync } = require("node:fs");
const { resolve } = require("node:path");

const root = resolve(__dirname, "..");
rmSync(resolve(root, "dist"), { recursive: true, force: true });
execFileSync(process.execPath, [require.resolve("rollup/dist/bin/rollup"), "-c"], {
  cwd: root,
  stdio: "inherit",
});

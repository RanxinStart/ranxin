import { run } from "@oclif/core";

const params = process.argv.slice(2);
if (params.length === 0) {
  console.log("使用方式: rcli <命令> [参数]");
  process.exit(1);
} else {
  run();
}

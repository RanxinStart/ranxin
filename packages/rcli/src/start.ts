import { COMMANDS } from "./commands";
import { Config } from "@oclif/core";

async function run(command: string, args: string[]) {
  new COMMANDS[command](args, await Config.load()).run();
}

// seek命令
// run("seek", ["pkg"]);

// version命令
// run("-v", []);
console.log(process.env.HOME || process.env.USERPROFILE)
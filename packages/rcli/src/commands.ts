import { getCommandArg } from "./utils";
import Dynamic from "@/commands/index";
import Git from "@/commands/git";
import DiffGet from "@/commands/git/DiffGet";
import Log from "@/commands/git/Log";
import Seek from "@/commands/seek";
import Version from "@/commands/version";
import Run from "@/commands/run";
import Memory from "@/commands/memory";
import MemorySet from "@/commands/memory/Set";
import MemoryGet from "@/commands/memory/Get";
import MemoryRemove from "@/commands/memory/Remove";
import MemoryClear from "@/commands/memory/Clear";

export const COMMANDS: Record<string, any> = {};

export function addCommands(newCommands: Record<string, any>) {
  Object.assign(COMMANDS, newCommands);
}

addCommands({
  // 调用rcli git命令
  git: Git,
  // 调用rcli git diff-get命令
  "git:diff-get": DiffGet,
  // 调用rcli git log命令
  "git:log": Log,
});

addCommands({
  seek: Seek,
  run: Run,
});

addCommands({
  memory: Memory,
  "memory:set": MemorySet,
  "memory:get": MemoryGet,
  "memory:remove": MemoryRemove,
  "memory:clear": MemoryClear,
});

// 默认的--命令
addCommands({
  ["--version"]: Version,
  ["-v"]: Version,
});

// 兜底命令：将用户输入的命令名注册为 Dynamic
// 必须放在所有显式命令注册之后，且仅当该命令名未与任何显式命令冲突时才注册
// 否则在 Windows 下 oclif 加载时序差异会导致 rcli run 被路由到 Dynamic
const dynamicCommand = getCommandArg(0);
if (dynamicCommand && !COMMANDS[dynamicCommand]) {
  COMMANDS[dynamicCommand] = Dynamic;
}

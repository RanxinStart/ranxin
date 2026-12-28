import type { Command } from "@oclif/core";
import Git from "./commands/git";
import DiffGet from "./commands/git/DiffGet";
import Log from "./commands/git/Log";
import Seek from "./commands/seek";
import Version from "./commands/version";
import Run from "./commands/run";
import Memory from "./commands/memory";
import MemorySet from "./commands/memory/Set";
import MemoryGet from "./commands/memory/Get";
import MemoryRemove from "./commands/memory/Remove";
import MemoryClear from "./commands/memory/Clear";

export const COMMANDS = {
  // 调用rcli git命令
  git: Git,
  // 调用rcli git diff-get命令
  "git:diff-get": DiffGet,
  // 调用rcli git log命令
  "git:log": Log,
  seek: Seek,
  run: Run,
  memory: Memory,
  "memory:set": MemorySet,
  "memory:get": MemoryGet,
  "memory:remove": MemoryRemove,
  "memory:clear": MemoryClear,
  ["--version"]: Version,
  ["-v"]: Version,
} satisfies Record<string, Command.Class>;

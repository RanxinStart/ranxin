// Preload only in isolated CLI children, never contact the desktop clipboard.
const cp = require("node:child_process");
const fs = require("node:fs");
const original = cp.execFileSync;
cp.execFileSync = (file, args, options) => {
  if (!["powershell", "pbcopy", "pbpaste", "wl-copy", "wl-paste", "xclip", "xsel"].includes(file)) {
    return original(file, args, options);
  }
  if (options.input === undefined) return fs.readFileSync(process.env.TEST_CLIPBOARD, "utf8");
  fs.writeFileSync(process.env.TEST_CLIPBOARD, options.input);
  return "";
};
require("node:module").syncBuiltinESMExports();

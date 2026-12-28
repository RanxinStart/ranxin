import BaseCommand from "../base/BaseCommand";
import { findScripts, resolveScript, runScript } from "../core/scripts";

export default class Dynamic extends BaseCommand {
  async run() {
    const [name, ...args] = this.argv;
    const script = resolveScript(findScripts(), name);
    if (!script) this.fail("未找到命令: " + name);
    runScript(script, args);
  }
}

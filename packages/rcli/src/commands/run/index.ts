import BaseCommand from "../../base/BaseCommand";
import { findScripts, runScript } from "../../core/scripts";
import { prompt } from "enquirer";

export default class Run extends BaseCommand {
  static description = "交互式选择并运行 package.json 中的 script";
  async run() {
    const choices = Object.entries(findScripts()).map(([name, cmd]) => ({
      name,
      message: name.padEnd(15) + " " + cmd,
    }));
    if (!choices.length) this.fail("未找到可运行的 package.json 脚本");
    const { script } = await prompt<{ script: string }>({
      type: "select",
      name: "script",
      message: "请选择要运行的脚本",
      choices,
    });
    if (script) runScript(script);
  }
}

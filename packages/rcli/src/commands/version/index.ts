import BaseCommand from "@/base/BaseCommand";
import { red, green } from "picocolors";

export default class Version extends BaseCommand {
  static description = "显示版本号";
  static examples = ["rcli version"];

  async run() {
    try {
      if (!this.config?.version) {
        throw new Error("版本号不存在");
      }
      this.log(`版本号: ${green(this.config.version)}`);
    } catch (error) {
      this.log(red("读取版本号失败"));
    }
  }
}

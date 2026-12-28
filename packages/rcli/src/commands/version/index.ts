import BaseCommand from "../../base/BaseCommand";

export default class Version extends BaseCommand {
  static description = "显示版本号";
  async run() {
    this.log("版本号: " + this.config.version);
  }
}

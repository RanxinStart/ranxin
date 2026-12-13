import { BaseCommand } from "@/base/BaseCommand";

export default class Test extends BaseCommand {
  static description = "A test command for rcli";

  async run() {
    this.log("Test command executed successfully!");
  }
}

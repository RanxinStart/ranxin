import { Command } from "@oclif/core";
import pc from "picocolors";

export default abstract class BaseCommand extends Command {
  protected success(message: string) {
    this.log(pc.green("✓") + " " + message);
  }
  protected info(message: string) {
    this.log(pc.blue("ℹ") + " " + message);
  }
  protected fail(message: string): never {
    return this.error(message, { exit: 1 });
  }
  abstract run(): Promise<void>;
}

export { BaseCommand };

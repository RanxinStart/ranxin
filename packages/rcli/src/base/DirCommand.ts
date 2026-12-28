import BaseCommand from "./BaseCommand";

export default abstract class DirCommand extends BaseCommand {
  abstract dirName: string;

  async run() {
    this.log(
      `用法：${this.dirName} <方法> <参数>
使用 ${this.dirName} --help 查看方法列表`
    );
  }
}

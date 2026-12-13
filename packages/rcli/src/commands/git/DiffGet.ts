import { BaseCommand } from "@/base/BaseCommand";
import { Args, Flags } from "@oclif/core";
import { execSync } from "child_process";
import fs from "fs-extra";
import path from "path";

export default class DiffGet extends BaseCommand {
  static description = "提取指定 commit 之间或者单次 commit 的变更文件并打包备份";

  static args = {
    commitA: Args.string({
      required: true,
      description: "开始的 Commit Hash值，或者单一提取该 Commit",
    }),
    commitB: Args.string({
      required: false,
      description: "结束的 Commit Hash值。如果不传，则提取 commitA 单次提交的变更；如果传 HEAD，则对比到最新。",
    }),
  };

  static flags = {
    output: Flags.string({
      char: 'o',
      default: 'backup',
      description: '输出备份的目录',
    })
  }

  async run() {
    const { args, flags } = await this.parse(DiffGet);
    const { commitA, commitB } = args;
    const backupDir = flags.output;

    let output = "";
    try {
      if (commitB) {
        // 获取两个提交之间的差异文件
        output = execSync(`git diff --name-only --diff-filter=ACMR ${commitA} ${commitB}`, { encoding: 'utf-8' });
      } else {
        // 获取单个提交的变动文件
        output = execSync(`git show ${commitA} --name-only --format="" --diff-filter=ACMR`, { encoding: 'utf-8' });
      }
    } catch (e) {
      console.error("获取 git 文件列表失败，请检查 commit hash 是否正确。");
      process.exit(1);
    }

    const files = output.split("\n").map(f => f.trim()).filter(f => f !== "");

    if (files.length === 0) {
      console.log("未找到变动的文件。");
      return;
    }

    // 去重
    const allFiles = [...new Set(files)];

    console.log(`准备备份 ${allFiles.length} 个文件到目录: ${backupDir}`);

    // 确保备份目录存在
    await fs.ensureDir(backupDir);

    let successCount = 0;
    // 复制文件
    for (const filePath of allFiles) {
      try {
        // 检查文件是否存在于当前工作区
        if (await fs.pathExists(filePath)) {
          const targetPath = path.join(backupDir, filePath);

          // 确保目标目录存在
          await fs.ensureDir(path.dirname(targetPath));

          // 复制文件
          await fs.copy(filePath, targetPath);
          console.log(`✅ 已备份: ${filePath}`);
          successCount++;
        } else {
          console.warn(`⚠️ 文件不存在当前工作区，跳过: ${filePath}`);
        }
      } catch (err) {
        console.error(`❌ 处理文件时出错: ${filePath}`, err);
      }
    }

    console.log(`\n🎉 备份完成！共成功备份 ${successCount} 个文件。`);
  }
}

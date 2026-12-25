export interface SkillPromptTarget {
  name: string;
  version: string;
  description?: string;
}

export function buildInstallPrompt(origin: string): string {
  const installUrl = `${origin.replace(/\/+$/, "")}/skill/install`;
  return `请安装或更新 Ranxin 技能库主技能（ranxin-skill）：
GET ${installUrl}
响应是 type=skill.install 的安装描述：先识别当前客户端的 Skill 目录，将 files[].path 相对于该目录下的 ranxin-skill/ 根目录写入（核对每个文件的 sha256，脚本按 executable 标记加执行权限；已安装则覆盖同路径文件，不删除本地额外文件；路径含绝对路径、.. 或盘符时中止），完成后报告安装版本与文件校验结果。`;
}

export function buildUseSkillPrompt(target: SkillPromptTarget, origin: string): string {
  const base = origin.replace(/\/+$/, "");
  const { name, version } = target;
  const description = target.description?.trim();
  return [
    `请使用 Ranxin 技能库中的技能「${name}」（版本 ${version}）协助我处理当前任务。`,
    "",
    "执行步骤：",
    `1. 确认本机已安装 ranxin-skill 主技能。若未安装，先请求 GET ${base}/skill/install，按返回的 type=skill.install 清单将 files[].path 写入客户端技能目录下的 ranxin-skill/ 根目录（核对 sha256、脚本加可执行位，不删除本地额外文件），再按该主技能说明完成签名身份配置。`,
    `2. 在 ranxin-skill 技能根目录运行：bash ./scripts/agent-call.sh --prepare ${name} ${version}`,
    `   Windows PowerShell 改用：& ./scripts/agent-call.ps1 --prepare ${name} ${version}`,
    "3. 完整阅读命令返回的 document（SKILL.md），并以返回的 directory 作为配套资源目录执行本次任务；同一任务内复用该目录，不修改版本缓存内文件。若正文声明了「运行前配置」，先检查 config/config.json，缺少必填值时先向我确认。",
    "4. 若首次调用提示公钥待认领，请把认领链接发给我，等我确认启用后再重试。",
    ...(description ? ["", `技能简介：${description}`] : []),
    "",
    "如果我还没给出具体任务，请先简要说明这个技能能做什么，并问我希望用它完成什么。",
  ].join("\n");
}

export function buildPrepareCommand(name: string, version: string): string {
  return `bash ./scripts/agent-call.sh --prepare ${name} ${version}`;
}

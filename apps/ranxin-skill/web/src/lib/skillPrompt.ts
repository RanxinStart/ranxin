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

export function buildUseSkillPrompt(target: SkillPromptTarget): string {
  return `请用 ranxin-skill（Ranxin 技能库）里的「${target.name}」技能（版本 ${target.version}）帮我处理当前任务。`;
}

export function buildPrepareCommand(name: string, version: string): string {
  return `bash ./scripts/agent-call.sh --prepare ${name} ${version}`;
}

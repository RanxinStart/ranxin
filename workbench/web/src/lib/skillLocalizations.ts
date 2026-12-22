import type { LocalSkill } from "@shared/local-skills";

type SkillLocalization = {
  folder: string;
  sourceName: string;
  sourceDescription: string;
  name: string;
  description: string;
};

// 中文展示词条与原声明绑定；技能内容变化后回退到原文，避免使用过时翻译。
const zhCN: readonly SkillLocalization[] = [
  {
    folder: "gpt-anime-denoise",
    sourceName: "gpt-anime-denoise",
    sourceDescription:
      "Process anime illustrations with the locally installed anime-denoise command.",
    name: "动漫插画降噪",
    description: "使用本机已安装的 anime-denoise 命令处理动漫插画。",
  },
  {
    folder: "mumu-adb-debug",
    sourceName: "mumu-adb-debug",
    sourceDescription:
      "Use ADB to inspect, copy, edit, and verify files or diagnose apps on a local MuMu Android emulator, including TapTap's bundled MuMu. 适用于模拟器 Android/data、应用私有数据、配置导入导出、读写测试和日志排查。",
    name: "MuMu 模拟器 ADB 调试",
    description:
      "使用 ADB 检查、复制、编辑和验证本机 MuMu 安卓模拟器（含 TapTap 内置 MuMu）的文件，或诊断应用。适用于模拟器 Android/data、应用私有数据、配置导入导出、读写测试和日志排查。",
  },
  {
    folder: "skill-creator",
    sourceName: "skill-creator",
    sourceDescription:
      "Create or update a Codex skill with appropriately scoped instructions and any needed supporting resources.",
    name: "Codex 技能编写",
    description: "创建或更新 Codex 技能，编写范围合适的说明并配备所需资源。",
  },
];

// 仅翻译已核对的技能标识。已声明独立显示名的技能优先使用其自身名称。
const zhNames: Readonly<Record<string, string>> = {
  "agents-init": "AI 规则体系初始化",
  "bilibili-subtitle-summary": "B 站字幕与内容总结",
  "cyberpunk-web-design": "赛博朋克网页设计",
  "dev-env-layout": "Windows 开发环境与路径",
  "mimo-plain-tts": "MiMo 中文语音朗读",
  "mumu-adb-debug": "MuMu 模拟器 ADB 调试",
  "ranxin-blog": "燃芯博客管理",
  "ranxin-memory": "燃芯记忆与知识库",
  "ranxin-photo": "燃芯照片日记",
  "ryg-code-review": "RYG 代码评审",
  "sczq-business-definition-export": "首创证券业务定义书导出",
  "skill-creator": "Codex 技能编写",
  "soul-knight-new-save": "元气骑士新存档检查",
  "soul-knight-skins": "元气骑士皮肤存档",
  "visual-novel-design": "视觉小说界面设计",
  "zentao-bug-ops": "禅道 Bug 管理",
};

export function localizeSkill(skill: LocalSkill) {
  const translation = zhCN.find(
    (item) =>
      item.folder === skill.folder &&
      item.sourceName === skill.name &&
      item.sourceDescription === skill.description,
  );
  const name =
    skill.name === skill.folder && Object.hasOwn(zhNames, skill.folder)
      ? zhNames[skill.folder]
      : undefined;
  return {
    ...skill,
    displayName: translation?.name ?? name ?? skill.name,
    displayDescription: translation?.description ?? skill.description,
    localized: !!translation || !!name,
  };
}

// skill.ranxin.cc 线上目录的中文展示名；仅用于显示，标签归属完全取线上同步的 ID。
const onlineTagLabels: Record<string, string> = {
  development: "开发",
  testing: "测试与质量",
  operations: "运维与部署",
  data: "数据与分析",
  writing: "写作与文档",
  research: "研究与检索",
  design: "设计与创作",
  productivity: "办公与效率",
  automation: "自动化与工作流",
  "agent-tools": "AI 与工具集成",
};

export function skillTagLabel(id: string) {
  return Object.hasOwn(onlineTagLabels, id) ? (onlineTagLabels[id] ?? id) : id;
}

export function matchesSkill(skill: ReturnType<typeof localizeSkill>, search: string, tag = "") {
  if (tag && !skill.onlineTags?.includes(tag)) return false;
  const query = search.trim().toLowerCase();
  return [
    skill.displayName,
    skill.displayDescription,
    skill.name,
    skill.description,
    skill.folder,
    ...(skill.onlineTags?.flatMap((id) => [id, skillTagLabel(id)]) ?? []),
  ].some((value) => value?.toLowerCase().includes(query));
}

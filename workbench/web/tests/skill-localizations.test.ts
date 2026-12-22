import { expect, test } from "bun:test";
import { localizeSkill, matchesSkill } from "../src/lib/skillLocalizations";

const english = {
  name: "gpt-anime-denoise",
  directory: "D:/skills/gpt-anime-denoise",
  folder: "gpt-anime-denoise",
  description: "Process anime illustrations with the locally installed anime-denoise command.",
};

test("中文展示保留原始名字、描述及真实使用目录", () => {
  const skill = localizeSkill(english);
  expect(skill.displayName).toBe("动漫插画降噪");
  expect(skill.displayDescription).toBe("使用本机已安装的 anime-denoise 命令处理动漫插画。");
  expect(skill.name).toBe(english.name);
  expect(skill.description).toBe(english.description);
  expect(skill.directory).toBe(english.directory);
  expect(matchesSkill(skill, "动漫插画")).toBe(true);
  expect(matchesSkill(skill, "Anime-Denoise")).toBe(true);
  expect(matchesSkill(skill, "Process anime")).toBe(true);
});

test("未知技能和已更新的说明不套用旧翻译", () => {
  const changed = { ...english, description: "Only use on explicit request." };
  const skill = localizeSkill(changed);
  expect(skill.localized).toBe(false);
  expect(skill.displayDescription).toBe(changed.description);
  expect(localizeSkill({ ...english, name: "新名称" }).displayName).toBe("新名称");
  expect(
    localizeSkill({ ...english, folder: "other", name: "新技能", description: null }).displayName,
  ).toBe("新技能");
});
test("线上已知技能采用中文标题，保留中文描述与独立声明名称", () => {
  const skill = {
    name: "agents-init",
    folder: "agents-init",
    directory: "D:/skills/agents-init",
    description: "初始化规则体系。",
  };
  expect(localizeSkill(skill).displayName).toBe("AI 规则体系初始化");
  expect(localizeSkill(skill).displayDescription).toBe(skill.description);
  expect(localizeSkill({ ...skill, name: "项目规则" }).displayName).toBe("项目规则");
  const creator = {
    name: "skill-creator",
    folder: "skill-creator",
    directory: "D:/skills/skill-creator",
    description:
      "Create or update a Codex skill with appropriately scoped instructions and any needed supporting resources.",
  };
  expect(localizeSkill(creator).displayDescription).toBe(
    "创建或更新 Codex 技能，编写范围合适的说明并配备所需资源。",
  );
  expect(
    localizeSkill({ ...creator, description: "Only on explicit request." }).displayDescription,
  ).toBe("Only on explicit request.");
});

test("标签按线上 ID 或中文名称搜索，按真实 ID 筛选", () => {
  const tagged = localizeSkill({ ...english, onlineTags: ["design", "future-id"] });
  const untagged = localizeSkill(english);
  expect(matchesSkill(tagged, "设计与创作")).toBe(true);
  expect(matchesSkill(tagged, "DESIGN")).toBe(true);
  expect(matchesSkill(tagged, "future-id")).toBe(true);
  expect(matchesSkill(tagged, "动漫插画", "design")).toBe(true);
  expect(matchesSkill(tagged, "动漫插画", "testing")).toBe(false);
  expect(matchesSkill(untagged, "动漫插画", "design")).toBe(false);
  expect(matchesSkill(untagged, "设计与创作")).toBe(false);
});

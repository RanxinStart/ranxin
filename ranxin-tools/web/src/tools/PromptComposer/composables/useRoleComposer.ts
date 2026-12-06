import { useStorage } from "@vueuse/core";
import { computed } from "vue";
import { useConfirm } from "@/composables/useConfirm";
import { useToast } from "@/composables/useToast";
import { matchingPreset, PRESETS, presetMap } from "../data/presets";
import { ALL_ROLE_PARTS, DEFAULT_TEMPLATE, ROLE_GROUPS, ROLE_STORAGE_KEY } from "../data/roleParts";
import type { RoleComposerState, Source } from "../types";

function createDefaultState(): RoleComposerState {
  const choices: Record<string, Source> = {};
  for (const part of ALL_ROLE_PARTS) choices[part.id] = part.def;
  return { choices, notes: {}, extra: "", template: DEFAULT_TEMPLATE };
}

export interface BuildResult {
  text: string;
  counts: Record<Source, number>;
  missingParts: boolean;
}

/** 与工作台原型 buildPrompt() 语义一致 */
export function buildPrompt(state: RoleComposerState): BuildResult {
  const counts: Record<Source, number> = { 1: 0, 2: 0 };
  const lines: string[] = [];

  for (const group of ROLE_GROUPS) {
    for (const part of group.parts) {
      const src: Source = state.choices[part.id] === 2 ? 2 : 1;
      counts[src] += 1;
      const note = (state.notes[part.id] ?? "").trim();
      lines.push(`- ${part.name}：图${src}${note ? `（${note}）` : ""}`);
    }
  }

  const total = counts[1] + counts[2];
  const countLine = `（共 ${total} 项 · 图1 ${counts[1]} 项 · 图2 ${counts[2]} 项）`;
  const tpl = state.template || DEFAULT_TEMPLATE;
  const extra = state.extra.trim();

  let text = tpl.split("{{COUNT}}").join(countLine);
  text = text.split("{{PARTS}}").join(lines.join("\n"));

  if (text.includes("{{EXTRA}}")) {
    text = text.split("{{EXTRA}}").join(extra ? `\n【补充要求】\n${extra}` : "");
  } else if (extra) {
    text += `\n\n【补充要求】\n${extra}`;
  }

  text = text
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text, counts, missingParts: !tpl.includes("{{PARTS}}") };
}

/** 本地草稿与界面偏好，不是业务事实来源；业务写入只走 scene-manager API */
export function useRoleComposer() {
  const toast = useToast();
  const state = useStorage<RoleComposerState>(
    ROLE_STORAGE_KEY,
    createDefaultState(),
    localStorage,
    { mergeDefaults: true },
  );

  const result = computed(() => buildPrompt(state.value));
  const activePreset = computed(() => matchingPreset(state.value.choices));

  function setPart(id: string, src: Source): void {
    state.value.choices[id] = src;
  }

  function setGroup(groupId: string, src: Source): void {
    const group = ROLE_GROUPS.find((item) => item.id === groupId);
    if (!group) return;
    for (const part of group.parts) state.value.choices[part.id] = src;
  }

  function setNote(id: string, value: string): void {
    state.value.notes[id] = value;
  }

  function applyPreset(name: string): void {
    const preset = PRESETS[name];
    if (!preset) return;
    if (preset.invert) {
      for (const part of ALL_ROLE_PARTS) {
        state.value.choices[part.id] = state.value.choices[part.id] === 2 ? 1 : 2;
      }
      toast.success("已反选全部部位");
      return;
    }
    const map = presetMap(name);
    if (!map) return;
    for (const part of ALL_ROLE_PARTS) {
      const value = map[part.id];
      if (value) state.value.choices[part.id] = value;
    }
    toast.success(`已套用：${preset.label}`);
  }

  function resetTemplate(): void {
    state.value.template = DEFAULT_TEMPLATE;
    toast.success("模板已恢复默认");
  }

  async function resetAll(): Promise<void> {
    const ok = await useConfirm({
      title: "重置构建台",
      message: "将清空全部部位选择、备注、补充要求与模板修改，确定继续吗？",
      confirmText: "重置",
      variant: "warning",
    });
    if (!ok) return;
    state.value = createDefaultState();
    toast.success("已重置为默认状态");
  }

  return {
    state,
    result,
    activePreset,
    setPart,
    setGroup,
    setNote,
    applyPreset,
    resetTemplate,
    resetAll,
  };
}

import type {
  SceneComposerState,
  SceneEffectInstance,
  SceneEffectKind,
  SceneNodeInstance,
} from "../types";

/** 单个效果器对文本的纯变换 */
export function applySceneEffect(text: string, kind: SceneEffectKind): string {
  if (!text) return text;
  if (kind === "no-wrap") {
    // 把段落换行压成一行：每行 trim 后用空格连接，折叠多余空白
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .join(" ")
      .replace(/[ \t]{2,}/g, " ");
  }
  if (kind === "dedupe-lines") {
    // 逐行去重 + 去空行，按 trim 后比较，保留首次出现顺序
    const seen = new Set<string>();
    const lines: string[] = [];
    for (const raw of text.split(/\r?\n/)) {
      const key = raw.trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      lines.push(key);
    }
    return lines.join("\n");
  }
  return text;
}

/**
 * 按节点链顺序拼接文本，并在效果器节点处对已累积文本做变换。
 * 只拼接所选值的内容，不添加任何固定文案。
 */
export function buildScenePrompt(
  state: SceneComposerState,
  order?: readonly string[],
  instances?: readonly SceneNodeInstance[],
  effects?: readonly SceneEffectInstance[],
): string {
  const contentOf = (categoryId: string, valueId: string): string => {
    const category = state.categories.find((item) => item.id === categoryId);
    const value = category?.values.find((item) => item.id === valueId);
    return value ? (value.desc ?? "").trim() : "";
  };

  const contentById = new Map<string, string>();
  if (instances?.length) {
    for (const instance of instances) {
      contentById.set(instance.id, contentOf(instance.categoryId, instance.valueId));
    }
  } else {
    for (const [categoryId, valueId] of Object.entries(state.slots)) {
      contentById.set(categoryId, contentOf(categoryId, valueId));
    }
  }
  const effectById = new Map((effects ?? []).map((effect) => [effect.id, effect.kind]));

  const rank = new Map(order?.map((id, index) => [id, index]) ?? []);
  const allIds = [...contentById.keys(), ...effectById.keys()];
  const ordered = allIds.sort((a, b) => {
    const left = rank.get(a) ?? Number.MAX_SAFE_INTEGER;
    const right = rank.get(b) ?? Number.MAX_SAFE_INTEGER;
    return left - right;
  });

  let text = "";
  for (const id of ordered) {
    const effect = effectById.get(id);
    if (effect) {
      text = applySceneEffect(text, effect);
      continue;
    }
    const content = contentById.get(id);
    if (content) text += (text ? "\n" : "") + content;
  }
  return text;
}

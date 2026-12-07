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
  if (kind === "yaml-array-to-json") {
    // 连续的 "- 项" 行合并为 [a,b,c]；其余行原样保留。
    // 项内容取 "- " 之后并去掉首尾空白；空项跳过。
    const out: string[] = [];
    let items: string[] = [];
    const flush = () => {
      if (items.length) out.push(`[${items.join(",")}]`);
      items = [];
    };
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*-\s+(.+?)\s*$/);
      if (match) {
        const item = match[1].trim();
        if (item) items.push(item);
      } else {
        flush();
        out.push(line);
      }
    }
    flush();
    return out.join("\n");
  }
  if (kind === "remove-spaces") {
    // 删除所有空格与制表符，保留换行
    return text.replace(/[ \t]/g, "");
  }
  if (kind === "merge-spaces") {
    // 合并连续空格（含制表符）为一个，保留换行
    return text.replace(/[ \t]{2,}/g, " ");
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
 * 按节点链顺序拼接文本。值节点之间始终用 \n 分隔（即分类之间分行）。
 * - no-wrap / merge-spaces / yaml-array-to-json：值级效果器，对每个分类值内部变换，分类之间仍分行；位置不影响结果。
 * - dedupe-lines：段级效果器，在链中所在位置对累积文本逐行去重。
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

  const effectList = effects ?? [];
  const valueKinds = ["yaml-array-to-json", "no-wrap", "merge-spaces", "remove-spaces"].filter(
    (kind) => effectList.some((effect) => effect.kind === kind),
  ) as SceneEffectKind[];
  // 值级效果器：分类之间的分隔在拼接阶段用 \n 加上，不受影响。
  // 顺序固定：YAML 数组转换（依赖换行识别列表项）→ 换行改空格 → 合并空格 → 去除空格。
  const normalizeValue = (text: string): string => {
    let out = text;
    for (const kind of valueKinds) out = applySceneEffect(out, kind);
    return out;
  };

  const contentById = new Map<string, string>();
  if (instances?.length) {
    for (const instance of instances) {
      contentById.set(
        instance.id,
        normalizeValue(contentOf(instance.categoryId, instance.valueId)),
      );
    }
  } else {
    for (const [categoryId, valueId] of Object.entries(state.slots)) {
      contentById.set(categoryId, normalizeValue(contentOf(categoryId, valueId)));
    }
  }
  const effectById = new Map(effectList.map((effect) => [effect.id, effect.kind]));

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
      // no-wrap 已在值收集阶段处理；这里只处理段级效果器
      if (effect === "dedupe-lines") text = applySceneEffect(text, effect);
      continue;
    }
    const content = contentById.get(id);
    if (content) text += (text ? "\n" : "") + content;
  }
  return text;
}

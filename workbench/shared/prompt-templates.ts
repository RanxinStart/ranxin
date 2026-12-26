export type PromptDefinition = {
  id: string;
  title: string;
  group: string;
  body: string;
  variables: readonly string[];
  fixedSuffix?: string;
  note?: string;
};

export const builtinPrompts = [
  { id: "start-project", title: "在此项目开始工作", group: "项目", body: "在{{项目名称}}项目下完成需求，需求内容：", variables: ["项目名称"] },
  { id: "project-create", title: "新建项目", group: "项目", body: "新建并登记项目，项目要求：", variables: [] },
  { id: "project-register", title: "登记已有项目", group: "项目", body: "登记已有项目目录 {{项目目录}}，保留目录。", variables: ["项目目录"] },
  { id: "project-edit", title: "编辑项目资料", group: "项目", body: "更新项目 {{项目目录}} 的登记资料，修改内容：", variables: ["项目目录"] },
  { id: "project-todo", title: "更新项目待办", group: "项目", body: "更新项目 {{项目目录}} 的待办，修改内容：", variables: ["项目目录"] },
  { id: "project-archive", title: "归档项目", group: "项目", body: "仅逻辑归档项目 {{项目目录}}，保留文件。", variables: ["项目目录"] },
  { id: "project-restore", title: "恢复项目", group: "项目", body: "恢复项目 {{项目目录}} 的登记状态。", variables: ["项目目录"] },
  { id: "queue-claim", title: "领取任务完成", group: "AI 任务", body: "请领取并完成工作台中待分配的用户任务。", variables: [], fixedSuffix: "规则：docs/guides/ai-workflows.md「用户任务收件箱」。", note: "仓库地址和工作台端口由当前运行环境补充。" },
  { id: "queue-order", title: "按顺序领取指定任务", group: "AI 任务", body: "请按以下顺序领取并完成工作台中的用户任务（只处理这些任务 ID，不换领其他任务）：\n{{任务列表}}", variables: ["任务列表"], fixedSuffix: "若某项已被领取、取消或范围冲突，请说明情况，不自行改用其他任务。\n规则：docs/guides/ai-workflows.md「用户任务收件箱」。", note: "顺序与 ID 由当前选择生成，仓库地址和端口由工作台补充。" },
  { id: "queue-discover", title: "发现任务", group: "AI 任务", body: [
    "请分析当前项目的下一步工作建议。先读根 AGENTS.md 与相关项目规则，只读分析，不修改代码、不领取或执行任务。",
    "仓库：{{仓库目录}}",
    "按项目范围综合以下信息：近期 Git 提交、未提交改动（git status / diff）、已完成任务的后续空间、有效待办（工作台 AI 任务与项目待办）、常用项目、技术偏好与既有约定，以及明确放弃的方向。",
    "排除重复、已完成、已放弃和过时事项；不要重复已有待分配任务。",
    "给出编号候选清单（1. 2. 3. …），每项列出：短标题、依据（具体提交、文件、待办或记录）、预期收益、估计工作量（小/中/大），并标注属于「已有问题」还是「新创意」。",
  ].join("\n"), variables: ["仓库目录"], fixedSuffix: [
    "本次只读分析，不修改代码，不领取或执行任务。",
    "列完后请我按编号挑选（例如回复 1,3）。只有我明确确认的编号才录入，不要自行录入、领取或执行。",
    "录入确认项时保持用户来源、排队、待分配：",
    "bun run ai:task user-add <任务ID> <短标题> <输入>",
    "其中任务ID 为 user- 加随机 UUID；输入保留候选的依据与验收要点，不写凭证。",
    "规则：docs/guides/ai-workflows.md「用户任务收件箱」。",
  ].join("\n") },
  { id: "service-add", title: "登记本地服务", group: "本地服务", body: "为{{项目范围}}登记服务，不启动。服务要求：", variables: ["项目范围"], note: "仓库和管理规则由对应的复制入口补充。" },
  { id: "service-remove", title: "移除服务登记", group: "本地服务", body: "仅移除服务登记 {{服务目录}}（端口 {{端口}}），保留文件。", variables: ["服务目录", "端口"] },
  { id: "automation-register", title: "登记脚本", group: "自动化脚本", body: "请登记自动化脚本，先不执行。请按步骤定义要提取、传入下一步和最终展示的字段，敏感值从运行环境单独读取。脚本需求：", variables: [] },
  { id: "automation-update", title: "修改脚本", group: "自动化脚本", body: "请修改自动化脚本 {{标识}}（版本 {{版本}}），先不执行。修改要求：", variables: ["标识","版本"] },
  { id: "automation-delete", title: "删除脚本", group: "自动化脚本", body: "请删除自动化脚本 {{标识}}（版本 {{版本}}）。", variables: ["标识","版本"] },
  { id: "automation-run", title: "运行脚本", group: "自动化脚本", body: "请核对并运行已登记脚本 {{标识}}（版本 {{版本}}），完成后汇总选定结果。", variables: ["标识","版本"] },
  { id: "automation-stop", title: "停止执行", group: "自动化脚本", body: "请停止自动化运行 {{标识}}。", variables: ["标识"] },
  { id: "automation-target-register", title: "登记 SSH 连接", group: "自动化脚本", body: "请登记自动化 SSH 连接，不连接远端。连接要求：", variables: [] },
  { id: "automation-target-update", title: "修改 SSH 连接", group: "自动化脚本", body: "请修改自动化 SSH 连接 {{标识}}（版本 {{版本}}）。修改要求：", variables: ["标识","版本"] },
  { id: "automation-target-delete", title: "删除 SSH 连接", group: "自动化脚本", body: "请移除自动化 SSH 连接 {{标识}}（版本 {{版本}}）。", variables: ["标识","版本"] },
  { id: "studio-snapshot", title: "记录创作快照", group: "创作空间", body: "请为 Ranxin 创作任务 {{任务ID}} 记录当前快照。", variables: ["任务ID"], fixedSuffix: "规则：workbench/AGENTS.md。" },
] as const satisfies readonly PromptDefinition[];

export type BuiltinPromptId = (typeof builtinPrompts)[number]["id"];
export type PersonalPrompt = { id: string; title: string; category: string; body: string };
export type PromptStore = {
  overrides: Partial<Record<BuiltinPromptId, string>>;
  personal: PersonalPrompt[];
};
export type PromptState = { revision: string; store: PromptStore };
export const emptyPrompts = (): PromptStore => ({ overrides: {}, personal: [] });
export const maxPromptLength = 8000;
const token = /\{\{([^{}\r\n]{1,40})\}\}/gu;
const variableName = /^[\p{L}\p{N}_ -]{1,40}$/u;
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function promptVariables(body: string) {
  return [...new Set(Array.from(body.matchAll(token), (match) => match[1] ?? ""))];
}

export function builtinPrompt(id: BuiltinPromptId): PromptDefinition {
  const found = builtinPrompts.find((item) => item.id === id);
  if (!found) throw Error("未知内置提示词");
  return found;
}

export function validPromptBody(body: unknown, required?: readonly string[]): body is string {
  if (typeof body !== "string" || !body.trim() || body.length > maxPromptLength) return false;
  const vars = promptVariables(body);
  if (vars.some((name) => !variableName.test(name))) return false;
  if (required && (vars.some((name) => !required.includes(name)) ||
      required.some((name) => !vars.includes(name)))) return false;
  return true;
}

export function validPromptStore(value: unknown): value is PromptStore {
  if (!isRecord(value) || Object.keys(value).length !== 2 ||
      !isRecord(value.overrides) || !Array.isArray(value.personal) || value.personal.length > 100)
    return false;
  for (const [id, body] of Object.entries(value.overrides)) {
    const def = builtinPrompts.find((item) => item.id === id);
    if (!def || !validPromptBody(body, def.variables)) return false;
  }
  const ids = new Set<string>();
  for (const item of value.personal) {
    if (!isRecord(item) || Object.keys(item).length !== 4 ||
        typeof item.id !== "string" || !/^personal-[0-9a-f-]{36}$/.test(item.id) ||
        typeof item.title !== "string" || !item.title.trim() || item.title.length > 100 ||
        typeof item.category !== "string" || item.category.length > 40 ||
        !validPromptBody(item.body) || ids.has(item.id)) return false;
    ids.add(item.id);
  }
  return true;
}

// 只替换一次；变量值是普通文本，不执行或递归解释。
export function fillPrompt(body: string, variables: Record<string, string>) {
  return body.replace(token, (match, name: string) =>
    Object.hasOwn(variables, name) ? variables[name] ?? match : match,
  );
}

export function renderBuiltin(id: BuiltinPromptId, store: PromptStore, variables: Record<string, string> = {}) {
  const def = builtinPrompt(id);
  const candidate = store.overrides[id];
  const body = validPromptBody(candidate, def.variables) ? candidate : def.body;
  return [fillPrompt(body, variables), def.fixedSuffix].filter(Boolean).join("\n");
}

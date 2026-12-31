export const caseDemos = ["layout", "automation", "button-drag", "node-link"] as const;
export type CaseDemo = (typeof caseDemos)[number];
export type ReferenceRender =
  | { kind: "demo"; demo: CaseDemo }
  | { kind: "images"; images: { projectId: string; path: string; alt: string }[] };

export interface ReferenceCase {
  id: string;
  title: string;
  category: string;
  summary: string;
  sources: string[];
  qualities: string[];
  preview?: string;
  tags?: string[];
  htmlPreview?: { projectId: string; path: string };
  render: ReferenceRender;
}

export const caseCatalogPath = "workbench/cases/catalog.json";

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= max &&
  !/[\u0000-\u001f\u007f]/.test(value);

export function repositoryReference(value: unknown): value is string {
  return validText(value, 320) &&
    !/[\\:%?#]/.test(value) &&
    value.split("/").every((part) => !!part && part !== "." && part !== ".." && !part.startsWith("."));
}

export function casePreview(value: unknown): value is string {
  return typeof value === "string" &&
    /^\/(?:[a-z0-9-]+|projects\/[a-z0-9-]+|rules\/[a-z0-9-]+)$/.test(value) &&
    value !== "/reference-cases";
}

export function caseImageUrl(image: { projectId: string; path: string }) {
  return "/files/projects/" + image.projectId + "/" + image.path.split("/").map(encodeURIComponent).join("/");
}

function parseHtmlPreview(value: unknown): { projectId: string; path: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("HTML 预览无效");
  const { projectId, path } = value as Record<string, unknown>;
  if (!validText(projectId, 64) || !slug.test(projectId) || !repositoryReference(path) ||
    !/^html\/.+\.html?$/i.test(path)) throw new Error("HTML 必须为登记的创作项目页面");
  return { projectId, path };
}

function parseRender(value: unknown): ReferenceRender {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("案例缺少可渲染示例");
  const raw = value as Record<string, unknown>;
  if (raw.kind === "demo" && caseDemos.includes(raw.demo as CaseDemo))
    return { kind: "demo", demo: raw.demo as CaseDemo };
  if (raw.kind === "images" && Array.isArray(raw.images) && raw.images.length > 0 && raw.images.length <= 12) {
    const images = raw.images.map((entry: unknown) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("案例图片无效");
      const { projectId, path, alt } = entry as Record<string, unknown>;
      if (!validText(projectId, 64) || !slug.test(projectId) || !repositoryReference(path) ||
          !/^(?:images|attachments)\/.+\.(?:png|jpe?g|webp|gif|avif)$/i.test(path) || !validText(alt, 160))
        throw new Error("案例图片必须为登记的项目图片");
      return { projectId, path, alt };
    });
    return { kind: "images", images };
  }
  throw new Error("案例渲染类型无效");
}

export function parseCaseCatalog(value: unknown): ReferenceCase[] {
  if (!Array.isArray(value) || value.length > 400) throw new Error("案例清单格式或数量无效");
  const ids = new Set<string>();
  return value.map((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("案例格式无效");
    const { id, title, category, summary, sources, qualities, preview, tags, render, htmlPreview } = item as Record<string, unknown>;
    if (!validText(id, 64) || !slug.test(id) || ids.has(id) ||
      !validText(title, 100) || !validText(category, 32) || !validText(summary, 500) ||
      !Array.isArray(sources) || !sources.length || sources.length > 12 || !sources.every(repositoryReference) ||
      !Array.isArray(qualities) || !qualities.length || qualities.length > 12 ||
      !qualities.every((q) => validText(q, 240)) ||
      (preview !== undefined && !casePreview(preview)) ||
      (tags !== undefined && (!Array.isArray(tags) || tags.length > 12 || !tags.every((tag) => validText(tag, 32))))) {
      throw new Error("案例字段无效或 ID 重复");
    }
    ids.add(id);
    return { id, title, category, summary, sources: [...sources], qualities: [...qualities],
      ...(typeof preview === "string" ? { preview } : {}),
      ...(Array.isArray(tags) ? { tags: [...tags] } : {}), render: parseRender(render),
      ...(htmlPreview === undefined ? {} : { htmlPreview: parseHtmlPreview(htmlPreview) }) };
  });
}

export function caseInstruction(item: ReferenceCase): string {
  return [
    "我想要这个：" + item.title,
    item.category === "画风参考"
      ? "请参考以下画风和可视样例；仅迁移笔触、线条、色彩、明暗和造型语言，不默认照搬人物身份、服饰或构图。"
      : "请参考仓库中的以下案例实现本次指定的功能或交互；先读适用规则及案例源码，复用现有组件或设计思路。",
    ...item.sources.map((path) => "- " + path),
    ...(item.render.kind === "images" ? item.render.images.map((image) => "- workbench/projects/" + image.projectId + "/" + image.path) : []),
    ...(item.htmlPreview ? ["- workbench/projects/" + item.htmlPreview.projectId + "/" + item.htmlPreview.path] : []),
    "参考重点：",
    ...item.qualities.map((quality) => "- " + quality),
    item.category === "画风参考" ? "具体角色、服饰、构图与输出要求以本次需求为准。" : "仅应用与本次需求有关的部分，保留目标项目原有功能与约束，不整页照搬或新增无关功能。",
    "任务需求：",
  ].join("\n");
}

export const collectCaseInstruction =
  "请将本次对话指定的优秀案例收录到 workbench/cases/catalog.json，按同目录 README.md 的约定记录真实来源、适用场景和值得复用的细节；已有相同案例优先更新，不复制源码或把参考提升为强制规则。\n案例：";

export function filterCases(items: readonly ReferenceCase[], search: string, category: string) {
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const content = [item.title, item.category, item.summary, ...item.sources, ...item.qualities, ...(item.tags ?? [])].join(" ").toLowerCase();
    return (!category || item.category === category) && terms.every((term) => content.includes(term));
  });
}

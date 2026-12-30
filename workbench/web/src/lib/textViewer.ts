import { computed, shallowRef } from "vue";
import type { ArtifactView, DriftState } from "../types/workbench";
import type { SourceLanguage } from "./source-highlight";

type TextAsset = ArtifactView & { drift?: DriftState };
type TextFormat = { language: SourceLanguage; label: string };
const formats = new Map<string, TextFormat>();
function format(extensions: string, language: SourceLanguage, label: string) {
  for (const extension of extensions.split(" ")) formats.set(extension, { language, label });
}
format("md markdown mdx", "markdown", "Markdown");
format("json jsonc jsonl ndjson gltf", "json", "JSON");
format("yaml yml", "config", "YAML");
format("toml ini cfg conf properties", "config", "配置");
format("ts mts cts tsx", "code", "TypeScript");
format("js mjs cjs jsx", "code", "JavaScript");
format("vue svelte", "code", "组件源码");
format("css scss sass less", "code", "CSS");
format("py pyi", "script", "Python");
format("sh bash zsh fish", "script", "Shell");
format("ps1 psm1 psd1", "script", "PowerShell");
format("bat cmd", "script", "Batch");
format("rs", "code", "Rust");
format("c h cpp cxx cc hpp hxx cs", "code", "C / C++ / C#");
format("java kt kts swift go dart", "code", "源码");
format("rb pl r lua php sql", "script", "源码");
format("xml xsl xsd", "svg", "XML");
format("html htm", "svg", "HTML 源码");
format("txt log csv tsv diff patch", "plain", "纯文本");

export function textFormat(path: string): TextFormat | undefined {
  const name = path.split("/").at(-1)?.toLowerCase() ?? "";
  if (name === "dockerfile" || name.startsWith("dockerfile."))
    return { language: "script", label: "Dockerfile" };
  if (name === "makefile" || name === "cmakelists.txt")
    return { language: "script", label: "构建脚本" };
  const extension = name.match(/\.([a-z0-9]+)$/)?.[1];
  return extension ? formats.get(extension) : undefined;
}

// 仅使用已登记的、同源的确切文件地址。HTML 和媒体仍走自己的预览入口。
export function textViewerSource(artifact: TextAsset) {
  if (
    artifact.storage !== "saved" ||
    artifact.fileState ||
    artifact.drift === "missing" ||
    artifact.drift === "pending" ||
    (artifact.kind !== "file" && artifact.kind !== "json" && artifact.kind !== "html")
  )
    return;
  const format = textFormat(artifact.path);
  const url = artifact.fileUrl;
  const project = url?.match(/^\/files\/projects\/([a-z0-9]+(?:-[a-z0-9]+)*)\//)?.[1];
  const segments = artifact.path.split("/");
  if (
    !format ||
    !url ||
    !project ||
    !["images", "html", "attachments"].includes(segments[0] ?? "") ||
    segments.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        /[\\:\0]/.test(part) ||
        /^\.env(?:\.|$)/i.test(part),
    ) ||
    url !== "/files/projects/" + project + "/" + segments.map(encodeURIComponent).join("/")
  )
    return;
  return { format, project, url };
}

const current = shallowRef<TextAsset>();
const modelText = shallowRef<{ filename: string; text: string; format: TextFormat }>();
export const modelTextPreview = computed(() => modelText.value);

// 模型输出只读、只驻留内存；这里没有文件路径、URL 或持久记录。
export function requestModelTextViewer(filename: string, text: string): string | undefined {
  const kind = /\.(txt|json|csv)$/i.exec(filename)?.[1]?.toLowerCase();
  if (!kind || typeof text !== "string" || text.includes("\0") || text.length > 2 * 1024 * 1024)
    return;
  const format = textFormat(filename);
  if (!format) return;
  current.value = undefined;
  modelText.value = {
    filename,
    text,
    format: kind === "csv" ? { ...format, label: "CSV" } : format,
  };
  return "/text";
}
export const textArtifact = computed(() => current.value);

export function requestTextViewer(artifact: TextAsset): string | undefined {
  if (!textViewerSource(artifact)) return;
  modelText.value = undefined;
  current.value = { ...artifact };
  return "/text";
}

export function forgetTextWindow(id: string) {
  if (id === "/text") {
    current.value = undefined;
    modelText.value = undefined;
  }
}

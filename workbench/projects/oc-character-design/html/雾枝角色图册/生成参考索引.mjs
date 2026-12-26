import { resolve } from "node:path";

const project = resolve(import.meta.dir, "../..");
const manifest = await Bun.file(resolve(project, "manifest.json")).json();
const profiles = manifest.artifacts.filter(
  (asset) =>
    asset.storage === "saved" &&
    /^attachments\/雾枝-完整主设定-v\d+(?:\.\d+)*\.yaml$/u.test(asset.path),
);
if (profiles.length !== 1) throw new Error("attachments 根应有且仅有一份当前完整主设定；历版主设放在历版设定目录");

const [profile] = profiles;
const source = Bun.YAML.parse(await Bun.file(resolve(project, profile.path)).text());
const version = /^attachments\/雾枝-完整主设定-v(\d+(?:\.\d+)*)\.yaml$/u.exec(profile.path)?.[1];
if (!version || String(source.profile_version) !== version) {
  throw new Error("当前主设文件名的版本与 profile_version 不一致");
}
const index = source.visual_reference_index;
if (
  !index?.parts ||
  !Array.isArray(index.confirmed) ||
  !Array.isArray(index.supporting) ||
  !Array.isArray(index.pending_breakdowns) ||
  !Array.isArray(index.historical_breakdowns)
) {
  throw new Error("完整主设定缺少 visual_reference_index");
}

const assets = new Map(manifest.artifacts.map((asset) => [asset.path, asset]));
const paths = new Set();
const referencedParts = new Set();
const current = [...index.confirmed, ...index.supporting];
for (const entry of [...current, ...index.historical_breakdowns]) {
  if (!Object.hasOwn(index.parts, entry.part) || !entry.title || !entry.status || !entry.scope || !entry.evidence) {
    throw new Error(`参考项缺少有效部位、状态、范围或依据：${entry.path}`);
  }
  if (typeof entry.path !== "string" || !entry.path.startsWith("../images/")) {
    throw new Error(`参考项必须指向项目图片：${entry.path}`);
  }
  const path = entry.path.slice(3);
  const partPath = `${entry.part}/${path}`;
  if (paths.has(partPath)) throw new Error(`同一部位的参考图重复登记：${path}`);
  if (assets.get(path)?.storage !== "saved" || !(await Bun.file(resolve(project, path)).exists())) {
    throw new Error(`参考图尚未登记或落盘：${path}`);
  }
  paths.add(partPath);
}
const usedSlots = new Set();
for (const entry of current) {
  referencedParts.add(entry.part);
  if (!entry.slot) continue;
  const key = `${entry.part}/${entry.slot}`;
  if (!["breakdown", "normal"].includes(entry.slot) || usedSlots.has(key)) {
    throw new Error(`部位参考位重复或无效：${key}`);
  }
  usedSlots.add(key);
}
if (referencedParts.size !== Object.keys(index.parts).length) {
  throw new Error("存在未关联参考图的部位");
}
for (const entry of index.pending_breakdowns) {
  if (!Object.hasOwn(index.parts, entry.part) || !entry.scope) {
    throw new Error(`待拆解项缺少有效部位或用途：${entry.part}`);
  }
}

const preview = index.front_preview;
if (!preview?.path?.startsWith("../images/") || !preview.title || !preview.scope || !preview.evidence) {
  throw new Error("缺少正面组合预览的文件、标题、用途或来源");
}
const previewPath = preview.path.slice(3);
if (assets.get(previewPath)?.storage !== "saved" || !(await Bun.file(resolve(project, previewPath)).exists())) {
  throw new Error(`组合预览尚未登记或落盘：${previewPath}`);
}

const gallery = {
  profileVersion: source.profile_version,
  profilePath: profile.path,
  index,
};
const start = '<script type="application/json" id="reference-data">';
const block = /<script type="application\/json" id="reference-data">[\s\S]*?<\/script>/u;
const data = JSON.stringify(gallery).replaceAll("<", "\\u003c");
const target = Bun.file(resolve(import.meta.dir, "雾枝角色图册.html"));
const html = await target.text();
if (!block.test(html)) throw new Error("找不到图册的 reference-data 数据区");

const nextHtml = html.replace(block, () => `${start}\n${data}\n  </script>`);
if (process.argv.includes("--check")) {
  if (nextHtml !== html) throw new Error("图册的参考图数据落后于当前主设定");
} else if (nextHtml !== html) {
  await Bun.write(target, nextHtml);
}

const breakdownCount = current.filter((entry) => entry.slot === "breakdown").length;
console.log(`雾枝 v${gallery.profileVersion}：${Object.keys(index.parts).length} 个部位，${breakdownCount} 张独立拆解。`);

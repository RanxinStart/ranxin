import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import overrides from "./data/wd-tags-zh-overrides.json" with { type: "json" };

const [wdIndex, primaryDatabase, supplementCsv] = process.argv.slice(2);
if (!wdIndex || !primaryDatabase || !supplementCsv) {
  throw new Error(
    "用法：bun generate-wd-zh.ts <selected_tags.csv> <主词典 tag.sqlite> <补充词典 CSV>",
  );
}
const { Database } = createRequire(import.meta.url)("bun:sqlite") as {
  Database: new (
    path: string,
    options: { readonly: true },
  ) => {
    query(sql: string): { get(name: string): { cn_name: string | null } | null };
    close(): void;
  };
};
const primary = new Database(primaryDatabase, { readonly: true });
const query = primary.query("SELECT cn_name FROM tags WHERE name = ?");
const supplement = new Map<string, string>();
for (const line of (await readFile(supplementCsv, "utf8")).split(/\r?\n/)) {
  const comma = line.indexOf(",");
  if (comma > 0) supplement.set(line.slice(0, comma), line.slice(comma + 1).trim());
}
const dictionary: Record<string, string> = Object.create(null);
const sources = { manual: 0, primary: 0, supplement: 0 };
const missing: string[] = [];
try {
  for (const row of (await readFile(wdIndex, "utf8")).trimEnd().split(/\r?\n/).slice(1)) {
    const match = /^\d+,(?:"((?:""|[^"])*)"|([^,]+)),[049],\d+$/.exec(row);
    if (!match) throw new Error("WD 标签索引存在无效行");
    const name = match[1]?.replaceAll('""', '"') ?? match[2] ?? "";
    const manual = (overrides as Record<string, string>)[name];
    const chinese = query.get(name)?.cn_name?.trim();
    const fallback = supplement.get(name);
    if (manual) {
      dictionary[name] = manual;
      sources.manual++;
    } else if (chinese && /\p{Script=Han}/u.test(chinese)) {
      dictionary[name] = chinese;
      sources.primary++;
    } else if (fallback && /\p{Script=Han}/u.test(fallback)) {
      dictionary[name] = fallback;
      sources.supplement++;
    } else missing.push(name);
  }
} finally {
  primary.close();
}
if (missing.length) throw new Error(`缺少 ${missing.length} 条中文标签：${missing.join("、")}`);
await writeFile(
  new URL("./data/wd-tags-zh.json", import.meta.url),
  `${JSON.stringify(dictionary, null, 2)}\n`,
);
console.log({ count: Object.keys(dictionary).length, ...sources });

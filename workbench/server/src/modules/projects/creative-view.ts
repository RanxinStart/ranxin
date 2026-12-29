import { closeSync, fstatSync, lstatSync, openSync, readSync } from "node:fs";
import type {
  CreativeGroup,
  CreativeOverviewCopy,
  CreativeProjectView,
  CreativeRelation,
  CreativeRelationType,
  CreativeResource,
  CreativeViewState,
} from "../../../../shared/creative-project.ts";
import { safePath } from "../../lib/paths.ts";

const filename = "creative-view.json";
const maxBytes = 512 * 1024;

class ValidationError extends Error {}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ValidationError(message);
}

function record(value: unknown, fields: string[], label: string): Record<string, unknown> {
  check(value !== null && typeof value === "object" && !Array.isArray(value), `${label}必须是对象`);
  check(
    Object.keys(value).every((key) => fields.includes(key)),
    `${label}包含未支持的字段`,
  );
  return value as Record<string, unknown>;
}

function entries(value: unknown, limit: number, label: string): unknown[] {
  check(Array.isArray(value) && value.length <= limit, `${label}必须是未超出上限的数组`);
  return value;
}

function identifier(value: unknown, label: string): string {
  check(typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value), `${label}不合法`);
  return value;
}

function displayText(value: unknown, maxLength: number, label: string): string {
  check(
    typeof value === "string" && value.trim().length > 0 && value.length <= maxLength,
    `${label}必须是长度受限的非空文本`,
  );
  return value.trim();
}

function optionalText(value: unknown, maxLength: number, label: string): string | undefined {
  return value === undefined ? undefined : displayText(value, maxLength, label);
}

export function parseView(raw: unknown, artifactIds: ReadonlySet<string>): CreativeProjectView {
  const view = record(
    raw,
    [
      "schemaVersion",
      "summary",
      "overviewCopy",
      "groups",
      "resources",
      "highlights",
      "relationTypes",
      "relations",
    ],
    "展示配置",
  );
  check(view.schemaVersion === 1, "不支持该展示配置版本");
  const groupIds = new Map<string, CreativeGroup>();
  const groups = entries(view.groups, 512, "分组").map((entry): CreativeGroup => {
    const group = record(
      entry,
      ["id", "title", "description", "parentId", "referenceMode"],
      "分组",
    );
    const id = identifier(group.id, "分组 ID");
    check(!groupIds.has(id) && !artifactIds.has(id), "分组 ID 重复或与资源 ID 冲突");
    const title = displayText(group.title, 160, "分组标题");
    const description = optionalText(group.description, 1200, "分组说明");
    const parentId =
      group.parentId === undefined ? undefined : identifier(group.parentId, "父分组 ID");
    const referenceMode = group.referenceMode;
    check(referenceMode === undefined || referenceMode === "historical", "分组引用模式不合法");
    const result: CreativeGroup = { id, title, description, parentId, referenceMode };
    groupIds.set(id, result);
    return result;
  });

  const verified = new Set<string>();
  for (const group of groups) {
    const chain = new Set<string>();
    let next: CreativeGroup | undefined = group;
    while (next && !verified.has(next.id)) {
      check(!chain.has(next.id), "分组归属不得成环");
      chain.add(next.id);
      if (next.parentId !== undefined) {
        next = groupIds.get(next.parentId);
        check(next !== undefined, "父分组未登记");
      } else {
        next = undefined;
      }
    }
    for (const id of chain) verified.add(id);
  }

  const mapped = new Set<string>();
  const resources = entries(view.resources, 4096, "资源映射").map((entry): CreativeResource => {
    const resource = record(entry, ["artifactId", "groupId", "title", "description"], "资源映射");
    const { artifactId, groupId } = resource;
    check(typeof artifactId === "string" && artifactIds.has(artifactId), "资源不在当前清单");
    check(!mapped.has(artifactId), "资源只能登记一个所属分组");
    check(typeof groupId === "string" && groupIds.has(groupId), "资源所属分组未登记");
    mapped.add(artifactId);
    return {
      artifactId,
      groupId,
      title: optionalText(resource.title, 160, "资源展示标题"),
      description: optionalText(resource.description, 1200, "资源展示说明"),
    };
  });
  const seenHighlights = new Set<string>();
  const highlights =
    view.highlights === undefined
      ? undefined
      : entries(view.highlights, 128, "重点资源").map((id) => {
          check(typeof id === "string" && artifactIds.has(id), "重点资源不在当前清单");
          check(!seenHighlights.has(id), "重点资源重复");
          seenHighlights.add(id);
          return id;
        });

  const typeIds = new Set<string>();
  const relationTypes =
    view.relationTypes === undefined
      ? undefined
      : entries(view.relationTypes, 128, "关系类型").map((entry): CreativeRelationType => {
          const type = record(entry, ["id", "label"], "关系类型");
          const id = identifier(type.id, "关系类型 ID");
          check(!typeIds.has(id), "关系类型 ID 重复");
          typeIds.add(id);
          return { id, label: displayText(type.label, 120, "关系标签") };
        });
  const seenRelations = new Set<string>();
  const isEndpoint = (id: unknown): id is string =>
    typeof id === "string" && (groupIds.has(id) || artifactIds.has(id));
  // 引用不决定归属，因此允许互相引用。
  const relations =
    view.relations === undefined
      ? undefined
      : entries(view.relations, 4096, "资源关系").map((entry): CreativeRelation => {
          const relation = record(entry, ["from", "to", "typeId"], "资源关系");
          const { from, to, typeId } = relation;
          check(isEndpoint(from) && isEndpoint(to), "关系端点不在当前项目");
          check(typeof typeId === "string" && typeIds.has(typeId), "关系类型未登记");
          const key = JSON.stringify([from, to, typeId]);
          check(!seenRelations.has(key), "资源关系重复");
          seenRelations.add(key);
          return { from, to, typeId };
        });

  const summary = optionalText(view.summary, 1200, "概览");
  let overviewCopy: CreativeOverviewCopy | undefined;
  if (view.overviewCopy !== undefined) {
    const action = record(view.overviewCopy, ["label", "text", "briefHeading"], "概览复制");
    const label = displayText(action.label, 60, "复制按钮名称");
    check(
      (action.text !== undefined) !== (action.briefHeading !== undefined),
      "概览复制必须且只能指定一个文本来源",
    );
    overviewCopy =
      action.text !== undefined
        ? { label, text: displayText(action.text, 16000, "复制内容") }
        : { label, briefHeading: displayText(action.briefHeading, 160, "说明章节标题") };
  }
  return {
    schemaVersion: 1,
    groups,
    resources,
    summary,
    overviewCopy,
    highlights,
    relationTypes,
    relations,
  };
}

export function readCreativeView(
  projectDir: string,
  artifactIds: ReadonlySet<string>,
): CreativeViewState {
  try {
    const file = safePath(projectDir, filename);
    const stat = lstatSync(file);
    check(stat.isFile() && !stat.isSymbolicLink(), "展示配置必须是普通文件");
    check(stat.size <= maxBytes, "展示配置超出大小上限");
    const fd = openSync(file, "r");
    let bytes: Buffer;
    try {
      const current = fstatSync(fd);
      check(
        current.isFile() &&
          current.dev === stat.dev &&
          current.ino === stat.ino &&
          current.size === stat.size,
        "展示配置在读取期间已更改",
      );
      bytes = Buffer.alloc(current.size + 1);
      let count = 0;
      while (count < bytes.length) {
        const n = readSync(fd, bytes, count, bytes.length - count, null);
        if (n === 0) break;
        count += n;
      }
      check(count === current.size, "展示配置在读取期间已更改");
      bytes = bytes.subarray(0, count);
    } finally {
      closeSync(fd);
    }
    const raw: unknown = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/u, ""));
    return { status: "ready", data: parseView(raw, artifactIds) };
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT" &&
      "syscall" in error &&
      error.syscall === "lstat"
    )
      return { status: "absent" };
    return {
      status: "invalid",
      message: error instanceof ValidationError ? error.message : "展示配置无法读取或解析",
    };
  }
}

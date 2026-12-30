import { lstatSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { AppError } from "../../error.ts";
import type {
  RuleCatalogResponseDto,
  RuleCategoryDto,
  RuleDocumentDetailDto,
  RuleDocumentSummaryDto,
  RuleVisualDto,
} from "./model.ts";
import { ruleReadGraph } from "./readGraph.ts";

interface CatalogDocument {
  id: string;
  title: string;
  source: string;
  purpose: string;
  status: string;
  enabled: boolean;
  categoryId?: string;
  category?: string;
  associations?: { topics?: string[] };
}

interface RuleStateDocument {
  currentVersion: string;
}

interface RuleCatalogFile {
  categories: RuleCategoryDto[];
  documents: CatalogDocument[];
}

interface RuleStateFile {
  documents: Record<string, RuleStateDocument>;
}

interface RuleVisualFile {
  [id: string]: RuleVisualDto;
}

const ID_PATTERN = /^[a-z][a-z0-9-]*$/;

function isInside(root: string, target: string): boolean {
  const relativePath = relative(root, target);
  return relativePath === "" || (relativePath !== ".." && !relativePath.startsWith(`..${sep}`));
}

function readContainedFile(root: string, relativePath: string): string {
  if (isAbsolute(relativePath)) throw new AppError(404, "规则文件不存在");
  const segments = relativePath.split(/[\\/]+/);
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new AppError(404, "规则文件不存在");
  }
  const rootPath = resolve(root);
  let target = rootPath;
  for (const segment of segments) {
    target = join(target, segment);
    if (lstatSync(target).isSymbolicLink()) throw new AppError(404, "规则文件不存在");
  }
  if (!isInside(rootPath, target) || !lstatSync(target).isFile()) {
    throw new AppError(404, "规则文件不存在");
  }
  return readFileSync(target, "utf8");
}

function readJson<T>(root: string, relativePath: string): T {
  try {
    return JSON.parse(readContainedFile(root, relativePath)) as T;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(500, `无法读取规则数据：${relativePath}`);
  }
}

function files(rulesRoot: string) {
  return {
    catalog: readJson<RuleCatalogFile>(rulesRoot, "catalog.json"),
    state: readJson<RuleStateFile>(rulesRoot, "state.json"),
    visuals: readJson<RuleVisualFile>(rulesRoot, "visuals.json"),
  };
}

function documentSummary(doc: CatalogDocument, state: RuleStateDocument): RuleDocumentSummaryDto {
  return {
    id: doc.id,
    title: doc.title,
    source: doc.source,
    purpose: doc.purpose,
    status: doc.enabled ? doc.status : "停用",
    enabled: doc.enabled,
    categoryId: doc.categoryId ?? null,
    category: doc.category ?? "",
    version: state.currentVersion,
    topics: doc.associations?.topics ?? [],
    versions: [{ version: state.currentVersion, source: doc.source, current: true }],
  };
}

export function getRuleCatalog(repositoryRoot: string, rulesRoot: string): RuleCatalogResponseDto {
  const { catalog, state } = files(rulesRoot);
  return {
    categories: catalog.categories,
    readGraph: ruleReadGraph(catalog.documents, (source) =>
      readContainedFile(repositoryRoot, source),
    ),
    documents: catalog.documents.map((doc) => {
      if (!ID_PATTERN.test(doc.id)) throw new AppError(500, "规则目录包含无效文档 ID");
      const docState = state.documents[doc.id];
      if (!docState) throw new AppError(500, `规则文档缺少版本状态：${doc.id}`);
      return documentSummary(doc, docState);
    }),
  };
}

export function getRuleDocument(
  repositoryRoot: string,
  rulesRoot: string,
  id: string,
  version?: string,
): RuleDocumentDetailDto {
  if (!ID_PATTERN.test(id)) throw new AppError(404, "规则文档不存在");
  const { catalog, state, visuals } = files(rulesRoot);
  const doc = catalog.documents.find((entry) => entry.id === id);
  const docState = state.documents[id];
  if (!doc || !docState) throw new AppError(404, "规则文档不存在");
  if (version !== undefined && version !== docState.currentVersion) {
    throw new AppError(404, "规则版本不存在");
  }
  const visual = visuals[id];
  if (!visual) throw new AppError(500, `规则可视化缺失：${id}`);
  return {
    document: documentSummary(doc, docState),
    sourceText: readContainedFile(repositoryRoot, doc.source),
    visual,
  };
}

import { expect, test } from "bun:test";
import { loadConfig } from "../src/config.ts";
import { ruleReadGraph } from "../src/modules/rules/readGraph.ts";
import { getRuleCatalog } from "../src/modules/rules/service.ts";

test("rule graph retains reading conditions and headings from registered local references", () => {
  const documents = [
    { id: "root", source: "AGENTS.md" },
    { id: "scope", source: "docs/scope.md" },
  ];
  const root = [
    "## Reading order",
    "| Condition | Rule |",
    "| For a backend migration | [Scope](docs/scope.md#schema) |",
    "[Scope again](docs/scope.md#other)",
    "```md",
    "[Sample](docs/scope.md#sample)",
    "```",
    "Read `[example](docs/scope.md#code)` later.",
    "[External](https://example.org/docs/scope.md)",
    "[Unregistered](docs/other.md)",
  ].join("\n");
  expect(
    ruleReadGraph(documents, (source) => (source === "AGENTS.md" ? root : "[Root](../AGENTS.md)")),
  ).toEqual([
    {
      from: "root",
      to: "scope",
      anchor: "schema",
      label: "Scope",
      context: "For a backend migration",
    },
    { from: "root", to: "scope", anchor: "other", label: "Scope again", context: "Reading order" },
    { from: "scope", to: "root", anchor: "", label: "Root", context: "" },
  ]);
});

test("the repository graph connects the root instructions to the real architecture reading entry", () => {
  const { repositoryRoot, rulesRoot } = loadConfig();
  const catalog = getRuleCatalog(repositoryRoot, rulesRoot);
  const root = catalog.documents.find((document) => document.source === "AGENTS.md");
  const edge = catalog.readGraph.find(
    (link) => link.from === root?.id && link.to === "architecture",
  );
  expect(edge?.context).toContain("跨系统设计");
  const registered = new Set(catalog.documents.map((document) => document.id));
  expect(
    catalog.readGraph.every((link) => registered.has(link.from) && registered.has(link.to)),
  ).toBe(true);
});

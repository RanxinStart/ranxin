import { refDebounced } from "@vueuse/core";
import { computed, type Ref, ref } from "vue";
import type { RuleCatalog, RuleCategory, RuleDocumentSummary } from "@/types/rules";

interface CategoryOption {
  id: string;
  title: string;
  description: string;
  depth: number;
  pathIds: string[];
}

export function useRuleFilter(catalog: Ref<RuleCatalog | null>) {
  const search = ref("");
  const debouncedSearch = refDebounced(search, 160);
  const activeCategory = ref("");
  const docs = computed(() => catalog.value?.documents ?? []);
  const categoryOptions = computed(() => {
    const result: CategoryOption[] = [];
    function visit(nodes: RuleCategory[], parents: string[] = []): void {
      for (const node of nodes) {
        const pathIds = [...parents, node.id];
        result.push({
          id: node.id,
          title: node.title,
          description: node.description,
          depth: parents.length,
          pathIds,
        });
        if (node.children) visit(node.children, pathIds);
      }
    }
    visit(catalog.value?.categories ?? []);
    return result;
  });
  const categoryPathById = computed(() => {
    const paths = new Map<string, CategoryOption>();
    for (const option of categoryOptions.value) paths.set(option.id, option);
    return paths;
  });

  const rootCategories = computed(() => catalog.value?.categories ?? []);
  const filteredDocs = computed(() => {
    const query = debouncedSearch.value.trim().toLocaleLowerCase();
    return docs.value.filter((doc) => {
      const category = doc.categoryId ? categoryPathById.value.get(doc.categoryId) : undefined;
      const matchesCategory =
        !activeCategory.value || category?.pathIds.includes(activeCategory.value) === true;
      const matchesSearch =
        !query ||
        [
          doc.title,
          doc.source,
          doc.purpose,
          doc.status,
          doc.category,
          ...(category?.pathIds.map((id) => categoryPathById.value.get(id)?.title) ?? []),
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(query);
      return matchesCategory && matchesSearch;
    });
  });

  const activeRoot = computed(() => categoryPathById.value.get(activeCategory.value)?.pathIds[0]);
  const subcategories = computed(() =>
    categoryOptions.value.filter(
      (category) => category.depth > 0 && category.pathIds[0] === activeRoot.value,
    ),
  );
  const groups = computed(() => {
    const byRoot = new Map<string, RuleDocumentSummary[]>();
    for (const doc of filteredDocs.value) {
      const root = categoryPathById.value.get(doc.categoryId ?? "")?.pathIds[0] ?? "";
      const group = byRoot.get(root) ?? [];
      group.push(doc);
      byRoot.set(root, group);
    }
    const fallback = {
      id: "",
      title: "其他",
      description: "未分类的文档",
    };
    return [...rootCategories.value, fallback].flatMap((root) => {
      const entries = byRoot.get(root.id);
      return entries?.length ? [{ ...root, documents: entries }] : [];
    });
  });

  function chooseCategory(id: string): void {
    activeCategory.value = activeCategory.value === id ? "" : id;
  }

  function categoryLabel(doc: RuleDocumentSummary): string {
    if (doc.categoryId) return categoryPathById.value.get(doc.categoryId)?.title ?? doc.category;
    return doc.category;
  }

  return {
    search,
    activeCategory,
    docs,
    filteredDocs,
    rootCategories,
    activeRoot,
    subcategories,
    groups,
    chooseCategory,
    categoryLabel,
  };
}

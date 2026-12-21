import {
  type BuiltinPromptId,
  builtinPrompts,
  emptyPrompts,
  type PersonalPrompt,
  type PromptStore,
  promptVariables,
  validPromptBody,
} from "@shared/prompt-templates";
import { computed, onMounted, ref, watch } from "vue";
import { isPromptDesktop, loadPrompts, promptState, savePrompts } from "@/lib/promptTemplates";

export type PromptFilter = "all" | "builtin" | "personal";
export function usePromptManager() {
  const enabled = isPromptDesktop();
  const collection = computed(() => promptState.value?.store ?? emptyPrompts());
  const search = ref("");
  const filter = ref<PromptFilter>("all");
  const activeTab = ref<"edit" | "preview">("edit");
  const showList = ref(false);
  const selected = ref<string>("start-project");
  const title = ref("");
  const category = ref("");
  const body = ref("");
  const initial = ref("");
  const deleting = ref(false);
  const feedback = ref("");
  const selectedBuiltin = computed(() => builtinPrompts.find((item) => item.id === selected.value));
  const personal = computed(() =>
    collection.value.personal.find((item) => item.id === selected.value),
  );
  const isNew = computed(() => selected.value.startsWith("personal-") && !personal.value);
  const dirty = computed(
    () => JSON.stringify([title.value, category.value, body.value]) !== initial.value,
  );
  const rows = computed(() =>
    [
      ...builtinPrompts.map((item) => ({
        id: item.id as string,
        title: item.title,
        group: item.group,
        built: true,
        modified: !!collection.value.overrides[item.id],
        body: collection.value.overrides[item.id] ?? item.body,
      })),
      ...collection.value.personal.map((item) => ({
        id: item.id,
        title: item.title,
        group: item.category || "个人",
        built: false,
        modified: false,
        body: item.body,
      })),
    ].filter(
      (item) =>
        (filter.value === "all" || (filter.value === "builtin") === item.built) &&
        `${item.title} ${item.group} ${item.body}`
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()),
    ),
  );
  const variables = computed(() => selectedBuiltin.value?.variables ?? promptVariables(body.value));
  const groupedRows = computed(() => {
    const groups = new Map<string, { key: string; label: string; items: typeof rows.value }>();
    for (const item of rows.value) {
      const key = (item.built ? "builtin:" : "personal:") + item.group;
      const label = item.built ? item.group : `个人 · ${item.group}`;
      const group = groups.get(key) ?? { key, label, items: [] };
      group.items.push(item);
      groups.set(key, group);
    }
    return [...groups.values()];
  });
  const valid = computed(
    () =>
      validPromptBody(body.value, selectedBuiltin.value?.variables) &&
      (!!selectedBuiltin.value ||
        (!!title.value.trim() && title.value.length <= 100 && category.value.length <= 40)),
  );
  function setDraft(id: string) {
    selected.value = id;
    const def = builtinPrompts.find((item) => item.id === id);
    const item = collection.value.personal.find((entry) => entry.id === id);
    title.value = def?.title ?? item?.title ?? "";
    category.value = def?.group ?? item?.category ?? "";
    body.value = def ? (collection.value.overrides[def.id] ?? def.body) : (item?.body ?? "");
    initial.value = JSON.stringify([title.value, category.value, body.value]);
    deleting.value = false;
    feedback.value = "";
  }
  function choose(id: string) {
    if (dirty.value && selected.value !== id) return;
    if (selected.value !== id) {
      setDraft(id);
      activeTab.value = "edit";
    }
    showList.value = false;
  }
  function add() {
    if (!dirty.value && enabled && promptState.value) {
      setDraft(`personal-${crypto.randomUUID()}`);
      category.value = "个人";
      filter.value = "personal";
      search.value = "";
      activeTab.value = "edit";
      showList.value = false;
    }
  }
  function discard() {
    if (isNew.value) {
      filter.value = "all";
      setDraft("start-project");
    } else setDraft(selected.value);
  }
  async function resetDefault() {
    if (selectedBuiltin.value) {
      body.value = selectedBuiltin.value.body;
      if (dirty.value) await save();
    }
  }
  function copyStore(): PromptStore {
    return {
      overrides: { ...collection.value.overrides },
      personal: collection.value.personal.map((item) => ({ ...item })),
    };
  }
  async function save() {
    if (!valid.value || !dirty.value || !promptState.value) return;
    const next = copyStore();
    if (selectedBuiltin.value) {
      const id = selectedBuiltin.value.id as BuiltinPromptId;
      if (body.value === selectedBuiltin.value.body) delete next.overrides[id];
      else next.overrides[id] = body.value;
    } else {
      const value: PersonalPrompt = {
        id: selected.value,
        title: title.value.trim(),
        category: category.value.trim(),
        body: body.value,
      };
      const index = next.personal.findIndex((item) => item.id === value.id);
      if (index < 0) next.personal.push(value);
      else next.personal[index] = value;
    }
    if (await savePrompts(next)) {
      setDraft(selected.value);
      feedback.value = selectedBuiltin.value ? "已保存，复制入口立即生效。" : "个人模板已保存。";
    }
  }
  async function remove() {
    if (!personal.value || !deleting.value || dirty.value) return;
    const next = copyStore();
    next.personal = next.personal.filter((item) => item.id !== selected.value);
    if (await savePrompts(next)) {
      setDraft("start-project");
      filter.value = "all";
      search.value = "";
      activeTab.value = "edit";
      showList.value = true;
    }
  }
  async function reload() {
    if (dirty.value) return;
    await loadPrompts();
    setDraft(selected.value);
  }
  watch(promptState, () => {
    if (!dirty.value) setDraft(selected.value);
  });
  onMounted(async () => {
    if (!promptState.value && enabled) await loadPrompts();
    setDraft(selected.value);
  });

  return {
    enabled,
    collection,
    search,
    filter,
    activeTab,
    showList,
    selected,
    title,
    category,
    body,
    deleting,
    feedback,
    selectedBuiltin,
    personal,
    isNew,
    dirty,
    rows,
    variables,
    groupedRows,
    valid,
    choose,
    add,
    discard,
    resetDefault,
    save,
    remove,
    reload,
  };
}

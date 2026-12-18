<script setup lang="ts">
import { Check, ChevronsUpDown, FolderKanban, Search, X } from "@lucide/vue";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DialogTrigger,
} from "reka-ui";
import { computed, ref, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";

type ProjectOption = {
  value: string;
  label: string;
  group: string;
  description?: string;
  keywords?: string;
};
const props = defineProps<{ modelValue: string; desktopValue: string; options: ProjectOption[] }>();
const emit = defineEmits<{
  "update:modelValue": [value: string];
  chooseDesktop: [value: string];
}>();
const open = ref(false);
const desktopMode = ref(false);
const selection = computed(() => (desktopMode.value ? props.desktopValue : props.modelValue));
defineExpose({
  showForDesktop: () => {
    desktopMode.value = true;
    open.value = true;
  },
});
const query = ref("");
const category = ref("");
const searchBox = ref<HTMLInputElement>();
const results = ref<HTMLElement>();
const selected = computed(() => props.options.find((item) => item.value === selection.value));
const projects = computed(() => props.options.filter((item) => item.value));
const categories = computed(() => {
  const counts = new Map<string, number>();
  for (const item of projects.value) counts.set(item.group, (counts.get(item.group) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }));
});
const groups = computed(() => {
  const tokens = query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const found = new Map<string, ProjectOption[]>();
  for (const project of projects.value) {
    if (category.value && project.group !== category.value) continue;
    const haystack = [project.label, project.value, project.group, project.keywords]
      .join(" ")
      .toLocaleLowerCase();
    if (!tokens.every((token) => haystack.includes(token))) continue;
    const list = found.get(project.group);
    if (list) list.push(project);
    else found.set(project.group, [project]);
  }
  return [...found].map(([name, projects]) => ({ name, projects }));
});
const count = computed(() =>
  groups.value.reduce((total, group) => total + group.projects.length, 0),
);
watch(open, (visible) => {
  if (!visible) {
    desktopMode.value = false;
    query.value = "";
    category.value = "";
  }
});
watch([category, query], () => results.value?.scrollTo({ top: 0 }));
function choose(value: string) {
  if (desktopMode.value) emit("chooseDesktop", value);
  else emit("update:modelValue", value);
  open.value = false;
}
function enter() {
  if (query.value.trim() && count.value === 1) {
    const match = groups.value[0]?.projects[0];
    if (match) choose(match.value);
  } else results.value?.querySelector("button")?.focus();
}
function reset() {
  query.value = "";
  category.value = "";
  searchBox.value?.focus();
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogTrigger as-child>
      <button
        type="button"
        aria-label="当前项目"
        :title="selected?.description"
        class="inline-flex h-6 min-w-0 max-w-40 items-center gap-1.5 rounded-md px-1.5 font-medium hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent md:max-w-64"
      >
        <FolderKanban :size="14" class="shrink-0 text-accent" aria-hidden="true" />
        <span class="truncate">{{ selected?.label ?? "全部项目" }}</span>
        <ChevronsUpDown :size="12" class="shrink-0 text-ink-soft" aria-hidden="true" />
      </button>
    </DialogTrigger>
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-100 bg-black/40 backdrop-blur-[2px]" />
      <DialogContent
        class="fixed top-[min(8vh,4rem)] left-1/2 z-101 flex h-[min(76dvh,45rem)] min-h-0 w-[calc(100%-1.5rem)] max-w-[72rem] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl outline-none"
        @open-auto-focus="
          (event) => {
            event.preventDefault();
            searchBox?.focus();
          }
        "
      >
        <header
          class="flex shrink-0 items-start justify-between gap-4 border-b border-line px-4 py-3 sm:px-6 sm:py-4"
        >
          <div class="min-w-0">
            <DialogTitle class="text-lg font-semibold">选择项目</DialogTitle>
            <DialogDescription class="mt-1 truncate text-xs text-ink-soft"
              >当前范围：{{ selected?.label ?? "全部项目" }}</DialogDescription
            >
          </div>
          <DialogClose as-child>
            <AppButton size="sm" variant="ghost" icon-label="关闭项目选择"
              ><X :size="17" aria-hidden="true" /></AppButton
            >
          </DialogClose>
        </header>
        <div class="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2.5 sm:px-6">
          <label
            class="field flex min-w-0 flex-1 items-center gap-2 px-3 py-2 focus-within:ring-1 focus-within:ring-accent"
          >
            <Search :size="16" class="shrink-0 text-ink-soft" aria-hidden="true" />
            <input
              ref="searchBox"
              v-model="query"
              type="search"
              aria-label="搜索项目"
              placeholder="搜索项目名、目录、分类或域名"
              class="w-full min-w-0 bg-transparent text-sm outline-none"
              @keydown.enter.prevent="enter"
              @keydown.down.prevent="enter"
            >
          </label>
          <AppButton size="sm" variant="secondary" @click="choose('')">
            <Check v-if="!selection" :size="14" aria-hidden="true" />
            使用全部项目
          </AppButton>
        </div>
        <div class="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav
            aria-label="项目分类"
            class="flex shrink-0 gap-1 overflow-auto border-b border-line bg-paper/55 p-2 sm:w-40 sm:flex-col sm:border-r sm:border-b-0 lg:w-48"
          >
            <button
              type="button"
              :aria-pressed="!category"
              class="flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs text-ink-soft hover:bg-paper-deep focus-visible:outline-2 focus-visible:outline-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-accent"
              @click="category = ''"
            >
              所有分类 <span class="tabular-nums">{{ projects.length }}</span>
            </button>
            <button
              v-for="item in categories"
              :key="item.name"
              type="button"
              :aria-pressed="category === item.name"
              class="flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs text-ink-soft hover:bg-paper-deep focus-visible:outline-2 focus-visible:outline-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-accent"
              @click="category = item.name"
            >
              {{ item.name }} <span class="tabular-nums">{{ item.count }}</span>
            </button>
          </nav>
          <section
            ref="results"
            class="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:px-5"
            aria-label="项目列表"
          >
            <p
              v-if="!count"
              class="grid h-full min-h-20 content-center justify-items-center gap-2 text-sm text-ink-soft"
            >
              {{ projects.length ? "没有匹配的项目" : "暂无可选项目" }}
              <AppButton v-if="query || category" size="sm" variant="ghost" @click="reset"
                >清除筛选</AppButton
              >
            </p>
            <section v-for="group in groups" :key="group.name" class="mb-4">
              <h3 class="mb-1.5 text-xs font-semibold text-ink-soft">
                {{ group.name }}
                <span class="ml-1 font-normal tabular-nums">{{ group.projects.length }}</span>
              </h3>
              <ul
                class="grid gap-1.5 min-[640px]:grid-cols-2 min-[1020px]:grid-cols-3 min-[1480px]:grid-cols-4"
              >
                <li v-for="project in group.projects" :key="project.value" class="min-w-0">
                  <button
                    type="button"
                    :aria-pressed="project.value === selection"
                    :title="project.description"
                    class="grid min-h-12 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-line bg-paper/45 p-2 text-left hover:border-accent/40 hover:bg-accent-soft/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-pressed:border-accent/60 aria-pressed:bg-accent-soft"
                    @click="choose(project.value)"
                  >
                    <span
                      class="grid size-7 place-items-center rounded-md bg-accent-soft text-accent"
                    >
                      <FolderKanban :size="15" aria-hidden="true" />
                    </span>
                    <span class="min-w-0">
                      <strong class="block truncate text-sm font-medium">{{
                        project.label
                      }}</strong>
                      <span class="block truncate font-mono text-[11px] text-ink-soft">{{
                        project.description || project.value
                      }}</span>
                    </span>
                    <Check
                      v-if="project.value === selection"
                      :size="15"
                      class="text-accent"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              </ul>
            </section>
          </section>
        </div>
        <footer
          class="shrink-0 border-t border-line px-4 py-2 text-xs text-ink-soft sm:px-6"
          aria-live="polite"
        >
          显示 {{ count }} / {{ projects.length }} 个项目
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

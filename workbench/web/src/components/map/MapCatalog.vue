<script setup lang="ts">
import { ChevronDown, ChevronRight, FileCode2, Folder, Search } from "@lucide/vue";
import type { InsightNode, Insights, Location } from "@shared/insights";
import { computed, ref, watch } from "vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { kindNames } from "@/lib/mapModel";

const props = defineProps<{
  data: Insights;
  project: string;
  mode: string;
  changed: Set<string>;
}>();
const emit = defineEmits<{
  source: [where: Location];
  locate: [node: InsightNode];
  chain: [node: InsightNode];
}>();
const query = ref("");
const fileFilter = ref("all");
const keyFile =
  /(^|\/)(AGENTS(?:\.override)?\.md|README\.md|Cargo\.toml|package\.json|docker-compose\.ya?ml|Dockerfile|nginx\.conf|auth-policy\.toml|tauri\.conf\.json|main\.(rs|tsx?|jsx?)|App\.vue|router\.ts)$/i;
const opened = ref(new Set<string>());
const text = computed(() => query.value.trim().toLowerCase());
const projects = computed(() =>
  props.data.projects.filter((p) => !props.project || p.dir === props.project),
);
const files = computed(() =>
  projects.value
    .flatMap((p) => p.files)
    .filter(
      (path) =>
        fileFilter.value === "all" ||
        (fileFilter.value === "key" ? keyFile.test(path) : props.changed.has(path)),
    )
    .filter((path) => path.toLowerCase().includes(text.value))
    .sort(),
);
const dependencies = computed(() =>
  projects.value
    .flatMap((p) => p.dependencies)
    .filter((d) => `${d.name} ${d.path}`.toLowerCase().includes(text.value))
    .sort((a, b) => a.name.localeCompare(b.name)),
);
const symbols = computed(() =>
  props.data.nodes
    .filter(
      (n) =>
        (!props.project || props.project === n.project) &&
        n.kind === props.mode &&
        [n.label, n.detail, n.path, ...(n.fields ?? [])]
          .join(" ")
          .toLowerCase()
          .includes(text.value),
    )
    .sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line),
);
const autoExpand = computed(() => Boolean(text.value) || fileFilter.value !== "all");
const tree = computed(() => {
  const rows: { path: string; label: string; depth: number; folder: boolean }[] = [];
  const shown = new Set<string>();
  for (const file of files.value) {
    const parts = file.split("/");
    let path = "";
    for (const [depth, label] of parts.entries()) {
      path = path ? `${path}/${label}` : label;
      const folder = depth < parts.length - 1;
      if (!shown.has(path)) {
        rows.push({ path, label, depth, folder });
        shown.add(path);
      }
      if (folder && !opened.value.has(path) && !autoExpand.value) break;
    }
  }
  return rows;
});
function visit(path: string, folder: boolean) {
  if (!folder) {
    emit("source", { path, line: 1 });
    return;
  }
  if (opened.value.has(path)) opened.value.delete(path);
  else opened.value.add(path);
}
watch(
  () => [props.project, props.mode],
  () => {
    query.value = "";
    fileFilter.value = "all";
    opened.value = new Set(
      props.project.split("/").map((_, i) =>
        props.project
          .split("/")
          .slice(0, i + 1)
          .join("/"),
      ),
    );
  },
  { immediate: true },
);
const count = computed(() =>
  props.mode === "files"
    ? files.value.length
    : props.mode === "deps"
      ? dependencies.value.length
      : symbols.value.length,
);
</script>
<template>
  <section class="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
    <div class="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5">
      <Search :size="16" class="text-ink-soft" />
      <input
        v-model="query"
        type="search"
        aria-label="搜索项目条目"
        placeholder="搜索名称、文件路径或字段"
        class="min-w-0 flex-1 rounded-md bg-paper px-2 py-1 text-[13px]"
      >
      <SearchSelect
        v-if="mode === 'files'"
        v-model="fileFilter"
        size="compact"
        aria-label="文件范围"
        :options="
          [
            { value: 'all', label: '全部文件' },
            { value: 'key', label: '关键文件' },
            { value: 'changed', label: '有变更的文件' },
          ] as const
        "
      />
      <span class="text-xs text-ink-soft">{{ count }} 项</span>
    </div>
    <div class="min-h-0 flex-1 overflow-auto overscroll-contain p-2">
      <p v-if="!count" class="p-8 text-center text-ink-soft">扫描范围内暂无匹配结果</p>
      <template v-else-if="mode === 'files'">
        <button
          v-for="row in tree"
          :key="row.path"
          type="button"
          class="flex w-full items-center gap-2 rounded-lg py-1.5 pr-3 text-left hover:bg-paper"
          :style="{ paddingLeft: `${row.depth * 18 + 8}px` }"
          :disabled="row.folder && autoExpand"
          :aria-expanded="row.folder ? opened.has(row.path) || autoExpand : undefined"
          @click="visit(row.path, row.folder)"
        >
          <component
            v-if="row.folder"
            :is="opened.has(row.path) || autoExpand ? ChevronDown : ChevronRight"
            :size="13"
          />
          <component
            :is="row.folder ? Folder : FileCode2"
            :size="15"
            :class="row.folder ? 'text-accent' : 'ml-5 text-ink-soft'"
          />
          <span class="truncate font-mono text-[13px]" :title="row.path">{{ row.label }}</span
          ><span v-if="changed.has(row.path)" class="ml-auto text-xs text-ochre">变更</span>
        </button>
      </template>
      <template v-else-if="mode === 'deps'">
        <button
          v-for="(dep, i) in dependencies"
          :key="dep.name + dep.path + i"
          type="button"
          class="grid w-full grid-cols-[2fr_1fr_3fr] gap-3 border-b border-line px-3 py-2 text-left font-mono text-xs hover:bg-paper"
          @click="emit('source', { path: dep.path, line: 1 })"
        >
          <strong class="break-all">{{ dep.name }}</strong
          ><span class="break-all text-accent">{{ dep.version }}</span
          ><span class="break-all text-ink-soft">{{ dep.path }}</span>
        </button>
      </template>
      <template v-else>
        <div
          v-for="n in symbols"
          :key="n.id"
          class="flex flex-wrap items-start gap-2 border-b border-line px-2 py-2 hover:bg-paper"
        >
          <span class="shrink-0 rounded bg-accent-soft px-2 py-1 text-xs text-accent">{{
            kindNames[n.kind]
          }}</span>
          <div class="min-w-28 flex-1 break-all">
            <strong class="font-mono text-[13px]">{{ n.label }}</strong>
            <p class="text-xs text-ink-soft">{{ n.detail }}</p>
            <p v-if="n.fields?.length" class="mt-2 font-mono text-xs leading-6">
              {{ n.fields.join(" · ") }}
            </p>
            <button
              v-if="n.path"
              type="button"
              class="mt-1 text-left font-mono text-xs text-accent hover:underline"
              @click="emit('source', n)"
            >
              {{ n.path }}:{{ n.line }}
            </button>
          </div>
          <button
            v-if="n.kind === 'api'"
            type="button"
            class="btn-quiet shrink-0"
            @click="emit('chain', n)"
          >
            调用链
          </button>
          <button type="button" class="btn-quiet shrink-0" @click="emit('locate', n)">
            图中定位
          </button>
        </div>
      </template>
    </div>
  </section>
</template>

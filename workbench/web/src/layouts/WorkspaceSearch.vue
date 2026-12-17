<script setup lang="ts">
import { ArrowUpRight, Search } from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { client, fetchActivity } from "@/api";
import AppIcon from "@/components/desktop/AppIcon.vue";
import { type DesktopApp, findApp } from "@/components/desktop/desktopApps";
import { manualTasks } from "@/composables/useCoordination";
import { apps } from "@/composables/useWorkspace";
import type { MapNode } from "@/types/map";

const props = defineProps<{ projects: MapNode[]; link: (path: string) => string }>();
const router = useRouter();
const emit = defineEmits<{ open: [path: string] }>();
const menu = ref<HTMLDialogElement>(),
  field = ref<HTMLInputElement>(),
  text = ref(""),
  index = ref(0);
type Result = { name: string; description: string; url: string; app?: DesktopApp };
const extra = ref<Result[]>([]),
  warning = ref("");
const matches = computed<Result[]>(() =>
  [
    ...apps.map((a) => ({
      name: a.label,
      description: a.path === "/studio" ? "文件夹" : "应用",
      url: props.link(a.path),
      app: findApp(a.path),
    })),
    ...props.projects.map((n) => ({
      name: n.name,
      description: n.dir,
      url: "/map?project=" + encodeURIComponent(n.dir),
    })),
    ...extra.value,
  ].filter((r) =>
    (r.name + " " + r.description).toLowerCase().includes(text.value.trim().toLowerCase()),
  ),
);
watch(text, () => {
  index.value = 0;
});
function move(offset: number) {
  const count = matches.value.length;
  if (!count) return;
  index.value = (index.value + offset + count) % count;
  menu.value?.querySelectorAll("button")[index.value]?.scrollIntoView({ block: "nearest" });
}
let request = 0;
async function show() {
  if (!menu.value || menu.value.open) return;
  menu.value.showModal();
  text.value = "";
  index.value = 0;
  warning.value = "";
  extra.value = [];
  const id = ++request;
  await nextTick();
  field.value?.focus();
  const [services, tasks, manual] = await Promise.allSettled([
    client.get<{ services: { name: string; project: string; dir: string; port: number }[] }>(
      "/services",
    ),
    fetchActivity(),
    manualTasks(),
  ]);
  if (id !== request) return;
  if (services.status === "fulfilled")
    extra.value.push(
      ...services.value.data.services.map((s) => ({
        name: s.name,
        description: "服务 · :" + s.port,
        url: router.resolve({
          path: "/services",
          query: { service: s.dir, project: s.project || undefined },
        }).fullPath,
      })),
    );
  if (tasks.status === "fulfilled")
    extra.value.push(
      ...tasks.value.tasks.map((t) => ({
        name: t.displayName || t.id,
        description: ["任务", t.summary, t.displayName ? t.id : "", t.owner]
          .filter(Boolean)
          .join(" · "),
        url: "/baselines?task=" + encodeURIComponent(t.id),
      })),
    );
  if (manual.status === "fulfilled")
    extra.value.push(
      ...manual.value.map((t) => ({
        name: t.goal,
        description: "本地任务 · " + t.owner,
        url: router.resolve({ path: "/baselines", query: { project: t.project, manual: t.id } })
          .fullPath,
      })),
    );
  if (manual.status === "rejected" || tasks.status === "rejected" || services.status === "rejected")
    warning.value = "部分本地数据未能加载";
}
function go(item?: Result) {
  if (!item) return;
  menu.value?.close();
  emit("open", item.url);
}
defineExpose({ show });
</script>
<template>
  <dialog
    ref="menu"
    aria-label="全局搜索"
    class="mx-auto mt-[12dvh] w-[min(92vw,600px)] rounded-2xl border border-line bg-surface text-ink shadow-2xl backdrop:bg-slate-950/30 backdrop:backdrop-blur-xs"
  >
    <div class="flex items-center gap-3 border-b border-line p-4">
      <Search :size="18" class="text-accent" />
      <input
        ref="field"
        v-model="text"
        placeholder="搜索应用、项目、服务端口或任务"
        aria-label="搜索内容"
        class="min-w-0 flex-1 bg-transparent outline-none"
        @keydown.enter="!$event.isComposing && go(matches[index])"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
      >
      <kbd class="text-xs text-ink-soft">Esc</kbd>
    </div>
    <div class="max-h-[55dvh] overflow-auto p-2">
      <button
        type="button"
        v-for="(item, i) in matches"
        :key="item.url + item.description"
        class="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-paper"
        :class="{ 'bg-accent-soft text-accent': i === index }"
        @click="go(item)"
      >
        <AppIcon v-if="item.app" :app="item.app" class="[--rx-app-icon-size:28px]" />
        <span class="truncate font-medium">{{ item.name }}</span
        ><span class="ml-auto max-w-[50%] truncate text-xs text-ink-soft">{{
          item.description
        }}</span><ArrowUpRight :size="14" />
      </button>
      <p v-if="!matches.length" class="p-5 text-center text-ink-soft">没有匹配的结果</p>
    </div>
    <footer class="border-t border-line px-5 py-3 text-xs text-ink-soft">
      {{ warning || "↑ ↓ 选择　↵ 打开　Esc 关闭" }}
    </footer>
  </dialog>
</template>

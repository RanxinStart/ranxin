<script setup lang="ts">
import {
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Folder,
  FolderOpen,
  Layers,
  Terminal,
} from "@lucide/vue";
import { computed, ref } from "vue";
import type { FolderDto, SkillTab } from "@/types/skill";

const props = defineProps<{
  folders: FolderDto[];
  folderId: string;
  counts: Record<string, number>;
  activeTab: SkillTab;
  draftCount: number;
  copiedInstall: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{ selectFolder: [id: string]; copyInstall: [] }>();

const mobileOpen = ref(false);
const maxCount = computed(() => Math.max(1, ...Object.values(props.counts)));
const totalLoaded = computed(() =>
  Object.values(props.counts).reduce((sum, count) => sum + count, 0),
);
</script>

<template>
  <aside class="min-w-0 lg:sticky lg:top-[5.5rem] lg:self-start" aria-label="技能空间导航">
    <div class="surface-panel overflow-hidden">
      <div
        class="flex items-center justify-between border-b border-line bg-surface-2/60 px-4 py-3.5"
      >
        <div class="flex items-center gap-2 text-xs font-semibold tracking-wider text-ink">
          <span class="grid size-6 place-items-center rounded-lg bg-accent-soft text-accent">
            <Layers :size="13" />
          </span>
          <span>项目空间</span>
          <span class="rounded-md bg-soft px-1.5 py-0.5 font-mono text-[10px] text-muted">
            {{ folders.length }}
          </span>
        </div>
        <button
          type="button"
          class="rounded-md px-2 py-1 text-xs font-medium text-accent lg:hidden"
          :aria-expanded="mobileOpen"
          aria-controls="workspace-folder-list"
          @click="mobileOpen = !mobileOpen"
        >
          {{ mobileOpen ? "收起" : "展开全部" }}
        </button>
      </div>

      <nav
        id="workspace-folder-list"
        class="flex gap-1.5 overflow-x-auto p-2.5 lg:grid lg:max-h-[52vh] lg:overflow-y-auto"
        :class="mobileOpen ? 'flex-wrap lg:flex-nowrap' : 'flex-nowrap'"
        aria-label="选择技能文件夹"
      >
        <button
          v-for="folder in folders"
          :key="folder.id"
          type="button"
          class="group relative flex shrink-0 items-center gap-2.5 overflow-hidden rounded-xl border px-3 py-2.5 text-left text-sm transition-all duration-150 lg:w-full"
          :class="
            folderId === folder.id
              ? 'border-accent/30 bg-gradient-to-r from-accent-soft to-surface font-medium text-accent shadow-sm'
              : 'border-transparent text-ink hover:border-line hover:bg-surface-2'
          "
          :aria-pressed="folderId === folder.id"
          :disabled="busy"
          @click="emit('selectFolder', folder.id)"
        >
          <FolderOpen v-if="folderId === folder.id" :size="16" class="shrink-0 text-accent" />
          <Folder v-else :size="16" class="shrink-0 text-muted group-hover:text-ink" />
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="max-w-32 truncate lg:max-w-none" :title="folder.name">
                {{ folder.name }}
              </span>
              <ChevronRight
                v-if="folderId === folder.id"
                :size="12"
                class="hidden shrink-0 text-accent lg:block"
              />
            </div>
            <div class="mt-1.5 hidden h-1 w-full overflow-hidden rounded-full bg-soft lg:block">
              <div
                class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500 transition-all duration-300"
                :class="folderId === folder.id ? 'opacity-100' : 'opacity-45'"
                :style="{ width: `${Math.max(((counts[folder.id] ?? 0) / maxCount) * 100, 4)}%` }"
              />
            </div>
          </div>
          <span
            class="rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums"
            :class="
              folderId === folder.id ? 'bg-surface text-accent shadow-xs' : 'bg-soft text-muted'
            "
          >
            {{ counts[folder.id] ?? "—" }}
          </span>
        </button>
        <p v-if="!folders.length" class="px-3 py-3 text-xs text-muted">尚未发现项目文件夹</p>
      </nav>

      <div
        v-if="activeTab === 'drafts'"
        class="border-t border-line bg-surface-2 px-4 py-2.5 text-xs text-muted"
      >
        当前空间草稿修订：<span class="font-mono font-semibold text-ink">{{ draftCount }}</span>
      </div>

      <div class="hidden border-t border-line p-3.5 lg:block">
        <div class="hero-deck relative overflow-hidden rounded-2xl p-3.5 text-white">
          <div class="relative">
            <div class="flex items-center justify-between">
              <span class="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Terminal :size="14" class="text-cyan-300" />
                接入你的 Agent
              </span>
              <a
                href="/api/agent/openapi.json"
                target="_blank"
                rel="noopener noreferrer"
                class="text-indigo-200/70 hover:text-cyan-200"
                title="查看公开能力 OpenAPI 描述"
                aria-label="查看公开能力 OpenAPI 描述"
              >
                <ExternalLink :size="12" />
              </a>
            </div>
            <p class="mt-2 text-[11px] leading-5 text-indigo-100/70">
              安装主技能后，Agent 可按需搜索、拉取和缓存库内技能。
            </p>
            <div
              class="mt-2.5 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 font-mono text-[10px] text-cyan-200"
            >
              <span class="text-emerald-300">$</span> GET /skill/install
            </div>
            <button
              type="button"
              class="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all duration-150"
              :class="
                copiedInstall
                  ? 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-400/30'
                  : 'btn-primary'
              "
              @click="emit('copyInstall')"
            >
              <Check v-if="copiedInstall" :size="13" />
              <Copy v-else :size="13" />
              {{ copiedInstall ? "安装指令已复制" : "复制主技能安装指令" }}
            </button>
          </div>
        </div>
        <p class="mt-2.5 text-center font-mono text-[10px] text-muted">
          已索引 {{ totalLoaded }} 个空间内发布项
        </p>
      </div>
    </div>
  </aside>
</template>

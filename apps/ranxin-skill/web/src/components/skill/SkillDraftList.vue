<script setup lang="ts">
import { Archive, Download, FileEdit, Rocket, Trash2 } from "@lucide/vue";
import { draftDownloadUrl } from "@/api";
import SkillTagList from "@/components/skill/SkillTagList.vue";
import { formatDate, shortSha } from "@/lib/skillAnalytics";
import type { RevisionDto, TagDto } from "@/types/skill";

defineProps<{ drafts: RevisionDto[]; tagOptions: TagDto[]; busy: boolean; publisher: boolean }>();
const emit = defineEmits<{
  publish: [draft: RevisionDto];
  delete: [draft: RevisionDto];
  archive: [name: string];
}>();
</script>

<template>
  <section class="surface-panel overflow-hidden" aria-label="技能草稿列表">
    <header class="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
      <div>
        <h2 class="flex items-center gap-2 text-base font-semibold">
          <FileEdit :size="17" class="text-accent" />
          草稿修订
        </h2>
        <p class="mt-1 text-xs text-muted">每个名称的最新未发布修订，发布前请核对包摘要与标签</p>
      </div>
      <span
        class="rounded-lg bg-soft px-2.5 py-1 font-mono text-xs font-medium text-muted tabular-nums"
      >
        {{ drafts.length }}
      </span>
    </header>

    <div v-if="!drafts.length" class="px-6 py-14 text-center">
      <span class="mx-auto grid size-11 place-items-center rounded-xl bg-soft text-muted">
        <FileEdit :size="20" />
      </span>
      <p class="mt-3 text-sm font-medium text-ink">当前空间暂无草稿</p>
      <p class="mt-1 text-xs text-muted">
        使用左侧「上传新草稿」提交 ZIP 或技能目录，生成可审阅的草稿包。
      </p>
    </div>

    <ul v-else class="divide-y divide-line">
      <li v-for="draft in drafts" :key="draft.id" class="p-5 transition-colors hover:bg-soft/30">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="font-mono text-[15px] font-semibold break-all text-ink">
                {{ draft.name }}
              </h3>
              <span
                class="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-xs font-medium text-accent"
              >
                v{{ draft.version }}
              </span>
            </div>
            <p class="mt-1.5 text-xs leading-5 text-muted line-clamp-2">{{ draft.description }}</p>
            <div class="mt-2.5">
              <SkillTagList :tags="draft.tags" :options="tagOptions" />
            </div>
            <p class="mt-2 font-mono text-[11px] text-muted" :title="draft.sha256">
              创建 {{ formatDate(draft.created_at) }} · SHA-256 {{ shortSha(draft.sha256) }}
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2 text-xs">
            <a
              :href="draftDownloadUrl(draft.id)"
              class="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-medium text-ink hover:border-accent/35 hover:text-accent"
            >
              <Download :size="13" />
              下载包
            </a>
            <button
              v-if="publisher"
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 font-semibold text-accent-ink hover:opacity-90"
              :disabled="busy"
              @click="emit('publish', draft)"
            >
              <Rocket :size="13" />
              发布
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-medium text-bad hover:bg-bad-soft"
              :disabled="busy"
              @click="emit('delete', draft)"
            >
              <Trash2 :size="13" />
              删除
            </button>
            <button
              v-if="publisher"
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-muted hover:bg-soft"
              title="归档整个技能及其所有版本"
              :disabled="busy"
              @click="emit('archive', draft.name)"
            >
              <Archive :size="13" />
              归档
            </button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

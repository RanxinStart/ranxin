<script setup lang="ts">
import { ArrowUpRight, Check, Copy, Download } from "@lucide/vue";
import { releaseDownloadUrl } from "@/api";
import SkillTagList from "@/components/skill/SkillTagList.vue";
import { formatDate } from "@/lib/skillAnalytics";
import { skillIcon } from "@/lib/skillIcon";
import { skillAccentColor } from "@/lib/skillVisual";
import type { ReleaseDto, TagDto } from "@/types/skill";

defineProps<{
  releases: ReleaseDto[];
  tagOptions: TagDto[];
  selected: string;
  busy: boolean;
  copiedKey: string;
}>();
const emit = defineEmits<{ select: [name: string]; copy: [release: ReleaseDto] }>();

function tileStyle(tags: string[]) {
  const color = skillAccentColor(tags);
  return {
    color,
    background: `linear-gradient(135deg, color-mix(in srgb, ${color} 18%, transparent), color-mix(in srgb, ${color} 7%, transparent))`,
    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 22%, transparent)`,
  };
}
</script>

<template>
  <section class="skill-card-grid" aria-label="技能卡片列表">
    <article
      v-for="release in releases"
      :key="release.name"
      class="surface-panel group relative flex flex-col overflow-hidden pt-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/35 hover:shadow-[0_22px_44px_-24px_rgb(79_70_229/35%)]"
      :class="selected === release.name ? 'border-accent ring-2 ring-accent/20' : ''"
    >
      <span
        class="absolute inset-x-0 top-0 h-[3px] origin-left scale-x-0 transition-transform duration-200 group-hover:scale-x-100"
        :style="{
          background: `linear-gradient(90deg, ${skillAccentColor(release.tags)}, ${skillAccentColor(release.tags)}55)`,
        }"
        aria-hidden="true"
      />

      <div class="px-4">
        <div class="flex items-start justify-between gap-2.5">
          <div class="flex min-w-0 items-start gap-2.5">
            <span
              class="grid size-10 shrink-0 place-items-center rounded-xl transition-transform duration-200 group-hover:scale-105"
              :style="tileStyle(release.tags)"
              aria-hidden="true"
            >
              <component :is="skillIcon(release.tags)" :size="20" :stroke-width="1.9" />
            </span>
            <div class="min-w-0 pt-0.5">
              <button
                type="button"
                class="block max-w-full text-left font-mono text-sm leading-5 font-semibold break-all text-ink transition-colors hover:text-accent"
                :title="release.name"
                aria-controls="skill-versions"
                @click="emit('select', release.name)"
              >
                {{ release.name }}
              </button>
              <div class="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span
                  class="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] leading-3 font-semibold text-accent"
                >
                  v{{ release.version }}
                </span>
                <span class="text-[11px] text-muted">{{ formatDate(release.published_at) }}</span>
              </div>
            </div>
          </div>
          <span
            class="inline-flex shrink-0 items-center gap-1 rounded-full border border-good/20 bg-good-soft px-1.5 py-0.5 text-[10px] font-semibold text-good"
            title="当前为该技能的默认发布版本"
          >
            <span
              class="size-1.5 rounded-full bg-good shadow-[0_0_6px_currentColor]"
              aria-hidden="true"
            />
            默认
          </span>
        </div>

        <p
          class="mt-2.5 line-clamp-2 min-h-9 text-xs leading-[18px] text-muted"
          :title="release.description"
        >
          {{ release.description }}
        </p>

        <div class="mt-2 min-h-5">
          <SkillTagList :tags="release.tags" :options="tagOptions" :limit="4" />
        </div>
      </div>

      <div
        class="mt-auto flex items-center gap-1.5 border-t border-line bg-surface-2/55 px-4 py-2.5"
      >
        <button
          type="button"
          class="inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold whitespace-nowrap transition-all duration-150"
          :class="
            copiedKey === `${release.name}@${release.version}`
              ? 'bg-good-soft text-good ring-1 ring-good/25'
              : 'btn-primary'
          "
          :aria-label="`Copy 使用此技能：${release.name}`"
          :title="`复制 ${release.name} ${release.version} 的完整 Agent 使用指令`"
          @click="emit('copy', release)"
        >
          <Check
            v-if="copiedKey === `${release.name}@${release.version}`"
            :size="13"
            :stroke-width="2.4"
          />
          <Copy v-else :size="13" />
          {{
            copiedKey === `${release.name}@${release.version}`
              ? "已复制使用指令"
              : "Copy 使用此技能"
          }}
        </button>

        <button
          type="button"
          class="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-line bg-surface px-2 py-2 text-xs font-medium text-ink transition-colors duration-150 hover:border-accent/35 hover:text-accent"
          :disabled="busy"
          @click="emit('select', release.name)"
        >
          详情
          <ArrowUpRight :size="12" />
        </button>

        <a
          :href="releaseDownloadUrl(release)"
          class="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted transition-colors duration-150 hover:border-accent/35 hover:text-accent"
          :aria-label="`下载 ${release.name} ${release.version} .skill 包`"
          title="下载 .skill 包"
          download
        >
          <Download :size="14" />
        </a>
      </div>
    </article>
  </section>
</template>

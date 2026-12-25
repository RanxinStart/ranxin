<script setup lang="ts">
import { Check, Copy, Download, ExternalLink } from "@lucide/vue";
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
</script>

<template>
  <section class="surface-panel overflow-x-auto" aria-label="技能同维度列表">
    <div class="min-w-[880px]">
      <div
        class="grid grid-cols-[minmax(13rem,1.2fr)_minmax(16rem,1.7fr)_7.5rem_15rem] items-center gap-4 border-b border-line bg-surface-2 px-5 py-3 font-mono text-[11px] tracking-wider text-muted uppercase"
      >
        <span>技能名称</span>
        <span>简介与用途标签</span>
        <span>版本 / 发布</span>
        <span class="text-right">操作</span>
      </div>
      <ul class="divide-y divide-line">
        <li
          v-for="release in releases"
          :key="release.name"
          class="relative grid grid-cols-[minmax(13rem,1.2fr)_minmax(16rem,1.7fr)_7.5rem_15rem] items-center gap-4 px-5 py-3.5 transition-colors duration-150 hover:bg-accent-soft/35"
          :class="selected === release.name ? 'bg-accent-soft/60' : ''"
        >
          <div class="flex min-w-0 items-center gap-3">
            <span
              class="grid size-10 shrink-0 place-items-center rounded-xl"
              :style="{
                color: skillAccentColor(release.tags),
                background: `color-mix(in srgb, ${skillAccentColor(release.tags)} 12%, transparent)`,
              }"
            >
              <component :is="skillIcon(release.tags)" :size="19" />
            </span>
            <button
              type="button"
              class="min-w-0 text-left font-mono text-[13px] font-semibold wrap-anywhere text-ink hover:text-accent"
              :disabled="busy"
              @click="emit('select', release.name)"
            >
              {{ release.name }}
            </button>
          </div>

          <div class="min-w-0">
            <p class="line-clamp-1 text-xs text-muted" :title="release.description">
              {{ release.description }}
            </p>
            <div class="mt-1.5">
              <SkillTagList :tags="release.tags" :options="tagOptions" :limit="3" />
            </div>
          </div>

          <div class="text-xs">
            <p class="font-mono font-semibold text-accent">v{{ release.version }}</p>
            <p class="mt-0.5 font-mono text-[11px] text-muted">
              {{ formatDate(release.published_at) }}
            </p>
          </div>

          <div class="flex items-center justify-end gap-1.5">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-all duration-150"
              :class="
                copiedKey === `${release.name}@${release.version}`
                  ? 'bg-good-soft text-good'
                  : 'btn-primary'
              "
              :aria-label="`Copy 使用此技能：${release.name}`"
              @click="emit('copy', release)"
            >
              <Check v-if="copiedKey === `${release.name}@${release.version}`" :size="13" />
              <Copy v-else :size="13" />
              {{
                copiedKey === `${release.name}@${release.version}` ? "已复制" : "Copy 使用此技能"
              }}
            </button>
            <button
              type="button"
              class="grid size-8 place-items-center rounded-lg border border-line bg-surface text-muted hover:border-accent/35 hover:text-accent"
              title="查看技能详情"
              :aria-label="`查看 ${release.name} 详情`"
              :disabled="busy"
              @click="emit('select', release.name)"
            >
              <ExternalLink :size="13" />
            </button>
            <a
              :href="releaseDownloadUrl(release)"
              class="grid size-8 place-items-center rounded-lg border border-line bg-surface text-muted hover:border-accent/35 hover:text-accent"
              :aria-label="`下载 ${release.name}`"
              title="下载 .skill 包"
              download
            >
              <Download :size="13" />
            </a>
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
import { Boxes, Check, Copy, Layers, Radio, SlidersHorizontal, Tag, Upload } from "@lucide/vue";
import { computed } from "vue";
import SkillTagChart from "@/components/skill/SkillTagChart.vue";
import { summarizeTags } from "@/lib/skillAnalytics";
import type { FolderDto, ReleaseDto, TagDto } from "@/types/skill";

const props = defineProps<{
  folder: FolderDto | undefined;
  catalog: ReleaseDto[];
  filteredCount: number;
  foldersCount: number;
  tagOptions: TagDto[];
  selectedTags: string[];
  editor: boolean;
  copiedInstall: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{
  toggleTag: [id: string];
  copyInstall: [];
  goUpload: [];
  select: [name: string];
}>();

const summary = computed(() => summarizeTags(props.catalog, props.tagOptions));
const filterRatio = computed(() =>
  props.catalog.length ? Math.round((props.filteredCount / props.catalog.length) * 100) : 0,
);
const tagCoverage = computed(() =>
  props.catalog.length ? Math.round((summary.value.taggedSkills / props.catalog.length) * 100) : 0,
);
const recentReleases = computed(() =>
  [...props.catalog]
    .sort(
      (a, b) =>
        Date.parse(b.published_at) - Date.parse(a.published_at) || a.name.localeCompare(b.name),
    )
    .slice(0, 3),
);
</script>

<template>
  <section class="overview-grid" aria-label="技能库概览">
    <div
      class="overview-hero hero-deck relative flex flex-col justify-between overflow-hidden rounded-[20px] p-4 text-white sm:p-5"
    >
      <div class="hero-grid-overlay pointer-events-none absolute inset-0" aria-hidden="true" />
      <div class="relative">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              class="inline-flex items-center gap-1.5 rounded-full hero-glass px-2 py-0.5 font-mono text-[10px] font-medium text-cyan-200"
            >
              <span
                class="pulse-dot relative size-1.5 rounded-full bg-cyan-400"
                aria-hidden="true"
              />
              LIVE REGISTRY
            </span>
            <span class="font-mono text-indigo-200/70">空间 · {{ folder?.name ?? "未选择" }}</span>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors duration-150"
              :class="
                copiedInstall
                  ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-200'
                  : 'hero-glass text-indigo-50 hover:bg-white/15'
              "
              title="复制 ranxin-skill 主技能安装指令，粘贴给 Agent 即可安装或更新"
              @click="emit('copyInstall')"
            >
              <Check v-if="copiedInstall" :size="13" />
              <Copy v-else :size="13" />
              {{ copiedInstall ? "已复制主技能指令" : "安装主技能到 Agent" }}
            </button>
            <button
              v-if="editor"
              type="button"
              class="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold"
              :disabled="busy"
              @click="emit('goUpload')"
            >
              <Upload :size="13" />
              上传新技能
            </button>
          </div>
        </div>

        <div class="mt-3">
          <h1
            class="text-xl leading-7 font-bold tracking-tight text-white sm:text-2xl sm:leading-8"
          >
            技能资产总览
            <span
              class="ml-2 align-middle font-mono text-[10px] font-normal tracking-widest text-cyan-300/70 uppercase"
            >
              Skill Atlas
            </span>
          </h1>
          <p
            class="mt-1 line-clamp-1 text-xs leading-5 text-indigo-100/70"
            :title="folder?.description || undefined"
          >
            {{
              folder?.description ||
              "浏览已发布技能、追踪版本与标签共现关系，一键将可执行的使用指令交给 Agent。"
            }}
          </p>
        </div>

        <dl class="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
          <div class="hero-glass rounded-xl p-2.5">
            <div class="flex items-center justify-between text-[11px] text-indigo-100/70">
              <dt>已发布技能</dt>
              <Boxes :size="13" class="text-cyan-300" />
            </div>
            <dd class="mt-1 font-mono text-2xl leading-7 font-semibold tabular-nums text-white">
              {{ catalog.length }}
            </dd>
            <p class="text-[10px] text-indigo-100/55">当前空间默认版本</p>
          </div>

          <div class="hero-glass rounded-xl p-2.5">
            <div class="flex items-center justify-between text-[11px] text-indigo-100/70">
              <dt>标签覆盖率</dt>
              <Tag :size="13" class="text-cyan-300" />
            </div>
            <dd class="mt-1 font-mono text-2xl leading-7 font-semibold tabular-nums text-white">
              {{ tagCoverage }}<span class="ml-0.5 text-sm font-normal text-indigo-200/70">%</span>
            </dd>
            <div class="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
              <div
                class="h-full rounded-full bg-gradient-to-r from-indigo-400 to-cyan-300 transition-all duration-300"
                :style="{ width: `${tagCoverage}%` }"
              />
            </div>
          </div>

          <div class="hero-glass rounded-xl p-2.5">
            <div class="flex items-center justify-between text-[11px] text-indigo-100/70">
              <dt>标签图谱</dt>
              <Layers :size="13" class="text-cyan-300" />
            </div>
            <dd class="mt-1 font-mono text-2xl leading-7 font-semibold tabular-nums text-white">
              {{ summary.uniqueTags
              }}<span class="ml-1 text-xs font-normal text-indigo-200/70"
                >/ {{ tagOptions.length }}</span
              >
            </dd>
            <p class="text-[10px] text-indigo-100/55">在用 / 预设标签 · {{ foldersCount }} 空间</p>
          </div>

          <div class="hero-glass rounded-xl p-2.5">
            <div class="flex items-center justify-between text-[11px] text-indigo-100/70">
              <dt>筛选命中</dt>
              <SlidersHorizontal
                :size="13"
                :class="filteredCount < catalog.length ? 'text-cyan-300' : 'text-indigo-200/60'"
              />
            </div>
            <dd class="mt-1 font-mono text-2xl leading-7 font-semibold tabular-nums text-white">
              {{ filteredCount
              }}<span class="ml-1 text-xs font-normal text-indigo-200/70"
                >/ {{ catalog.length }}</span
              >
            </dd>
            <p class="text-[10px] text-indigo-100/55">
              {{
                filteredCount === catalog.length
                  ? "全部默认版本已显示"
                  : `当前命中占比 ${filterRatio}%`
              }}
            </p>
          </div>
        </dl>
      </div>

      <div class="relative mt-3.5 flex items-center gap-4 border-t border-white/10 pt-2.5">
        <span
          class="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] tracking-wider text-cyan-300/85 uppercase"
        >
          <Radio :size="11" />
          最近发布
        </span>
        <div class="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto [scrollbar-width:none]">
          <template v-if="recentReleases.length">
            <button
              v-for="item in recentReleases"
              :key="item.name"
              type="button"
              class="group inline-flex shrink-0 items-center gap-1.5 rounded-md py-0.5 text-[11px] text-indigo-100/80 transition-colors hover:text-white"
              :title="`查看 ${item.name} v${item.version} 详情`"
              @click="emit('select', item.name)"
            >
              <span class="size-1 shrink-0 rounded-full bg-cyan-300" aria-hidden="true" />
              <span class="max-w-40 truncate font-mono">{{ item.name }}</span>
              <span
                class="shrink-0 rounded bg-white/10 px-1 py-0.5 font-mono text-[10px] text-cyan-200 group-hover:bg-white/20"
              >
                v{{ item.version }}
              </span>
            </button>
          </template>
          <span v-else class="text-xs text-indigo-100/60">该空间暂无已发布技能</span>
        </div>
      </div>
    </div>

    <div class="overview-chart surface-panel flex flex-col justify-between p-4">
      <div class="mb-2 flex items-center justify-between gap-2">
        <h2 class="flex items-center gap-2 text-sm font-semibold text-ink">
          <span
            class="size-2 rounded-full bg-gradient-to-r from-accent to-accent-2"
            aria-hidden="true"
          />
          标签共现星图
        </h2>
        <span
          class="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-medium text-accent"
          title="星体大小为技能数，连线粗细为共同标注技能数，点击筛选"
        >
          点击星体筛选
        </span>
      </div>

      <SkillTagChart
        :releases="catalog"
        :options="tagOptions"
        :selected-tags="selectedTags"
        @toggle-tag="emit('toggleTag', $event)"
      />

      <p
        class="mt-2.5 flex items-center justify-between border-t border-line pt-2 text-[11px] text-muted"
      >
        <span>一技可多标，共现独立统计</span>
        <span class="rounded-md bg-good-soft px-1.5 py-0.5 text-[10px] font-medium text-good">
          {{ summary.untagged ? `${summary.untagged} 个待标标签` : "标签标注完整" }}
        </span>
      </p>
    </div>
  </section>
</template>

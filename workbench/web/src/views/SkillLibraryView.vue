<script setup lang="ts">
import { BookOpen, CloudDownload, Copy, RefreshCw, Search, Tags, X } from "@lucide/vue";
import { type LocalSkill, skillDescriptionSummary } from "@shared/local-skills";
import { computed, onMounted, ref } from "vue";
import { client } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import SkillSyncStatus from "@/components/desktop/SkillSyncStatus.vue";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import { useSkillSync } from "@/composables/useSkillSync";
import { localizeSkill, matchesSkill, skillTagLabel } from "@/lib/skillLocalizations";

const skills = ref<LocalSkill[]>([]);
const loading = ref(false);
const error = ref("");
const search = ref("");
const activeTag = ref("");
const showTags = ref(false);
const selected = ref("");
const showSync = ref(true);
let reloadRequested = false;
const {
  state: syncState,
  starting: syncing,
  error: syncError,
  start: syncStart,
} = useSkillSync(load);
function startSync() {
  showSync.value = true;
  void syncStart();
}
const availableTags = computed(() =>
  [...new Set(skills.value.flatMap((skill) => skill.onlineTags ?? []))].sort((a, b) =>
    skillTagLabel(a).localeCompare(skillTagLabel(b), "zh-CN"),
  ),
);
const tagChoices = computed(() => ["", ...availableTags.value]);
const hasFilter = computed(() => Boolean(search.value.trim() || activeTag.value));
const filtered = computed(() =>
  skills.value
    .map(localizeSkill)
    .filter((skill) => matchesSkill(skill, search.value, activeTag.value))
    .map((skill) => ({ ...skill, summary: skillDescriptionSummary(skill.displayDescription) })),
);

async function load() {
  if (loading.value) {
    // 同步完成可能恰好遇到较早的手动读取；当前读取之后再拉一次最新清单。
    reloadRequested = true;
    return;
  }
  loading.value = true;
  try {
    do {
      reloadRequested = false;
      error.value = "";
      try {
        const next = (await client.get<LocalSkill[]>("/local-skills")).data;
        if (reloadRequested) continue;
        skills.value = next;
        if (activeTag.value && !availableTags.value.includes(activeTag.value)) activeTag.value = "";
        if (!availableTags.value.length) showTags.value = false;
        if (!skills.value.some((skill) => skill.directory === selected.value)) selected.value = "";
      } catch {
        if (!reloadRequested) error.value = "无法读取本地技能目录，请重试。";
      }
    } while (reloadRequested);
  } finally {
    loading.value = false;
  }
}

function chooseTag(tag: string) {
  activeTag.value = tag;
  selected.value = "";
  showTags.value = false;
}

function clearFilters() {
  search.value = "";
  chooseTag("");
}

function skillDetailId(index: number) {
  return `workbench-skill-detail-${index}`;
}

function choose(directory: string) {
  selected.value = selected.value === directory ? "" : directory;
}

const promptControls = new Map<string, InstanceType<typeof CopyInstruction>>();
function setPromptControl(directory: string, control: unknown) {
  if (control && typeof (control as InstanceType<typeof CopyInstruction>).copy === "function") {
    promptControls.set(directory, control as InstanceType<typeof CopyInstruction>);
  } else promptControls.delete(directory);
}
function skillMenu(directory: string) {
  return [
    {
      id: "details",
      label: selected.value === directory ? "收起技能详情" : "展开技能详情",
      icon: BookOpen,
      select: () => choose(directory),
    },
    {
      id: "copy-prompt",
      label: "复制提示词",
      icon: Copy,
      select: () => {
        void promptControls.get(directory)?.copy();
      },
    },
  ];
}
function instruction(skill: LocalSkill) {
  return `请读取本地技能目录「${skill.directory}」中的 SKILL.md，并按说明使用。仅本次读取，不安装或加载到程序。\n任务需求：`;
}

onMounted(load);
</script>

<template>
  <AppWorkspace label="技能库" :scroll="false">
    <div class="flex h-full min-h-0 min-w-0 flex-col">
      <div
        v-if="error"
        role="alert"
        class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-3 py-2 text-xs text-ochre"
      >
        {{ error }}<AppButton size="sm" :disabled="loading" @click="load">重试</AppButton>
      </div>
      <section
        aria-label="本地技能列表"
        data-skill-list
        class="flex min-h-0 min-w-0 flex-1 flex-col"
      >
        <div class="shrink-0 border-b border-line bg-paper/50 px-3 py-3 @min-[760px]/app:px-5">
          <div class="flex min-w-0 items-center justify-between gap-2">
            <h2 class="min-w-0 flex-1 text-sm font-semibold">本地技能</h2>
            <AppButton
              size="sm"
              variant="secondary"
              :busy="syncing"
              :disabled="syncState?.status === 'running'"
              @click="startSync"
              ><CloudDownload :size="14" />同步线上 Skill</AppButton
            >
          </div>
          <div class="mt-2 flex min-w-0 items-center gap-1.5">
            <label
              class="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 focus-within:border-accent"
            >
              <Search :size="15" class="shrink-0 text-ink-soft" aria-hidden="true" />
              <input
                v-model="search"
                aria-label="搜索本地技能"
                placeholder="搜索名称、用途或标签…"
                class="min-w-0 flex-1 bg-transparent text-xs outline-none"
              >
              <button
                v-if="search"
                type="button"
                aria-label="清除搜索"
                class="text-ink-soft hover:text-ink"
                @click="search = ''"
              >
                <X :size="14" />
              </button>
            </label>
            <AppButton
              size="sm"
              variant="ghost"
              :busy="loading"
              icon-label="刷新本地技能"
              @click="load"
              ><RefreshCw :size="15" /></AppButton
            >
          </div>
          <div v-if="availableTags.length" class="mt-2 space-y-1.5">
            <button
              type="button"
              class="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-ink-soft hover:bg-surface hover:text-ink"
              :aria-expanded="showTags"
              @click="showTags = !showTags"
            >
              <Tags :size="13" aria-hidden="true" />
              标签：{{ activeTag ? skillTagLabel(activeTag) : "全部" }}
            </button>
            <fieldset
              v-if="showTags"
              aria-label="筛选线上标签"
              class="flex max-h-24 flex-wrap gap-1 overflow-y-auto"
            >
              <button
                v-for="tag in tagChoices"
                :key="tag"
                type="button"
                class="max-w-full truncate rounded-full border px-2 py-1 text-xs hover:text-ink"
                :class="
                  tag === activeTag ? 'border-accent text-accent' : 'border-line text-ink-soft'
                "
                :aria-pressed="tag === activeTag"
                @click="chooseTag(tag)"
              >
                {{ tag ? skillTagLabel(tag) : "全部" }}
              </button>
            </fieldset>
          </div>
        </div>
        <SkillSyncStatus v-model="showSync" :state="syncState" :error="syncError" />
        <div
          class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 @min-[760px]/app:px-5"
        >
          <p
            v-if="loading && !skills.length"
            role="status"
            class="px-2 py-8 text-center text-sm text-ink-soft"
          >
            正在读取本地技能…
          </p>
          <div
            v-else-if="!filtered.length && !error"
            role="status"
            class="flex flex-col items-center gap-2 px-2 py-10 text-center"
          >
            <BookOpen :size="24" class="text-ink-soft" />
            <p class="text-xs font-medium">
              {{ hasFilter ? "没有匹配的技能" : "暂无本地技能" }}
            </p>
            <button
              v-if="hasFilter"
              type="button"
              class="rounded-md px-2 py-1 text-xs text-accent"
              @click="clearFilters"
            >
              清除筛选
            </button>
          </div>
          <ul v-else class="divide-y divide-line">
            <li
              v-for="(skill, index) in filtered"
              :key="skill.directory"
              data-local-skill
              class="min-w-0"
              :class="{ 'bg-paper/55': selected === skill.directory }"
            >
              <div class="flex min-w-0 items-center gap-2">
                <AppContextMenu label="技能操作" :items="skillMenu(skill.directory)">
                  <button
                    type="button"
                    data-skill-expand
                    class="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-paper"
                    :aria-expanded="selected === skill.directory"
                    :aria-controls="selected === skill.directory ? skillDetailId(index) : undefined"
                    @click="choose(skill.directory)"
                  >
                    <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
                      <span class="min-w-0 break-words text-sm font-semibold leading-5 text-ink">
                        {{ skill.displayName }}
                      </span>
                      <span v-if="skill.onlineVersion" class="rounded px-1 py-0.5 font-mono">
                        v{{ skill.onlineVersion }}
                      </span>
                      <span
                        v-for="tag in skill.onlineTags"
                        :key="tag"
                        class="max-w-full truncate rounded-full bg-paper px-1.5 py-0.5 leading-4"
                      >
                        {{ skillTagLabel(tag) }}
                      </span>
                    </span>
                    <span
                      v-if="selected !== skill.directory"
                      data-skill-summary
                      class="mt-0.5 line-clamp-2 break-words text-xs leading-4 text-ink-soft"
                      >{{
                        skill.summary.text || "未提供技能描述"
                      }}</span
                    >
                  </button>
                </AppContextMenu>
                <div class="shrink-0 pr-2">
                  <CopyInstruction
                    :ref="(control) => setPromptControl(skill.directory, control)"
                    label="复制提示词"
                    :instruction="instruction(skill)"
                    :include-desktop-endpoint="false"
                    button-class="btn-quiet min-h-8 px-2.5 text-xs"
                  />
                </div>
              </div>
              <div
                v-if="selected === skill.directory"
                :id="skillDetailId(index)"
                data-skill-detail
                class="max-w-3xl space-y-1.5 px-2.5 pb-3"
              >
                <p
                  v-if="skill.folder !== skill.displayName"
                  class="break-all font-mono text-xs text-ink-soft"
                >
                  {{ skill.folder }}
                </p>
                <p data-skill-description class="whitespace-pre-wrap break-words text-sm leading-6">
                  {{ skill.displayDescription || "未提供技能描述" }}
                </p>
                <details
                  v-if="skill.displayDescription !== skill.description"
                  class="text-xs leading-5 text-ink-soft"
                >
                  <summary class="w-fit cursor-pointer hover:text-ink">原始说明</summary>
                  <p class="mt-1.5 whitespace-pre-wrap break-words">{{ skill.description }}</p>
                </details>
              </div>
            </li>
          </ul>
        </div>
      </section>
    </div>
    <template #status>
      <span>{{ filtered.length }} / {{ skills.length }} 项技能</span>
      <span v-if="loading">刷新中…</span>
      <span v-else class="ml-auto">仅复制指令，不安装或执行技能</span>
    </template>
  </AppWorkspace>
</template>

<script setup lang="ts">
import { Check, Copy, Terminal } from "@lucide/vue";
import { computed, ref } from "vue";
import SkillTagList from "@/components/skill/SkillTagList.vue";
import SkillTagPicker from "@/components/skill/SkillTagPicker.vue";
import { copyText } from "@/lib/clipboard";
import { formatDate, shortSha } from "@/lib/skillAnalytics";
import { buildPrepareCommand } from "@/lib/skillPrompt";
import type { ReleaseDto, TagDto } from "@/types/skill";

const props = defineProps<{
  release: ReleaseDto;
  tagOptions: TagDto[];
  canEditTags: boolean;
  busy: boolean;
  saveTags: (name: string, tags: string[]) => Promise<boolean>;
}>();
const emit = defineEmits<{ copy: [release: ReleaseDto] }>();

const editingTags = ref(false);
const tagDraft = ref<string[]>([]);
const savingTags = ref(false);
const copiedSha = ref(false);
const command = computed(() => buildPrepareCommand(props.release.name, props.release.version));

async function copySha() {
  if (!(await copyText(props.release.sha256))) return;
  copiedSha.value = true;
  setTimeout(() => {
    copiedSha.value = false;
  }, 1800);
}

async function saveTagChanges() {
  if (!tagDraft.value.length || savingTags.value) return;
  savingTags.value = true;
  try {
    if (await props.saveTags(props.release.name, tagDraft.value)) editingTags.value = false;
  } finally {
    savingTags.value = false;
  }
}
</script>

<template>
  <section class="space-y-5" aria-label="版本信息与调用方式">
    <p class="rounded-xl border border-line bg-surface px-4 py-3 text-sm leading-6 text-muted">
      {{ release.description }}
    </p>

    <div class="grid gap-3 sm:grid-cols-3">
      <div class="rounded-xl border border-line bg-surface px-4 py-3">
        <p class="text-xs text-muted">所选版本状态</p>
        <p class="mt-1.5 flex items-center gap-2 text-sm font-medium">
          <span class="font-mono">v{{ release.version }}</span>
          <span
            class="rounded-full px-2 py-0.5 text-[10px]"
            :class="release.active ? 'bg-good-soft text-good' : 'bg-soft text-muted'"
          >
            {{ release.active ? "默认版本" : "历史版本" }}
          </span>
        </p>
      </div>
      <div class="rounded-xl border border-line bg-surface px-4 py-3">
        <p class="text-xs text-muted">发布时间</p>
        <p class="mt-1.5 font-mono text-sm font-medium">{{ formatDate(release.published_at) }}</p>
      </div>
      <div
        class="flex items-end justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3"
      >
        <div class="min-w-0">
          <p class="text-xs text-muted">SHA-256 指纹</p>
          <p class="mt-1.5 truncate font-mono text-sm font-medium" :title="release.sha256">
            {{ shortSha(release.sha256) }}
          </p>
        </div>
        <button
          type="button"
          class="grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-soft hover:text-accent"
          title="复制完整 SHA-256"
          aria-label="复制完整 SHA-256"
          @click="copySha"
        >
          <Check v-if="copiedSha" :size="14" class="text-good" />
          <Copy v-else :size="14" />
        </button>
      </div>
    </div>

    <div
      class="overflow-hidden rounded-xl border border-[#263647] bg-[#141d27] text-slate-200 shadow-sm"
    >
      <div
        class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5"
      >
        <span class="flex items-center gap-2 text-xs font-medium text-slate-300">
          <Terminal :size="14" class="text-[#8ed1e8]" />
          Agent 本地准备命令（主技能安装后执行）
        </span>
        <button
          type="button"
          class="rounded-md border border-white/15 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
          @click="emit('copy', release)"
        >
          复制完整使用步骤
        </button>
      </div>
      <div
        class="overflow-x-auto px-4 py-3 font-mono text-xs leading-6 whitespace-pre text-[#b8e3f2]"
        v-text="command"
      />
      <p class="border-t border-white/10 px-4 py-2 text-[11px] text-slate-400">
        PowerShell：&amp; ./scripts/agent-call.ps1 --prepare {{ release.name }}
        {{ release.version }}
      </p>
    </div>

    <section class="rounded-xl border border-line bg-surface p-4" aria-label="技能标签管理">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-semibold text-muted">用途标签</span>
        <button
          v-if="canEditTags && !editingTags"
          type="button"
          class="rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:bg-soft hover:text-ink"
          @click="
            tagDraft = [...release.tags];
            editingTags = true;
          "
        >
          编辑标签
        </button>
      </div>
      <div v-if="!editingTags" class="mt-2.5">
        <SkillTagList v-if="release.tags.length" :tags="release.tags" :options="tagOptions" />
        <p v-else class="text-xs text-muted">暂未设置标签</p>
      </div>
      <form v-else class="mt-3 space-y-3" @submit.prevent="saveTagChanges">
        <SkillTagPicker
          v-model="tagDraft"
          :options="tagOptions"
          legend="编辑技能标签（至少一项）"
          compact
        />
        <div class="flex gap-2 text-xs">
          <button
            type="submit"
            class="btn-primary rounded-lg px-3 py-1.5 font-semibold"
            :disabled="busy || savingTags || !tagDraft.length"
          >
            保存标签
          </button>
          <button
            type="button"
            class="rounded-lg border border-line px-3 py-1.5 text-muted hover:bg-soft"
            @click="editingTags = false"
          >
            取消
          </button>
        </div>
      </form>
    </section>
  </section>
</template>

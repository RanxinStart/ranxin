<script setup lang="ts">
import { draftDownloadUrl } from "@/api";
import SkillTagList from "@/components/SkillTagList.vue";
import type { RevisionDto, TagDto } from "@/types/skill";

defineProps<{ drafts: RevisionDto[]; tagOptions: TagDto[]; busy: boolean; publisher: boolean }>();
const emit = defineEmits<{
  publish: [draft: RevisionDto];
  delete: [draft: RevisionDto];
  archive: [name: string];
}>();
</script>

<template>
  <section class="grid gap-3" aria-label="技能草稿">
    <p
      v-if="!drafts.length"
      class="rounded-3xl border-2 border-line bg-cream p-5 text-sm text-copy"
    >
      暂无草稿。
    </p>
    <article
      v-for="draft in drafts"
      :key="draft.id"
      class="grid gap-3 rounded-3xl border-2 border-line bg-cream p-5"
    >
      <h2 class="break-all font-mono text-lg font-semibold">
        {{ draft.name }} <span class="text-sm text-copy">{{ draft.version }}</span>
      </h2>
      <SkillTagList :tags="draft.tags" :options="tagOptions" />
      <p class="break-all font-mono text-xs text-copy">SHA-256 {{ draft.sha256 }}</p>
      <div class="flex flex-wrap items-center gap-3 text-sm">
        <a :href="draftDownloadUrl(draft.id)" class="font-medium text-moss">下载草稿包</a>
        <button
          v-if="publisher"
          type="button"
          class="rounded-full bg-moss px-3 py-1.5 font-semibold text-white"
          :disabled="busy"
          @click="emit('publish', draft)"
        >
          发布
        </button>
        <button
          type="button"
          class="rounded-full border border-warn px-3 py-1.5 font-semibold text-warn"
          :disabled="busy"
          @click="emit('delete', draft)"
        >
          删除草稿
        </button>
        <button
          v-if="publisher"
          type="button"
          class="rounded-full border border-line px-3 py-1.5"
          :disabled="busy"
          @click="emit('archive', draft.name)"
        >
          归档整个技能
        </button>
      </div>
    </article>
  </section>
</template>

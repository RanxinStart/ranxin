<script setup lang="ts">
import { Download, Layers3 } from "@lucide/vue";
import { releaseDownloadUrl } from "@/api";
import SkillTagList from "@/components/SkillTagList.vue";
import type { ReleaseDto, TagDto } from "@/types/skill";

defineProps<{ releases: ReleaseDto[]; tagOptions: TagDto[]; selected: string; busy: boolean }>();
const emit = defineEmits<{ select: [name: string] }>();
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-2">
    <article
      v-for="release in releases"
      :key="release.name"
      class="flex min-w-0 flex-col rounded-3xl border-2 border-line p-4 shadow-[0_3px_0_var(--color-line)] nth-[3n+1]:bg-candy-lilac nth-[3n+2]:bg-leaf nth-[3n+3]:bg-candy-mint"
      :class="{ 'ring-2 ring-moss ring-offset-2': selected === release.name }"
    >
      <div
        class="mb-3 grid h-14 place-items-center rounded-2xl border-2 border-line bg-cream text-moss"
        aria-hidden="true"
      >
        <Layers3 :size="25" />
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="break-all font-mono text-base font-bold">{{ release.name }}</h2>
        <span class="rounded-full border border-line bg-cream px-2 py-1 font-mono text-xs">{{
          release.version
        }}</span>
      </div>
      <SkillTagList :tags="release.tags" :options="tagOptions" />
      <p class="my-3 break-words text-sm leading-6 text-copy">{{ release.description }}</p>
      <div class="mt-auto flex flex-wrap gap-2 text-sm font-bold text-ink">
        <a
          :href="releaseDownloadUrl(release)"
          class="inline-flex items-center gap-1.5 rounded-full border border-line bg-cream px-3 py-1.5"
          ><Download :size="15" />
          下载 .skill</a
        >
        <button
          class="rounded-full border border-line bg-cream px-3 py-1.5"
          type="button"
          aria-controls="skill-versions"
          :aria-pressed="selected === release.name"
          :disabled="busy"
          @click="emit('select', release.name)"
        >
          版本历史
        </button>
      </div>
    </article>
  </div>
</template>

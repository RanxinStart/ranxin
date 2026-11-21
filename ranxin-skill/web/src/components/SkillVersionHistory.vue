<script setup lang="ts">
import { ref } from "vue";
import { releaseDownloadUrl } from "@/api";
import type { ReleaseDto } from "@/types/skill";

defineProps<{ selected: string; versions: ReleaseDto[]; publisher: boolean; busy: boolean }>();
const emit = defineEmits<{ activate: [release: ReleaseDto]; archive: [name: string] }>();
const versionHeading = ref<HTMLElement | null>(null);
function focusHistory() {
  versionHeading.value?.scrollIntoView({ block: "nearest" });
  versionHeading.value?.focus({ preventScroll: true });
}
defineExpose({ focusHistory });
</script>

<template>
  <aside
    id="skill-versions"
    class="min-w-0 rounded-3xl border-2 border-line bg-cream p-5 shadow-[0_4px_0_var(--color-line)] lg:sticky lg:top-5"
    aria-labelledby="skill-versions-title"
  >
    <h2
      id="skill-versions-title"
      ref="versionHeading"
      tabindex="-1"
      class="rounded-md text-lg font-bold"
    >
      版本历史
    </h2>
    <p v-if="!selected" class="mt-2 text-sm text-copy">选择技能查看已发布版本。</p>
    <template v-else>
      <p class="mt-2 break-all font-mono text-sm text-copy">{{ selected }}</p>
      <button
        v-if="publisher"
        type="button"
        class="mt-2 rounded-full border border-warn px-3 py-1.5 text-sm text-warn"
        :disabled="busy"
        @click="emit('archive', selected)"
      >
        归档整个技能
      </button>
      <ul class="mt-3 divide-y divide-line">
        <li
          v-for="release in versions"
          :key="release.version"
          class="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
        >
          <span class="font-mono">{{ release.version }}</span>
          <a :href="releaseDownloadUrl(release)" class="font-medium text-moss">下载</a>
          <span v-if="release.active" class="rounded bg-leaf px-2 py-0.5 text-moss">默认</span>
          <button
            v-else-if="publisher"
            class="rounded-md border border-line px-2 py-1"
            type="button"
            :disabled="busy"
            @click="emit('activate', release)"
          >
            设为默认
          </button>
        </li>
      </ul>
    </template>
  </aside>
</template>

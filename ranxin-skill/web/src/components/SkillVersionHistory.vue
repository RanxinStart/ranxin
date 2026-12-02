<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { message, releaseDownloadUrl, skillDocument } from "@/api";
import SkillDocument from "@/components/SkillDocument.vue";
import type { ReleaseDto } from "@/types/skill";

const props = defineProps<{
  selected: string;
  versions: ReleaseDto[];
  publisher: boolean;
  busy: boolean;
}>();
const chosenVersion = ref("");
const visibleRelease = computed(
  () =>
    props.versions.find((release) => release.version === chosenVersion.value) ??
    props.versions.find((release) => release.active),
);
const document = ref<Awaited<ReturnType<typeof skillDocument>>>();
const error = ref("");
watch(
  () => props.selected,
  () => {
    chosenVersion.value = "";
  },
);
watch(
  () => [props.selected, visibleRelease.value?.version] as const,
  async ([name, version], _, cleanup) => {
    document.value = undefined;
    error.value = "";
    if (!version) return;
    const request = new AbortController();
    cleanup(() => request.abort());
    try {
      const response = await skillDocument(name, version, request.signal);
      if (!request.signal.aborted) document.value = response;
    } catch (reason) {
      if (!request.signal.aborted) error.value = message(reason);
    }
  },
  { immediate: true },
);
const emit = defineEmits<{ activate: [release: ReleaseDto]; archive: [name: string]; close: [] }>();
const versionHeading = ref<HTMLElement | null>(null);
function focusHistory() {
  versionHeading.value?.focus({ preventScroll: true });
}
defineExpose({ focusHistory });
</script>

<template>
  <aside
    id="skill-versions"
    class="fixed inset-x-3 bottom-3 z-20 max-h-[min(70dvh,36rem)] overflow-y-auto rounded-3xl border-2 border-line bg-cream p-5 shadow-xl sm:inset-x-auto sm:top-20 sm:right-5 sm:bottom-auto sm:w-[min(48rem,calc(100vw-2.5rem))] sm:max-h-[calc(100dvh-6rem)]"
    aria-labelledby="skill-versions-title"
    @keydown.esc.stop="emit('close')"
  >
    <div class="flex items-center justify-between gap-3">
      <h2
        id="skill-versions-title"
        ref="versionHeading"
        tabindex="-1"
        class="rounded-md text-lg font-bold"
      >
        技能详情
      </h2>
      <button
        type="button"
        class="rounded-full border border-line px-3 py-1 text-sm"
        @click="emit('close')"
      >
        关闭
      </button>
    </div>
    <p class="mt-2 wrap-anywhere text-2xl font-black tracking-tight">{{ selected }}</p>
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
        <button
          type="button"
          class="rounded border border-line px-2 py-1 font-mono"
          :class="{ 'bg-leaf': visibleRelease?.version === release.version }"
          :aria-pressed="visibleRelease?.version === release.version"
          @click="chosenVersion = release.version"
        >
          {{ release.version }}
        </button>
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
    <section v-if="visibleRelease" class="mt-4 border-t border-line pt-4" aria-label="技能说明">
      <p class="mb-4 text-sm leading-6 text-copy">{{ visibleRelease.description }}</p>
      <p v-if="error" class="text-sm text-warn" role="alert">{{ error }}</p>
      <p v-else-if="!document" class="text-sm text-copy" role="status">正在读取技能说明…</p>
      <SkillDocument v-else :source="document.document" :resources="document.resources" />
    </section>
  </aside>
</template>

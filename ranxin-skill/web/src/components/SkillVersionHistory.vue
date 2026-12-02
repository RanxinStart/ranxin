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
    class="fixed inset-x-2 bottom-2 z-20 flex max-h-[calc(100dvh-3rem)] flex-col overflow-hidden rounded-2xl border border-line/45 bg-white shadow-2xl sm:inset-x-auto sm:top-5 sm:right-5 sm:bottom-5 sm:w-[min(52rem,calc(100vw-2.5rem))] sm:max-h-none"
    aria-labelledby="skill-versions-title"
    @keydown.esc.stop="emit('close')"
  >
    <header class="shrink-0 border-b border-line/15 bg-cream px-5 py-4 sm:px-8">
      <div class="flex items-start justify-between gap-3">
        <h2
          id="skill-versions-title"
          ref="versionHeading"
          tabindex="-1"
          class="min-w-0 wrap-anywhere text-2xl font-black tracking-tight sm:text-3xl"
        >
          {{ selected }}
        </h2>
        <button
          type="button"
          class="shrink-0 rounded-full border border-line/30 px-3 py-1.5 text-sm hover:bg-leaf/60"
          @click="emit('close')"
        >
          关闭
        </button>
      </div>
      <div v-if="visibleRelease" class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <label class="flex items-center gap-2 text-copy">
          版本
          <select
            :value="visibleRelease.version"
            class="max-w-full rounded-lg border border-line/30 bg-white px-2 py-1.5 font-mono text-xs text-ink focus-visible:outline-moss"
            @change="chosenVersion = ($event.target as HTMLSelectElement).value"
          >
            <option v-for="release in versions" :key="release.version" :value="release.version">
              {{ release.version }}{{ release.active ? "（默认）" : "" }}
            </option>
          </select>
        </label>
        <a
          :href="releaseDownloadUrl(visibleRelease)"
          class="rounded-lg bg-moss px-3 py-1.5 font-semibold text-white hover:bg-ink"
          >下载 .skill</a
        >
        <details v-if="publisher" class="relative">
          <summary class="cursor-pointer rounded-lg px-2 py-1.5 text-copy hover:bg-leaf/60">
            管理
          </summary>
          <div
            class="absolute left-0 z-10 mt-1 grid min-w-36 gap-1 rounded-xl border border-line/25 bg-white p-2 shadow-lg"
          >
            <button
              v-if="!visibleRelease.active"
              type="button"
              class="rounded-md px-2.5 py-2 text-left hover:bg-leaf/50"
              :disabled="busy"
              @click="emit('activate', visibleRelease)"
            >
              设为默认版本
            </button>
            <button
              type="button"
              class="rounded-md px-2.5 py-2 text-left text-warn hover:bg-leaf/50"
              :disabled="busy"
              @click="emit('archive', selected)"
            >
              归档整个技能
            </button>
          </div>
        </details>
      </div>
    </header>
    <section
      v-if="visibleRelease"
      class="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-9 sm:px-8 sm:pt-7"
      aria-label="技能说明"
    >
      <p
        class="mb-6 border-l-2 border-moss/35 bg-cream/60 py-2 pr-3 pl-4 text-sm leading-7 text-copy sm:text-base"
      >
        {{ visibleRelease.description }}
      </p>
      <p v-if="error" class="text-sm text-warn" role="alert">{{ error }}</p>
      <p v-else-if="!document" class="text-sm text-copy" role="status">正在读取技能说明…</p>
      <SkillDocument v-else :source="document.document" :resources="document.resources" />
    </section>
  </aside>
</template>

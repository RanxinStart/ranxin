<script setup lang="ts">
import { Image, Play } from "@lucide/vue";
import AppButton from "@/components/base/AppButton.vue";
import type { MediaVisit } from "@/lib/mediaHistory";

defineProps<{
  isVideo: boolean;
  history: MediaVisit[];
  historyError: string;
  historyBusy: string;
}>();
const emit = defineEmits<{ open: [entry: MediaVisit]; studio: [] }>();
function timeLabel(at: number) {
  return new Date(at).toLocaleString("zh-CN", { hour12: false });
}
</script>
<template>
  <section aria-label="最近记录" class="h-full overflow-auto overscroll-contain p-4">
    <div class="mx-auto max-w-3xl">
      <h2 class="font-semibold">{{ isVideo ? "最近视频" : "最近查看的图片" }}</h2>
      <p v-if="historyError" role="alert" class="my-2 break-words text-xs text-ochre">
        {{ historyError }}
      </p>
      <ul
        v-if="history.length"
        class="mt-3 divide-y divide-line rounded-xl border border-line bg-paper"
      >
        <li v-for="entry in history" :key="entry.project + '/' + entry.artifact">
          <button
            type="button"
            class="flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left hover:bg-accent-soft focus-visible:-outline-offset-2 disabled:opacity-60"
            :disabled="!!historyBusy"
            :aria-label="(isVideo ? '播放 ' : '查看 ') + entry.title"
            :aria-busy="historyBusy === entry.project + '/' + entry.artifact || undefined"
            @click="emit('open', entry)"
          >
            <component
              :is="isVideo ? Play : Image"
              :size="16"
              class="shrink-0 text-accent"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1">
              <strong class="block truncate text-sm font-medium">{{ entry.title }}</strong>
              <time
                class="block text-xs text-ink-soft"
                :datetime="new Date(entry.at).toISOString()"
                >{{
                  timeLabel(entry.at)
                }}</time
              >
            </span>
            <span class="shrink-0 text-xs text-ink-soft">{{
              historyBusy === entry.project + "/" + entry.artifact
                ? "正在打开…"
                : isVideo
                  ? "播放"
                  : "查看"
            }}</span>
          </button>
        </li>
      </ul>
      <div v-else class="mt-3 space-y-3 text-sm text-ink-soft">
        <p>
          还没有记录。在创作空间打开{{ isVideo ? "视频" : "图片" }}后，这里会显示最近打开的文件。
        </p>
        <AppButton @click="emit('studio')">打开创作空间</AppButton>
      </div>
    </div>
  </section>
</template>

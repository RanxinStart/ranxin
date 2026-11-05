<script setup lang="ts">
import { ImageOff, Loader2, Trash2 } from "@lucide/vue";
import { computed } from "vue";
import type { GilbertImage } from "../composables/useGilbertImages";

const props = defineProps<{
  images: GilbertImage[];
  loading: boolean;
}>();

const emit = defineEmits<{
  preview: [img: GilbertImage];
  remove: [img: GilbertImage];
}>();

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)}KB`;
  return `${bytes}B`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", { hour12: false });
}

const isEmpty = computed(() => !props.loading && props.images.length === 0);
</script>

<template>
  <div>
    <!-- 加载中 -->
    <div v-if="loading" class="flex items-center justify-center py-12 text-text-sub">
      <Loader2 class="w-5 h-5 animate-spin mr-2" />
      <span class="text-sm">加载中...</span>
    </div>

    <!-- 空状态 -->
    <div v-else-if="isEmpty" class="flex flex-col items-center justify-center py-12 text-text-sub">
      <ImageOff class="w-8 h-8 mb-3 opacity-50" />
      <span class="text-sm">还没有保存过图片，移位一轮后点「保存到 COS」试试</span>
    </div>

    <!-- 缩略图网格 -->
    <div v-else class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
      <div
        v-for="img in images"
        :key="img.id"
        class="group relative glass-card overflow-hidden !p-0 transition-transform duration-300 hover:-translate-y-1"
      >
        <button
          type="button"
          class="block w-full cursor-pointer text-left"
          @click="emit('preview', img)"
        >
          <!-- 缩略图 -->
          <div class="aspect-video bg-black/10 dark:bg-black/30 overflow-hidden">
            <img
              :src="img.cos_url"
              :alt="img.filename"
              loading="lazy"
              class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            >
          </div>

          <!-- 元信息 -->
          <div class="px-3 py-2.5">
            <p class="text-xs font-mono text-text-main truncate" :title="img.filename">
              {{ img.filename }}
            </p>
            <p class="text-[11px] text-text-sub mt-1 flex items-center gap-2">
              <span>{{ img.width }}×{{ img.height }}</span>
              <span>{{ formatBytes(img.size_bytes) }}</span>
            </p>
            <p class="text-[11px] text-text-sub/80 mt-0.5">{{ formatTime(img.created_at) }}</p>
          </div>
        </button>

        <!-- 悬浮删除按钮 -->
        <button
          type="button"
          class="absolute top-2 right-2 z-10 p-1.5 rounded-lg bg-black/50 text-white/90 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-500/80"
          title="删除记录"
          @click.stop="emit('remove', img)"
        >
          <Trash2 class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  </div>
</template>

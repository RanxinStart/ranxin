<script setup lang="ts">
import { CircleAlert, FolderOpen, LoaderCircle, SearchX } from "@lucide/vue";

defineProps<{ loading: boolean; error: string; filteredOut: boolean }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <div class="grid flex-1 place-items-center px-4 py-6 text-center text-sm text-ink-soft">
    <p v-if="loading" data-studio-loading role="status" class="flex flex-col items-center gap-3">
      <LoaderCircle :size="28" class="text-accent motion-safe:animate-spin" aria-hidden="true" />
      <span>正在读取创作空间…</span>
    </p>
    <section v-else-if="error" data-studio-error class="max-w-80">
      <div role="alert" class="flex flex-col items-center gap-2">
        <CircleAlert :size="28" class="text-ochre" aria-hidden="true" />
        <p class="font-semibold text-ink">无法读取创作空间</p>
        <p class="break-words">{{ error }}</p>
      </div>
      <button class="btn-quiet mt-4" type="button" @click="$emit('retry')">重新加载</button>
    </section>
    <div v-else data-studio-empty role="status" class="flex flex-col items-center gap-2">
      <component
        :is="filteredOut ? SearchX : FolderOpen"
        :size="31"
        class="text-ink-soft/65"
        aria-hidden="true"
      />
      <p class="font-semibold text-ink">
        {{ filteredOut ? "没有符合条件的项目" : "创作空间还没有项目" }}
      </p>
      <p>
        {{
          filteredOut ? "试试其他关键词，或清除筛选。" : "在对话中保存作品后，项目会出现在这里。"
        }}
      </p>
    </div>
  </div>
</template>

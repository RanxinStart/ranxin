<script setup lang="ts">
import { CheckCircle2, ChevronDown, Clock, Loader, XCircle } from "lucide-vue-next";
import type { useLifecycle } from "@/composables/useLifecycle";

const { model } = defineProps<{ model: ReturnType<typeof useLifecycle> }>();
const {
  events,
  actionLabel,
  eventStatusStyle,
  eventStatusLabel,
  formatTime,
  formatDuration,
  isEventOpen,
  syncEvent,
} = model;
</script>

<template>
  <section class="flex-1 min-w-0 flex flex-col gap-4">
    <div class="flex items-center justify-between">
      <h2 class="text-sm font-semibold text-rx-text-secondary">操作事件</h2>
      <span class="text-xs text-rx-text-tertiary">最近 {{ events.length }} 条记录</span>
    </div>

    <div class="flex flex-col gap-2">
      <details
        v-for="event in events"
        :key="event.id"
        :open="isEventOpen(event.id)"
        name="lifecycle-events"
        @toggle="syncEvent(event.id, $event)"
        class="group rounded-lg border border-rx-border bg-rx-panel overflow-hidden"
      >
        <summary
          class="flex items-center justify-between px-4 py-3 cursor-pointer select-none list-none"
        >
          <div class="flex items-center gap-3 min-w-0 flex-1">
            <span
              class="inline-flex items-center px-2 py-0.5 text-xs font-semibold whitespace-nowrap rounded-sm bg-rx-primary-muted text-rx-primary"
            >
              {{ actionLabel(event.action) }}
            </span>
            <span
              class="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium whitespace-nowrap rounded-sm border"
              :class="[
                eventStatusStyle(event.status).text,
                eventStatusStyle(event.status).bg,
                eventStatusStyle(event.status).border,
              ]"
            >
              <CheckCircle2 v-if="event.status === 'success'" class="w-3 h-3" />
              <XCircle v-else-if="event.status === 'failed'" class="w-3 h-3" />
              <Loader v-else class="w-3 h-3 animate-spin" />
              {{ eventStatusLabel(event.status) }}
            </span>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            <span
              v-if="formatDuration(event)"
              class="inline-flex items-center gap-1 text-xs whitespace-nowrap text-rx-text-tertiary"
            >
              <Clock class="w-3 h-3" />
              用时 {{ formatDuration(event) }}
            </span>
            <span class="text-xs whitespace-nowrap text-rx-text-tertiary">{{
              formatTime(event.created_at)
            }}</span>
            <ChevronDown
              class="w-4 h-4 transition-transform duration-200 text-rx-text-tertiary"
              :class="{ 'rotate-180': isEventOpen(event.id) }"
            />
          </div>
        </summary>
        <div class="px-4 pb-4">
          <div
            v-if="event.output"
            class="p-3 text-xs leading-relaxed overflow-auto whitespace-pre font-mono rounded-md border bg-rx-bg border-rx-border text-rx-text-secondary max-h-64"
          >
            {{ event.output }}
          </div>
          <div
            v-else
            class="p-3 text-xs text-rx-text-tertiary rounded-md border bg-rx-bg border-rx-border max-h-64"
          >
            暂无输出日志
          </div>
          <p v-if="event.triggered_by" class="mt-2 text-xs text-rx-text-tertiary">
            触发者：{{ event.triggered_by }}
          </p>
        </div>
      </details>

      <div
        v-if="events.length === 0"
        class="flex flex-col items-center justify-center gap-2 rounded-lg border border-rx-border bg-rx-panel py-10 text-rx-text-secondary"
      >
        <Clock class="w-8 h-8 text-rx-text-tertiary" />
        <span class="text-sm">暂无生命周期事件</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 移除 details/summary 默认三角标记 */
summary::-webkit-details-marker {
  display: none;
}
summary::marker {
  display: none;
  content: "";
}
</style>

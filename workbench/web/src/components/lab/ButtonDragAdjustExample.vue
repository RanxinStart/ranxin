<script setup lang="ts">
import { Gauge } from "@lucide/vue";
import { ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import ButtonDragAdjust from "@/components/ui/ButtonDragAdjust.vue";

const options = [
  { value: 0.5, label: "0.5 倍", shortLabel: "½" },
  { value: 1, label: "1 倍", shortLabel: "1" },
  { value: 1.5, label: "1.5 倍", shortLabel: "1½" },
  { value: 2, label: "2 倍", shortLabel: "2", disabled: true },
];
const rate = ref(1);
</script>

<template>
  <section class="grid content-start gap-3 p-5">
    <p class="text-sm text-ink-soft">拖动切换，松手应用；轻点还原。最后一档不可选。</p>
    <div class="flex min-w-0 flex-wrap items-center gap-2">
      <AppButton size="sm">常规按钮</AppButton>
      <ButtonDragAdjust
        :value="rate"
        :options="options"
        :reset-value="1"
        label="播放速度"
        @change="rate = $event"
      >
        <Gauge :size="14" aria-hidden="true" />播放速度
      </ButtonDragAdjust>
      <AppButton size="sm" :disabled="rate === 1" @click="rate = 1">恢复默认</AppButton>
    </div>
    <output class="text-sm text-ink">当前：{{ rate }} 倍</output>
  </section>
</template>

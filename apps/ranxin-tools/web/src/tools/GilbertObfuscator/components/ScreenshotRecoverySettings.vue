<script setup lang="ts">
import { ArrowLeft, ScanSearch, SlidersHorizontal } from "@lucide/vue";
import type { useScreenshotSearch } from "@/tools/GilbertObfuscator/composables/useScreenshotSearch";

const props = defineProps<{ store: ReturnType<typeof useScreenshotSearch> }>();
const emit = defineEmits<{ start: []; back: [] }>();
const {
  useScale,
  useCrop,
  manualTarget,
  targetWidth,
  targetHeight,
  fixedPadding,
  maxPadding,
  margin,
  rounds,
  padding,
  busy,
  candidates,
  dirty,
} = props.store;
const edges = [
  { key: "left", label: "左" },
  { key: "top", label: "上" },
  { key: "right", label: "右" },
  { key: "bottom", label: "下" },
] as const;

function onEdgeChange(key: (typeof edges)[number]["key"], event: Event) {
  const field = event.target as HTMLInputElement;
  const value = Math.max(0, Math.min(512, Math.round(field.valueAsNumber || 0)));
  field.value = String(value);
  padding.value[key] = value;
}
function limit(field: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(field || min)));
}
</script>

<template>
  <header
    class="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-[var(--g-line)] px-4 py-2"
  >
    <h3 class="flex items-center gap-2 text-[15px] font-semibold">
      <SlidersHorizontal class="size-4 text-[var(--g-accent)]" />搜寻参数
    </h3>
    <button v-if="candidates.length" type="button" class="g-btn" @click="emit('back')">
      <ArrowLeft />返回候选
    </button>
  </header>
  <form class="flex flex-1 flex-col text-[13px]" @submit.prevent="emit('start')">
    <fieldset :disabled="busy" class="min-w-0 divide-y divide-[var(--g-line)]">
      <section class="space-y-3 p-4">
        <label class="flex cursor-pointer items-center justify-between gap-2 font-medium">
          缩放还原
          <input v-model="useScale" type="checkbox" class="size-4 accent-[var(--g-accent)]">
        </label>
        <p class="text-xs leading-5 text-[var(--g-muted)]">仅裁剪时可关闭，截图缩放过时开启。</p>
        <label class="flex cursor-pointer items-center gap-2">
          <input v-model="manualTarget" type="checkbox" class="size-4 accent-[var(--g-accent)]">
          指定原始尺寸
        </label>
        <div v-if="manualTarget" class="flex items-center gap-2">
          <input
            v-model.number="targetWidth"
            type="number"
            min="2"
            max="6000"
            required
            aria-label="原始宽度"
            class="g-field min-w-0 flex-1"
          >
          <span class="text-[var(--g-muted)]">×</span>
          <input
            v-model.number="targetHeight"
            type="number"
            min="2"
            max="6000"
            required
            aria-label="原始高度"
            class="g-field min-w-0 flex-1"
          >
          <span class="text-xs text-[var(--g-muted)]">px</span>
        </div>
      </section>

      <section class="space-y-3 p-4">
        <label class="flex cursor-pointer items-center justify-between gap-2 font-medium">
          缺边补偿
          <input v-model="useCrop" type="checkbox" class="size-4 accent-[var(--g-accent)]">
        </label>
        <template v-if="useCrop">
          <label class="flex cursor-pointer items-center gap-2">
            <input v-model="fixedPadding" type="checkbox" class="size-4 accent-[var(--g-accent)]">
            手动填写四边缺失像素
          </label>
          <div v-if="fixedPadding" class="flex items-center gap-2">
            <label
              v-for="edge in edges"
              :key="edge.key"
              class="flex min-w-0 flex-1 flex-col gap-1 text-xs text-[var(--g-muted)]"
            >
              {{ edge.label }}
              <input
                type="number"
                min="0"
                max="512"
                :value="padding[edge.key]"
                class="g-field w-full !px-1 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                @change="onEdgeChange(edge.key, $event)"
              >
            </label>
          </div>
          <label v-else class="flex items-center justify-between gap-2">
            每轴两侧合计上限
            <span class="flex items-center gap-2">
              <input
                v-model.number="maxPadding"
                type="number"
                min="0"
                max="64"
                class="g-field !w-18"
                @change="maxPadding = limit(maxPadding, 0, 64)"
              >
              <span class="text-xs text-[var(--g-muted)]">px</span>
            </span>
          </label>
          <p class="text-xs leading-5 text-[var(--g-muted)]">
            <template v-if="!fixedPadding">左右、上下分别合计，默认 16，最高 64 px。</template>
            裁掉的像素无法找回，可补白或插值。
          </p>
        </template>
      </section>
      <section class="space-y-3 p-4">
        <div class="flex gap-3">
          <label class="flex min-w-0 flex-1 flex-col gap-1.5">
            边缘容差 (px)
            <input
              v-model.number="margin"
              type="number"
              min="0"
              max="24"
              class="g-field w-full"
              @change="margin = limit(margin, 0, 24)"
            >
          </label>
          <label class="flex min-w-0 flex-1 flex-col gap-1.5">
            搜寻轮数
            <input
              v-model.number="rounds"
              type="number"
              min="1"
              max="50"
              class="g-field w-full"
              @change="rounds = limit(rounds, 1, 50)"
            >
          </label>
        </div>
        <p class="text-xs leading-5 text-[var(--g-muted)]">
          容差用于微调选区边缘，轮数按正反双向计算。
        </p>
      </section>
    </fieldset>
    <div v-if="!busy" class="mt-auto space-y-2 px-4 pb-4">
      <p v-if="dirty" class="text-xs text-[var(--g-warn)]">参数已修改，重新搜寻后更新候选。</p>
      <button type="submit" class="g-btn g-primary w-full">
        <ScanSearch />{{ candidates.length ? "重新搜寻" : "开始截图搜寻" }}
      </button>
    </div>
  </form>
</template>

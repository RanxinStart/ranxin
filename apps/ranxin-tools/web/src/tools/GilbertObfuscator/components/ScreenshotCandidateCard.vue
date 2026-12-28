<script setup lang="ts">
import { Check, LoaderCircle } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import type { Candidate, Frame } from "@/tools/GilbertObfuscator/screenshotRecovery";

const props = defineProps<{
  candidate: Candidate;
  image: Frame | null;
  index: number;
  selected: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{ select: [] }>();

const canvas = ref<HTMLCanvasElement | null>(null);
watch(
  [canvas, () => props.image],
  ([el, img]) => {
    if (!el || !img) return;
    el.width = img.width;
    el.height = img.height;
    el.getContext("2d")?.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  },
  { flush: "post" },
);
const size = computed(() => {
  const sizes = props.candidate.plan.sizes;
  return sizes[sizes.length - 1];
});
const round = computed(() => props.candidate.plan.round);
const score = computed(() =>
  Number.isFinite(props.candidate.score) ? props.candidate.score.toFixed(2) : "—",
);
</script>

<template>
  <button
    type="button"
    class="flex min-w-[min(138px,100%)] max-w-[156px] flex-[1_0_140px] flex-col gap-1 rounded-md border p-1 text-left tabular-nums transition-colors hover:border-[var(--g-accent)] focus-visible:outline-2 focus-visible:outline-[var(--g-accent)] disabled:opacity-60"
    :class="
      selected
        ? 'border-[var(--g-accent)] bg-[var(--g-tint)]'
        : 'border-[var(--g-line)] bg-[var(--g-surface)]'
    "
    :disabled="disabled"
    :aria-pressed="selected"
    @click="emit('select')"
  >
    <span
      class="relative flex h-20 w-full items-center justify-center overflow-hidden rounded-sm bg-[var(--g-soft)]"
    >
      <canvas v-show="image" ref="canvas" class="size-full object-contain"></canvas>
      <LoaderCircle v-if="!image" class="size-4 text-[var(--g-muted)] motion-safe:animate-spin" />
      <span
        class="absolute left-1 top-1 rounded-sm bg-[var(--g-bg)] px-1.5 py-0.5 font-mono text-[11px]"
      >
        {{ String(index + 1).padStart(2, "0") }}
      </span>
      <Check
        v-if="selected"
        class="absolute right-1 top-1 size-[18px] rounded-sm bg-[var(--g-accent)] p-0.5 text-[var(--g-bg)]"
      />
    </span>
    <span class="flex w-full items-center justify-between gap-1 px-1 text-xs">
      <span class="font-mono">{{ size.width }}×{{ size.height }}</span>
      <span>{{ round < 0 ? "反" : "正" }}{{ Math.abs(round) }}轮</span>
    </span>
    <span
      class="flex w-full items-center justify-between gap-1 px-1 pb-0.5 text-[11px] text-[var(--g-muted)]"
    >
      色差 {{ score }}
      <span v-if="candidate.likely" class="text-[var(--g-good)]">较可信</span>
      <span v-else>覆盖 {{ Math.round(candidate.coverage * 100) }}%</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { Check, LoaderCircle } from "@lucide/vue";
import { useElementVisibility } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import {
  type Candidate,
  candidateRankingScore,
  type Frame,
} from "@/tools/GilbertObfuscator/screenshotRecovery";

const props = defineProps<{
  candidate: Candidate;
  image: Frame | null;
  index: number;
  selected: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{ select: []; load: [] }>();

const card = ref<HTMLButtonElement | null>(null);
const visible = useElementVisibility(card, { rootMargin: "0px 160px" });
watch(
  [visible, () => props.candidate, () => props.disabled],
  () => {
    if (visible.value && props.candidate.dimensionFactor && !props.image && !props.disabled)
      emit("load");
  },
  { flush: "post" },
);
watch(
  [card, () => props.selected, () => props.candidate, () => props.index],
  () => {
    const el = card.value;
    const scroller = el?.parentElement;
    if (!props.selected || !el || !scroller) return;
    const tile = el.getBoundingClientRect();
    const rail = scroller.getBoundingClientRect();
    const left =
      tile.left < rail.left ? tile.left - rail.left : Math.max(0, tile.right - rail.right);
    const top = tile.top < rail.top ? tile.top - rail.top : Math.max(0, tile.bottom - rail.bottom);
    if (left || top) scroller.scrollBy({ left, top });
  },
  { flush: "post" },
);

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
const score = computed(() => {
  const value = candidateRankingScore(props.candidate);
  return Number.isFinite(value) ? value.toFixed(4) : "—";
});
</script>

<template>
  <button
    ref="card"
    type="button"
    class="g-candidate-card flex min-w-[min(138px,100%)] max-w-[156px] flex-[1_0_140px] flex-col gap-1 rounded-md border p-1 text-left tabular-nums transition-colors hover:border-[var(--g-accent)] focus-visible:outline-2 focus-visible:outline-[var(--g-accent)] disabled:opacity-60"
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
      class="g-candidate-image relative flex h-20 w-full items-center justify-center overflow-hidden rounded-sm bg-[var(--g-soft)]"
    >
      <canvas v-if="image && visible" ref="canvas" class="size-full object-contain"></canvas>
      <LoaderCircle v-if="!image" class="size-4 text-[var(--g-muted)] motion-safe:animate-spin" />
      <span
        class="absolute left-1 top-1 rounded-sm bg-[var(--g-bg)] px-1.5 py-0.5 font-mono text-[11px]"
      >
        <span v-if="candidate.globalRank" class="font-semibold text-[var(--g-accent)]"
          >#{{ candidate.globalRank }} ·
        </span>{{
          candidate.dimensionFactor
            ? `${candidate.dimensionFactor}×`
            : String(index + 1).padStart(2, "0")
        }}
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
      <span :title="`排序代价（越低越好），原始色差 ${candidate.score.toFixed(2)}`"
        >评分 {{ score }}</span
      >
      <span
        v-if="
          candidate.globalRank === 1 ||
          candidate.preferred ||
          (!candidate.dimensionFactor && index === 0)
        "
        class="text-[var(--g-accent)]"
        >评分最优</span
      >
      <span v-else-if="candidate.likely" class="text-[var(--g-good)]">较可信</span>
      <span v-else>覆盖 {{ Math.round(candidate.coverage * 100) }}%</span>
    </span>
  </button>
</template>

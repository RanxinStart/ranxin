<script lang="ts" setup>
const props = withDefaults(
  defineProps<{
    modelValue: number;
    max?: number;
    segments?: number;
    disabled?: boolean;
    suffix?: string;
  }>(),
  {
    max: 100,
    segments: 10,
    disabled: false,
    suffix: "%",
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: number): void;
}>();

const barRef = ref<HTMLElement | null>(null);
const isDragging = ref(false);

function getValueFromPosition(clientX: number): number {
  if (!barRef.value) return props.modelValue;
  const rect = barRef.value.getBoundingClientRect();
  const relativeX = clientX - rect.left;
  const ratio = Math.max(0, Math.min(1, relativeX / rect.width));
  return Math.round(ratio * props.max);
}

function onMouseDown(e: MouseEvent) {
  if (props.disabled) return;
  e.preventDefault();
  isDragging.value = true;
  const value = getValueFromPosition(e.clientX);
  emit("update:modelValue", value);
}

function onMouseMove(e: MouseEvent) {
  if (!isDragging.value || props.disabled) return;
  const value = getValueFromPosition(e.clientX);
  emit("update:modelValue", value);
}

function onMouseUp() {
  isDragging.value = false;
}

onMounted(() => {
  document.addEventListener("mousemove", onMouseMove);
  document.addEventListener("mouseup", onMouseUp);
});

onUnmounted(() => {
  document.removeEventListener("mousemove", onMouseMove);
  document.removeEventListener("mouseup", onMouseUp);
});

const segmentSize = computed(() => props.max / props.segments);
</script>

<template>
  <div class="flex items-center gap-2">
    <div
      ref="barRef"
      class="level-bar flex gap-0.5 select-none"
      :class="disabled ? 'cursor-default' : 'cursor-pointer'"
      @mousedown="onMouseDown"
    >
      <template v-for="i in segments" :key="i">
        <div
          class="bar-segment"
          :class="[
            i * segmentSize <= modelValue ? 'bar-filled' : 'bar-empty',
            { 'bar-disabled': disabled },
          ]"
        ></div>
      </template>
    </div>
    <span class="info-value text-xs min-w-[38px] text-right">{{ modelValue }}{{ suffix }}</span>
  </div>
</template>

<style lang="scss" scoped>
.level-bar {
  display: flex;
  gap: 2px;
}

.bar-segment {
  width: 8px;
  height: 10px;
  border-radius: 1px;
  transition:
    background-color 0.15s ease,
    opacity 0.15s ease;
}

.bar-filled {
  background: linear-gradient(
    180deg,
    var(--color-primary),
    var(--color-primary-deep)
  );
  box-shadow: 0 0 4px var(--color-shadow-pink);
}

.bar-empty {
  background: var(--color-border-purple);

  &:hover:not(.bar-disabled) {
    background: var(--color-border-purple-3);
  }
}
</style>
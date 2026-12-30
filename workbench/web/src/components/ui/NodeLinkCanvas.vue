<script setup lang="ts">
import { toRef } from "vue";
import { useMapViewport } from "@/composables/useMapViewport";
import DiagramViewportControls from "./DiagramViewportControls.vue";

type Box = { x: number; y: number; w: number; h: number };

const props = withDefaults(
  defineProps<{
    scene: { width: number; height: number };
    context: string;
    label: string;
    selectedBox?: () => Box | undefined;
    minFit?: number;
    fitWidthOnOpen?: boolean;
    preserveOnLayout?: boolean;
    showLocate?: boolean;
    hasContent?: boolean;
    animatePan?: boolean;
    stageAttrs?: Record<string, string>;
  }>(),
  { preserveOnLayout: true, showLocate: false, hasContent: true, animatePan: false },
);
const emit = defineEmits<{ escape: [] }>();
const { zoom, drag, transform, fit, scale, center, pan, shortcut } = useMapViewport(
  toRef(props, "scene"),
  toRef(props, "context"),
  {
    get minFit() {
      return props.minFit;
    },
    preserveOnLayout: props.preserveOnLayout,
    fitWidthOnOpen: props.fitWidthOnOpen,
    selectedBox: () => props.selectedBox?.(),
  },
);

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    emit("escape");
    return;
  }
  if (event.target !== event.currentTarget) return;
  if (!props.showLocate && event.key.toLowerCase() === "f") return;
  shortcut(event);
}

// 自动排版和节点选择不会定位；调用者在明确的图外定位操作中调用 center。
defineExpose({ fit, center });
</script>

<template>
  <section
    ref="surface"
    :aria-label="label"
    class="map-grid relative min-h-0 min-w-0 flex-1 touch-none select-none overflow-clip bg-paper"
    :class="drag ? 'cursor-grabbing' : 'cursor-grab'"
    tabindex="-1"
    data-nodelink-canvas
    @pointerdown="pan"
    @keydown="onKeydown"
  >
    <div
      v-if="hasContent"
      v-bind="stageAttrs"
      data-diagram-stage
      class="absolute top-0 left-0 isolate origin-top-left"
      :class="{ 'motion-safe:transition-transform motion-safe:duration-150': animatePan && !drag }"
      :style="{ transform, width: `${scene.width}px`, height: `${scene.height}px` }"
    >
      <svg
        v-if="$slots.edges"
        aria-hidden="true"
        class="pointer-events-none absolute overflow-visible"
        :width="scene.width"
        :height="scene.height"
      >
        <slot name="edges" />
      </svg>
      <slot />
    </div>
    <slot v-else name="empty" />
    <slot name="overlay" />
    <DiagramViewportControls
      :zoom="zoom"
      :show-locate="showLocate"
      @scale="scale"
      @center="center"
      @fit="fit"
    >
      <slot name="controls" />
    </DiagramViewportControls>
  </section>
</template>

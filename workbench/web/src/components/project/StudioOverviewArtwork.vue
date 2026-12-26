<script setup lang="ts">
import { Braces, Code2, FileText, Image, Video } from "@lucide/vue";
import { computed, ref } from "vue";
import { type StudioAsset, studioImageSource } from "./creativeProjectModel";

const props = withDefaults(
  defineProps<{ entry: StudioAsset; iconSize: number; fit?: "contain" | "cover" }>(),
  { fit: "contain" },
);
const icons = { image: Image, svg: Image, html: Code2, json: Braces, video: Video, file: FileText };
const source = computed(() => studioImageSource(props.entry));
const failedSource = ref<string>();
</script>

<template>
  <span
    class="grid min-w-0 place-items-center overflow-hidden rounded-lg text-accent"
    aria-hidden="true"
  >
    <img
      v-if="source && source !== failedSource"
      :src="source"
      alt=""
      loading="lazy"
      decoding="async"
      class="h-full min-h-0 w-full"
      :class="fit === 'cover' ? 'object-cover p-0.5' : 'object-contain p-1.5'"
      @error="failedSource = source"
    >
    <component v-else :is="icons[entry.artifact.kind]" :size="iconSize" />
  </span>
</template>

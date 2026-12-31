<script setup lang="ts">
import { caseImageUrl, type ReferenceCase } from "@shared/reference-cases";
import { ref } from "vue";
import ButtonDragAdjustExample from "@/components/lab/ButtonDragAdjustExample.vue";
import NodeLinkTreeExample from "@/components/lab/NodeLinkTreeExample.vue";
import CaseAutomationExample from "./CaseAutomationExample.vue";
import CaseLayoutExample from "./CaseLayoutExample.vue";

const props = defineProps<{ item: ReferenceCase }>();
const imageIndex = ref(0);
const errors = ref(new Set<string>());
const demos = {
  layout: CaseLayoutExample,
  automation: CaseAutomationExample,
  "button-drag": ButtonDragAdjustExample,
  "node-link": NodeLinkTreeExample,
};
const recordError = (path: string) => {
  errors.value = new Set([...errors.value, path]);
};
</script>
<template>
  <section class="render-shell" aria-label="案例效果预览">
    <header>
      <strong>效果预览</strong
      ><span>{{
        item.render.kind === "images"
          ? "原始参考 / 实际作品"
          : item.render.demo === "layout"
            ? "交互示例 · 模拟数据"
            : "实际组件 · 模拟数据"
      }}</span>
    </header>
    <template v-if="item.render.kind === 'images'">
      <div class="image-preview">
        <template v-if="item.render.images[imageIndex]">
          <img
            v-if="!errors.has(item.render.images[imageIndex]!.path)"
            :src="caseImageUrl(item.render.images[imageIndex]!)"
            :alt="item.render.images[imageIndex]!.alt"
            @error="recordError(item.render.images[imageIndex]!.path)"
          >
          <p v-else>本地素材不可读，请检查原始登记资源。</p>
        </template>
      </div>
      <div class="image-options">
        <button
          type="button"
          v-for="(img, i) in item.render.images"
          :key="img.path"
          :aria-pressed="imageIndex === i"
          @click="imageIndex = i"
        >
          <img :src="caseImageUrl(img)" alt="" loading="lazy"><span>{{ img.alt }}</span>
        </button>
      </div>
    </template>
    <div v-else :class="['demo-preview', item.render.demo]" :key="item.id">
      <component :is="demos[item.render.demo]" />
    </div>
  </section>
</template>
<style scoped>
.render-shell {
  overflow: hidden;
  border: 1px solid var(--color-line);
  border-radius: 13px;
  min-width: 0;
  background: var(--color-surface);
}
.render-shell > header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-line);
  font-size: 12px;
}
.render-shell > header span {
  color: var(--color-ink-soft);
  font-size: 11px;
}
.demo-preview {
  min-width: 0;
  background: var(--color-paper);
}
.demo-preview.node-link {
  height: 360px;
  display: flex;
  padding: 8px;
}
.demo-preview.automation {
  height: 360px;
}
.image-preview {
  display: grid;
  place-items: center;
  background: var(--color-paper);
  min-height: 170px;
  max-height: 420px;
  padding: 8px;
}
.image-preview > img {
  max-width: 100%;
  max-height: 400px;
  object-fit: contain;
}
.image-preview > p {
  font-size: 12px;
  color: var(--color-ink-soft);
}
.image-options {
  display: flex;
  gap: 8px;
  padding: 8px;
  overflow: auto;
}
.image-options button {
  width: 100px;
  flex: none;
  border: 1px solid var(--color-line);
  border-radius: 7px;
  overflow: hidden;
  font-size: 10px;
}
.image-options button[aria-pressed="true"] {
  border-color: var(--color-accent);
}
.image-options img {
  height: 60px;
  width: 100%;
  object-fit: contain;
  background: var(--color-paper);
}
.image-options span {
  display: block;
  padding: 4px;
}
</style>

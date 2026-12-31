<script setup lang="ts">
import { Image, LoaderCircle, ScanSearch } from "@lucide/vue";
import { computed, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";

const state = ref<"empty" | "searching" | "results">("results");
const labels = { empty: "未导入图片", searching: "搜索候选中", results: "候选已就绪" };
const status = computed(() => labels[state.value]);
</script>
<template>
  <section class="demo-layout" aria-label="固定布局交互示例">
    <div class="demo-controls">
      <AppButton
        v-for="key in ['empty', 'searching', 'results'] as const"
        :key="key"
        size="sm"
        :variant="state === key ? 'primary' : 'ghost'"
        @click="state = key"
        >{{
          labels[key]
        }}</AppButton
      >
    </div>
    <div class="demo-body">
      <div class="demo-main">
        <div v-if="state === 'empty'" class="demo-placeholder"><Image :size="30" />等待图片</div>
        <div v-else-if="state === 'searching'" class="demo-placeholder">
          <LoaderCircle :size="30" />分析中
        </div>
        <svg v-else viewBox="0 0 300 210" role="img" aria-label="示例图像" class="demo-art">
          <rect width="300" height="210" fill="#526b84" />
          <circle cx="224" cy="56" r="26" fill="#e9c382" />
          <path d="M0 150 88 52 174 143 218 98 300 157V210H0Z" fill="#33495a" />
          <path d="M0 172 79 136 155 180 238 146 300 174v36H0z" fill="#698a84" />
        </svg>
      </div>
      <div class="demo-side">
        <div>
          <ScanSearch :size="15" /> 搜索参数
          <p>比例 · 默认预设</p>
        </div>
        <div>
          候选结果
          <p v-if="state !== 'results'">{{ status }}</p>
          <div v-else class="demo-candidates"><span v-for="n in 4" :key="n">#{{ n }}</span></div>
        </div>
        <div>
          精修
          <p>{{ state === "results" ? "选择候选进行调整" : "等待候选" }}</p>
        </div>
      </div>
    </div>
  </section>
</template>
<style scoped>
.demo-layout {
  padding: 10px;
  display: grid;
  grid-template-rows: auto minmax(200px, 1fr);
  height: 100%;
  min-height: 0;
  gap: 9px;
  min-width: 0;
}
.demo-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.demo-body {
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(110px, 32%);
  gap: 7px;
  min-width: 0;
}
.demo-main {
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 8px;
  background: #26323e;
}
.demo-art {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.demo-placeholder {
  display: grid;
  justify-items: center;
  gap: 10px;
  color: #c0c6ce;
  font-size: 12px;
}
.demo-side {
  display: grid;
  grid-template-rows: repeat(3, minmax(0, 1fr));
  gap: 6px;
  overflow: auto;
}
.demo-side > div {
  border: 1px solid var(--color-line);
  border-radius: 7px;
  padding: 8px;
  overflow: auto;
  font-size: 11px;
}
.demo-side svg {
  display: inline-block;
  vertical-align: middle;
}
.demo-side p {
  color: var(--color-ink-soft);
  margin-top: 5px;
}
.demo-candidates {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3px;
  margin-top: 5px;
}
.demo-candidates span {
  background: var(--color-paper);
  text-align: center;
  border-radius: 3px;
  padding: 3px;
}
</style>

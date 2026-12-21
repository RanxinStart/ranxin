<script setup lang="ts">
import AppButton from "@/components/base/AppButton.vue";
import { usePreference } from "@/lib/desktopPreferences";
import SettingsToggle from "./SettingsToggle.vue";

const tree = usePreference("ranxin:v5:git:tree", true);
const split = usePreference("ranxin:v5:git:split", false);
const grid = usePreference("ranxin:v5:overview:grid", false);
const densities = [
  { value: "36", label: "紧凑" },
  { value: "44", label: "标准" },
  { value: "56", label: "宽松" },
];
const density = usePreference("ranxin:v5:services:density", "44");
const sort = usePreference<"updatedAt" | "createdAt">("ranxin:v5:studio:sort:1", "updatedAt");
const toggles = [
  { label: "树状文件展示", note: "按目录组织 Git 变更文件。", state: tree },
  { label: "差异分栏", note: "并排显示修改前后的内容。", state: split },
];
</script>
<template>
  <div class="space-y-5">
    <header>
      <h2 class="text-xl font-semibold tracking-tight">应用显示</h2>
      <p class="mt-1 text-xs text-ink-soft">统一管理内置应用的展示偏好。</p>
    </header>
    <section aria-label="Git 变更">
      <h3 class="mb-2 pl-1 text-xs font-semibold text-ink-soft">Git 变更</h3>
      <div class="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        <div
          v-for="item in toggles"
          :key="item.label"
          class="flex items-center justify-between gap-3 p-3.5"
        >
          <div>
            <h4 class="text-sm font-medium">{{ item.label }}</h4>
            <p class="mt-0.5 text-xs text-ink-soft">{{ item.note }}</p>
          </div>
          <SettingsToggle v-model="item.state.value" :label="item.label" />
        </div>
      </div>
    </section>
    <section aria-label="项目与创作">
      <h3 class="mb-2 pl-1 text-xs font-semibold text-ink-soft">项目与创作</h3>
      <div class="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        <div class="flex items-center justify-between gap-3 p-3.5">
          <div>
            <h4 class="text-sm font-medium">项目总览</h4>
            <p class="mt-0.5 text-xs text-ink-soft">默认使用网格视图。</p>
          </div>
          <SettingsToggle v-model="grid" label="项目总览网格视图" />
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div>
            <h4 class="text-sm font-medium">创作空间排序</h4>
            <p class="mt-0.5 text-xs text-ink-soft">较新的作品优先展示。</p>
          </div>
          <div class="flex gap-0.5 rounded-lg bg-paper p-0.5">
            <AppButton
              size="sm"
              variant="segment"
              :aria-pressed="sort === 'updatedAt'"
              @click="sort = 'updatedAt'"
              >最近修改</AppButton
            >
            <AppButton
              size="sm"
              variant="segment"
              :aria-pressed="sort === 'createdAt'"
              @click="sort = 'createdAt'"
              >最近创建</AppButton
            >
          </div>
        </div>
      </div>
    </section>
    <section aria-label="本地服务">
      <h3 class="mb-2 pl-1 text-xs font-semibold text-ink-soft">本地服务</h3>
      <div
        class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3.5"
      >
        <div>
          <h4 class="text-sm font-medium">列表密度</h4>
          <p class="mt-0.5 text-xs text-ink-soft">调整服务列表的行高。</p>
        </div>
        <div class="flex gap-0.5 rounded-lg bg-paper p-0.5">
          <AppButton
            v-for="item in densities"
            :key="item.value"
            size="sm"
            variant="segment"
            :aria-pressed="density === item.value"
            @click="density = item.value"
            >{{
              item.label
            }}</AppButton
          >
        </div>
      </div>
    </section>
    <p class="px-1 text-xs text-ink-soft">更改自动保存，应用内快捷入口仍可使用。</p>
  </div>
</template>

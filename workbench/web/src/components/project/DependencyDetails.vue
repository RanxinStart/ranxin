<script setup lang="ts">
import type { DependencyProject, DependencyUse } from "@shared/dependency-overview";
import CopyInstruction from "./CopyInstruction.vue";

defineProps<{
  rows: (DependencyUse & Pick<DependencyProject, "path" | "scope" | "lockFile">)[];
  locked: string[];
  instruction: string;
}>();

const sectionLabels: Record<DependencyUse["section"], string> = {
  dependencies: "运行依赖",
  devDependencies: "开发依赖",
  optionalDependencies: "可选依赖",
  peerDependencies: "对等依赖",
  buildDependencies: "构建依赖",
  transitive: "传递依赖",
};
</script>

<template>
  <div class="dependency-details space-y-3">
    <p v-if="locked.length" class="text-xs text-ink-soft">锁定版本 {{ locked.join(" / ") }}</p>
    <div class="space-y-2">
      <div
        v-for="row in rows"
        :key="row.path + row.section + row.specifier + row.locked"
        class="rounded-xl bg-paper p-2.5 text-xs"
      >
        <p class="break-all font-medium text-ink">{{ row.path }}</p>
        <p class="mt-1 text-ink-soft">
          {{ sectionLabels[row.section] }}
          <template v-if="row.scope === 'standalone'"> · {{ row.lockFile || "无锁文件" }}</template>
        </p>
        <p v-if="row.section !== 'transitive'" class="mt-1 break-all text-accent">
          <code>{{ row.specifier }} → {{ row.requirement || "未解析" }}</code>
        </p>
        <p class="mt-1 break-all text-ink-soft">锁定 {{ row.locked || "未读取" }}</p>
        <details v-if="row.parents?.length" class="mt-2 text-ink-soft">
          <summary class="cursor-pointer">引入方 · {{ row.parents.length }}</summary>
          <p v-for="parent in row.parents" :key="parent" class="mt-1 break-all">{{ parent }}</p>
        </details>
      </div>
    </div>
    <CopyInstruction
      label="复制此依赖指令"
      :instruction="instruction"
      :include-desktop-endpoint="false"
    />
  </div>
</template>

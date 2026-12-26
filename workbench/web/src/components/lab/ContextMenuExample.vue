<script setup lang="ts">
import { Archive, Copy, Eye, FileText } from "@lucide/vue";
import { ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import type { ContextAction } from "@/components/base/contextMenu";

const result = ref("尚未选择操作");
const items: ContextAction[] = [
  {
    id: "demo-preview",
    label: "预览示例",
    icon: Eye,
    select: () => {
      result.value = "预览示例（演示）";
    },
  },
  {
    id: "demo-copy",
    label: "复制相对路径",
    icon: Copy,
    select: () => {
      result.value = "复制相对路径（演示，不写入剪贴板）";
    },
  },
  {
    id: "demo-archive",
    label: "移至归档…",
    icon: Archive,
    disabled: true,
    danger: true,
    separatorBefore: true,
    select: () => {},
  },
];
</script>

<template>
  <div class="flex flex-col items-start gap-3 p-4 text-sm">
    <p class="text-ink-soft">试试右键示例文件，或聚焦后按 Shift + F10。用方向键选择，Esc 关闭。</p>
    <AppContextMenu label="示例文件操作" :items="items">
      <AppButton variant="secondary" data-context-demo-trigger>
        <FileText :size="15" />示例文件.txt
      </AppButton>
    </AppContextMenu>
    <p role="status" data-context-demo-result>{{ result }}</p>
    <input
      type="text"
      aria-label="保留原生右键的示例输入框"
      class="field max-w-full"
      placeholder="这里保留输入框原生菜单"
    >
  </div>
</template>

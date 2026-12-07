<script setup lang="ts">
import { ClipboardPaste, Images } from "@lucide/vue";
import { computed, onMounted, onUnmounted, ref } from "vue";
import ClipboardImagePanel from "@/components/dockPanels/ClipboardImagePanel.vue";
import ReferenceImagePanel from "@/components/dockPanels/ReferenceImagePanel.vue";
import { useClipboardTray } from "@/composables/useClipboardTray";

/**
 * 快捷剪切板 —— 从旧版右侧工具坞迁移而来。
 * 复用现有的剪切板图片暂存盘与参考图库面板，共享同一份模块级单例数据，
 * 因此和其它工具里的图片上传区拖拽出库行为完全一致。
 */
const { items, startPasteListener, stopPasteListener } = useClipboardTray();

type TabId = "clipboard" | "reference";
const tabs = [
  { id: "clipboard" as const, label: "剪切板", icon: ClipboardPaste },
  { id: "reference" as const, label: "参考图库", icon: Images },
];
const active = ref<TabId>("clipboard");
const referenceCount = ref(0);
const activePanel = computed(() =>
  active.value === "clipboard" ? ClipboardImagePanel : ReferenceImagePanel,
);

// 桌面首页不再挂载旧工具坞，这里自行启动全局粘贴监听（单例内部幂等）
onMounted(startPasteListener);
onUnmounted(stopPasteListener);
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-slate-50 text-slate-800">
    <!-- iOS 分段控件 -->
    <div class="shrink-0 px-4 pb-3 pt-4">
      <div class="flex gap-1 rounded-xl bg-slate-200/70 p-1">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          class="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-all"
          :class="
            active === tab.id
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          "
          @click="active = tab.id"
        >
          <component :is="tab.icon" class="h-4 w-4" :stroke-width="2.2" />
          {{ tab.label }}
          <span
            v-if="
              (tab.id === 'clipboard' && items.length) || (tab.id === 'reference' && referenceCount)
            "
            class="min-w-[18px] rounded-full bg-sky-500 px-1 text-[10px] font-semibold leading-5 text-white"
          >
            {{ tab.id === "clipboard" ? items.length : referenceCount }}
          </span>
        </button>
      </div>
    </div>

    <!-- 面板内容：旧面板按 288px 工具坞设计，这里限宽并保持明确高度，避免宽窗口下 flex 布局被撑开 -->
    <div class="min-h-0 flex-1 overflow-hidden bg-white">
      <div class="mx-auto h-full w-full max-w-[560px]">
        <component :is="activePanel" @count-change="referenceCount = $event" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ChevronLeft, ChevronRight, ClipboardPaste, Images } from "@lucide/vue";
import type { Component } from "vue";
import { computed, markRaw, onMounted, onUnmounted, ref } from "vue";
import { useClipboardTray } from "@/composables/useClipboardTray";
import ClipboardImagePanel from "./dockPanels/ClipboardImagePanel.vue";
import ReferenceImagePanel from "./dockPanels/ReferenceImagePanel.vue";

/**
 * 通用便捷工具坞
 * - 右侧浮动，默认收起为侧边按钮（带角标）
 * - 展开后顶部 tab 切换不同面板，方便后续迭代其他便捷工具
 * - z-index 高于业务弹窗（z-50），确保从浮窗拖拽到任意弹窗上传区都可达
 */
const { items, startPasteListener, stopPasteListener } = useClipboardTray();

// 参考图库计数（由面板组件加载/增删时更新，用于收起态角标）
const referenceImageCount = ref(0);

// ===== 面板注册：后续新增便捷工具只需往这里加一项 =====
interface DockPanel {
  id: string;
  label: string;
  icon: Component;
  component: Component;
  /** 角标计数器（可选），返回数字用于在收起按钮上显示 */
  badge?: () => number;
}

const panels: DockPanel[] = [
  {
    id: "clipboard-image",
    label: "剪切板",
    icon: ClipboardPaste,
    component: markRaw(ClipboardImagePanel),
    badge: () => items.value.length,
  },
  {
    id: "reference-image",
    label: "参考图库",
    icon: Images,
    component: markRaw(ReferenceImagePanel),
    badge: () => referenceImageCount.value,
  },
];

const activePanelId = ref<string>(panels[0].id);
const activePanel = computed(() => panels.find((p) => p.id === activePanelId.value) || panels[0]);

// 收起/展开状态
const expanded = ref(false);

// 收起按钮上的合计角标
const totalBadge = computed(() => panels.reduce((sum, p) => sum + (p.badge?.() ?? 0), 0));

onMounted(() => {
  startPasteListener();
});
onUnmounted(() => {
  stopPasteListener();
});

/** 面板组件通过 emit 通知数量变化，更新收起态角标 */
function onCountChange(count: number) {
  referenceImageCount.value = count;
}
</script>

<template>
  <!-- 外层只负责定位（居中靠右），内层再做滑入滑出动画，避免 transform 冲突 -->
  <div class="fixed top-1/2 right-0 z-[60] select-none" style="transform: translateY(-50%);">
    <!-- 展开面板 -->
    <transition name="dock-slide">
      <div
        v-if="expanded"
        class="w-72 h-[60vh] max-h-[560px] bg-[rgba(253,250,244,0.94)] backdrop-blur-xl rounded-none shadow-dialog border border-r-0 border-gold-line flex flex-col overflow-hidden"
      >
        <!-- 顶部 tab + 收起 -->
        <div class="shrink-0 flex items-center border-b border-gold-line">
          <div class="flex-1 flex">
            <button
              v-for="p in panels"
              :key="p.id"
              type="button"
              @click="activePanelId = p.id"
              class="flex-1 flex items-center justify-center gap-1.5 px-2 py-3 text-xs font-semibold transition-colors relative"
              :class="activePanelId === p.id ? 'text-gold' : 'text-ink-mute hover:text-ink-dim'"
            >
              <component :is="p.icon" class="w-3.5 h-3.5" />
              {{ p.label }}
              <span
                v-if="p.badge && p.badge() > 0"
                class="ml-0.5 min-w-[16px] h-4 px-1 text-[9px] font-bold rounded-full flex items-center justify-center"
                :class="activePanelId === p.id ? 'bg-gold text-white' : 'bg-ink/10 text-ink-dim'"
              >
                {{ p.badge() }}
              </span>
              <span
                v-if="activePanelId === p.id"
                class="absolute bottom-0 left-2 right-2 h-0.5 bg-gold"
              />
            </button>
          </div>
          <button
            type="button"
            @click="expanded = false"
            class="shrink-0 px-2.5 h-full text-ink-mute hover:text-ink-dim hover:bg-ink/5 transition-colors"
            title="收起"
          >
            <ChevronRight class="w-4 h-4" />
          </button>
        </div>

        <!-- 面板内容 -->
        <div class="flex-1 min-h-0 overflow-hidden">
          <component :is="activePanel.component" @count-change="onCountChange" />
        </div>
      </div>
    </transition>

    <!-- 收起态：侧边竖条按钮 -->
    <button
      v-if="!expanded"
      type="button"
      @click="expanded = true"
      class="group bg-[rgba(253,250,244,0.92)] backdrop-blur-xl border border-r-0 border-gold-line rounded-none shadow-glass hover:shadow-dialog transition-all py-4 px-2 flex flex-col items-center gap-2"
      title="便捷工具坞"
    >
      <span class="relative">
        <component :is="activePanel.icon" class="w-5 h-5 text-gold" />
        <span
          v-if="totalBadge > 0"
          class="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 text-[9px] font-bold rounded-full bg-red-500 text-white flex items-center justify-center"
        >
          {{ totalBadge }}
        </span>
      </span>
      <span class="text-[10px] font-semibold text-ink-dim tracking-wider writing-mode-vertical"
        >工具坞</span
      >
      <ChevronLeft class="w-3.5 h-3.5 text-ink-mute group-hover:text-gold transition-colors" />
    </button>
  </div>
</template>

<style scoped>
/* 仅做水平滑入滑出，竖直居中由外层定位保证，避免 transform 叠加冲突 */
.dock-slide-enter-active,
.dock-slide-leave-active {
  transition:
    transform 0.25s ease,
    opacity 0.25s ease;
}
.dock-slide-enter-from,
.dock-slide-leave-to {
  transform: translateX(100%);
  opacity: 0;
}

.writing-mode-vertical {
  writing-mode: vertical-rl;
  text-orientation: upright;
}
</style>

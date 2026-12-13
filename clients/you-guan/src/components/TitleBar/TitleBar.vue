<script setup lang="ts">
import { getCurrentWindow } from "@tauri-apps/api/window";
import { IosRemove, IosCrop, IosSquare, IosClose } from "@vicons/ionicons4";

const appWindow = getCurrentWindow();
const isMaximized = ref(false);

// 监听窗口最大化状态
const checkMaximized = async () => {
  isMaximized.value = await appWindow.isMaximized();
};

// 窗口控制函数
const handleMinimize = () => appWindow.minimize();
const handleToggleMaximize = async () => {
  await appWindow.toggleMaximize();
  await checkMaximized();
};
const handleClose = () => appWindow.close();

// 初始化时检查最大化状态
onMounted(() => {
  checkMaximized();
  window.addEventListener("resize", checkMaximized);
});

onUnmounted(() => {
  window.removeEventListener("resize", checkMaximized);
});
</script>

<template>
  <header
    class="title-bar flex items-center justify-between select-none relative overflow-hidden"
    style="height: var(--title-bar-height); z-index: 10000"
    data-tauri-drag-region
  >
    <!-- 光晕效果背景 -->
    <div class="absolute inset-0 pointer-events-none">
      <div class="glow-orb glow-orb-1"></div>
      <div class="glow-orb glow-orb-2"></div>
    </div>

    <!-- 左侧：装饰符号 + 应用标题 -->
    <div class="flex items-center gap-3 pl-4 pointer-events-none relative z-10">
      <span class="text-[10px] text-[var(--theme-color)] opacity-60">◆</span>
      <span class="title-text text-[13px] font-medium tracking-wider">YouGuan</span>
      <span class="text-[10px] text-[var(--theme-color)] opacity-60">◆</span>
    </div>

    <!-- 右侧：窗口控制按钮 -->
    <div class="flex items-center h-full relative z-10">
      <!-- 最小化 -->
      <button
        class="title-bar-btn h-full w-[46px] flex items-center justify-center"
        @click="handleMinimize"
      >
        <div class="btn-icon">
          <RIcon :icon="IosRemove" :size="14" />
        </div>
      </button>

      <!-- 最大化/还原 -->
      <button
        class="title-bar-btn h-full w-[46px] flex items-center justify-center"
        @click="handleToggleMaximize"
      >
        <div class="btn-icon">
          <RIcon :icon="isMaximized ? IosCrop : IosSquare" :size="12" />
        </div>
      </button>

      <!-- 关闭 -->
      <button
        class="title-bar-btn title-bar-btn-close h-full w-[46px] flex items-center justify-center"
        @click="handleClose"
      >
        <div class="btn-icon btn-icon-close">
          <RIcon :icon="IosClose" :size="16" />
        </div>
      </button>
    </div>
  </header>
</template>

<style lang="scss" scoped>
.title-bar {
  background: var(--color-bg-deep);
  border-bottom: 1px solid transparent;
  border-image: linear-gradient(
    90deg,
    transparent 0%,
    rgba(255, 107, 157, 0.3) 20%,
    rgba(200, 80, 192, 0.5) 50%,
    rgba(255, 107, 157, 0.3) 80%,
    transparent 100%
  ) 1;
}

/* 光晕效果 */
.glow-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(20px);
  opacity: 0.15;
  animation: float 8s ease-in-out infinite;
}

.glow-orb-1 {
  width: 100px;
  height: 30px;
  background: var(--theme-color);
  top: -10px;
  left: 30%;
  animation-delay: 0s;
}

.glow-orb-2 {
  width: 80px;
  height: 25px;
  background: var(--theme-color-secondary);
  top: -5px;
  right: 20%;
  animation-delay: -4s;
}

@keyframes float {
  0%,
  100% {
    transform: translateX(0) translateY(0);
    opacity: 0.15;
  }
  50% {
    transform: translateX(20px) translateY(2px);
    opacity: 0.25;
  }
}

/* 标题文字 */
.title-text {
  background: linear-gradient(
    135deg,
    var(--text-color) 0%,
    var(--color-primary) 100%
  );
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  font-family: "Segoe UI", system-ui, sans-serif;
  letter-spacing: 0.15em;
}

/* 按钮基础样式 */
.title-bar-btn {
  background: transparent;
  border: none;
  outline: none;
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.05);
  }

  &:active {
    background: rgba(255, 255, 255, 0.08);
  }
}

.btn-icon {
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  color: var(--text-color-2);
  transition: all 0.2s ease;

  .title-bar-btn:hover & {
    color: var(--text-color);
    background: rgba(255, 255, 255, 0.1);
  }
}

/* 关闭按钮特殊样式 */
.title-bar-btn-close {
  &:hover {
    background: rgba(232, 17, 35, 0.8);
  }

  &:hover .btn-icon-close {
    color: var(--color-text-white);
    background: transparent;
  }
}
</style>

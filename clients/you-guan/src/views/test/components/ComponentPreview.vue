<script setup lang="ts">
import RIcon from "@/components/RIcon/RIcon.vue";
import Image from "@/components/Image/Image.vue";
import LoadingContainer from "@/components/LoadingContainer/LoadingContainer.vue";
import {
  IosSettings,
  IosBulb,
  IosSnow,
  IosClose,
  MdApps,
  LogoGameControllerB,
} from "@vicons/ionicons4";

const icons = [
  { comp: IosSettings, name: "IosSettings" },
  { comp: IosBulb, name: "IosBulb" },
  { comp: IosSnow, name: "IosSnow" },
  { comp: IosClose, name: "IosClose" },
  { comp: MdApps, name: "MdApps" },
  { comp: LogoGameControllerB, name: "LogoGameControllerB" },
];

// Image 异步加载的本地资源 URL（模板中无法访问全局 URL 构造器）
const defaultCoverUrl = new URL("@/assets/images/default_cover.png", import.meta.url).href;

// LoadingContainer 演示
const loading = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;

function triggerLoading() {
  if (timer) clearTimeout(timer);
  loading.value = true;
  timer = setTimeout(() => {
    loading.value = false;
  }, 3000);
}

// 复用样式：预览卡片 + 标题
const tailwindStyle = {
  sectionTitle: 'text-sm font-semibold text-[var(--color-primary-light)] mb-3 flex items-center gap-2',
  previewCard: 'p-4 rounded-md border border-[var(--color-border-purple-2)] bg-[var(--color-bg-panel)]',
  iconCell: 'flex flex-col items-center gap-1.5 p-3 rounded-md hover:bg-[var(--color-bg-pink)] transition-colors',
} as const;
</script>

<template>
  <div class="space-y-6">
    <!-- RIcon 图标预览 -->
    <div>
      <div :class="tailwindStyle.sectionTitle">
        <span class="text-[var(--color-primary)]">◆</span>
        RIcon 图标
      </div>
      <div :class="tailwindStyle.previewCard">
        <div class="grid grid-cols-6 gap-2">
          <div
            v-for="icon in icons"
            :key="icon.name"
            :class="tailwindStyle.iconCell"
          >
            <RIcon :icon="icon.comp" :size="24" />
            <span class="text-[10px] text-[var(--color-text-2)]">{{ icon.name }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Image 组件预览 -->
    <div>
      <div :class="tailwindStyle.sectionTitle">
        <span class="text-[var(--color-primary)]">◆</span>
        Image 组件
      </div>
      <div :class="tailwindStyle.previewCard">
        <div class="grid grid-cols-2 gap-4">
          <div>
            <div class="text-xs text-[var(--color-text-2)] mb-2">默认封面（defaultSrc）</div>
            <div class="w-full h-[120px] rounded-md overflow-hidden border border-[var(--color-border-purple-3)]">
              <Image default-src="https://via.placeholder.com/300x120" />
            </div>
          </div>
          <div>
            <div class="text-xs text-[var(--color-text-2)] mb-2">异步加载（Promise src）</div>
            <div class="w-full h-[120px] rounded-md overflow-hidden border border-[var(--color-border-purple-3)]">
              <Image :src="defaultCoverUrl" />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- LoadingContainer 预览 -->
    <div>
      <div :class="tailwindStyle.sectionTitle">
        <span class="text-[var(--color-primary)]">◆</span>
        LoadingContainer
      </div>
      <div :class="tailwindStyle.previewCard">
        <button
          class="px-3 py-1.5 rounded-md border border-[var(--color-border-pink)] text-xs text-[var(--color-primary-light)] hover:bg-[var(--color-bg-pink)] transition-colors mb-3"
          @click="triggerLoading"
        >
          触发 3 秒加载动画
        </button>
        <div class="w-full h-[150px] rounded-md overflow-hidden border border-[var(--color-border-purple-3)] relative">
          <LoadingContainer :loading="loading">
            <div class="w-full h-full flex items-center justify-center text-sm text-[var(--color-text-2)]">
              内容区域
            </div>
          </LoadingContainer>
        </div>
      </div>
    </div>
  </div>
</template>

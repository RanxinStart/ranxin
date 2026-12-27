<script setup lang="ts">
import {
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartVertical,
  Check,
  Monitor,
  Moon,
  Sun,
} from "@lucide/vue";
import { desktopPortraitIds } from "@shared/preferences";
import AppButton from "@/components/base/AppButton.vue";
import {
  type DesktopPosition,
  desktopPositions,
  normalizeDesktopPosition,
} from "@/lib/desktopPosition";
import { usePreference } from "@/lib/desktopPreferences";
import { portraits, useDesktopPortrait } from "./desktopPortraits";
import SettingsToggle from "./SettingsToggle.vue";

const theme = usePreference<"light" | "dark" | "auto">("ranxin:theme", "auto");
const position = usePreference<DesktopPosition>("ranxin:v5:desktop:position:1", "center", {
  serializer: { read: normalizeDesktopPosition, write: (value) => value },
});
const art = usePreference("ranxin:v5:desktop:illustration", true);
const portrait = useDesktopPortrait();
const themes = [
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
  { value: "auto", label: "跟随系统", icon: Monitor },
] as const;
const positionIcons = {
  top: AlignStartVertical,
  center: AlignCenterVertical,
  bottom: AlignEndVertical,
};
</script>
<template>
  <div class="space-y-5">
    <header>
      <h2 class="text-xl font-semibold tracking-tight">外观与桌面</h2>
      <p class="mt-1 text-xs text-ink-soft">个性化工作台的显示和布局。</p>
    </header>
    <section aria-label="外观主题">
      <h3 class="mb-2 pl-1 text-xs font-semibold text-ink-soft">外观主题</h3>
      <div class="grid grid-cols-3 gap-2 rounded-xl border border-line bg-surface p-3">
        <button
          v-for="item in themes"
          :key="item.value"
          type="button"
          :aria-pressed="theme === item.value"
          class="flex min-w-0 flex-col items-center gap-2 rounded-lg border p-2 text-xs font-medium transition-colors"
          :class="
            theme === item.value
              ? 'border-accent bg-accent-soft/45 text-accent'
              : 'border-transparent text-ink-soft hover:bg-paper'
          "
          @click="theme = item.value"
        >
          <span
            aria-hidden="true"
            class="relative block aspect-[1.65] w-full max-w-28 overflow-hidden rounded-md border border-line"
            :class="
              item.value === 'light'
                ? 'bg-[#f3f5f9]'
                : item.value === 'dark'
                  ? 'bg-[#182233]'
                  : 'bg-[linear-gradient(135deg,#f3f5f9_50%,#182233_50%)]'
            "
          >
            <span class="absolute inset-x-2 top-2 flex gap-1"
              ><span class="size-1 rounded-full bg-[#dd7778]" />
              <span class="size-1 rounded-full bg-[#e4b45d]" />
              <span class="size-1 rounded-full bg-[#73b889]" /></span
            >
            <span class="absolute bottom-2 left-2 top-5 w-1/4 rounded-sm bg-[#a4afc1]/55" />
            <span
              class="absolute inset-y-5 right-2 left-[42%] rounded-sm border border-[#a4afc1]/40 bg-[#a4afc1]/20"
            />
          </span>
          <span class="flex items-center gap-1"
            ><component :is="item.icon" :size="13" aria-hidden="true" />{{ item.label }}</span
          >
        </button>
      </div>
    </section>
    <section aria-label="桌面布局">
      <h3 class="mb-2 pl-1 text-xs font-semibold text-ink-soft">桌面布局</h3>
      <div class="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        <div class="flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div>
            <h4 class="text-sm font-medium">操作区位置</h4>
            <p class="mt-0.5 text-xs text-ink-soft">调整桌面左侧操作区的垂直位置。</p>
          </div>
          <div class="flex gap-0.5 rounded-lg bg-paper p-0.5">
            <AppButton
              v-for="item in desktopPositions"
              :key="item.value"
              size="sm"
              variant="segment"
              :aria-pressed="position === item.value"
              @click="position = item.value"
            >
              <component :is="positionIcons[item.value]" :size="14" aria-hidden="true" />
              {{ item.label }}
            </AppButton>
          </div>
        </div>
        <div class="flex items-center justify-between gap-3 p-3.5">
          <div>
            <h4 class="text-sm font-medium">桌面插画</h4>
            <p class="mt-0.5 text-xs text-ink-soft">显示看板角色和桌面装饰。</p>
          </div>
          <SettingsToggle v-model="art" label="桌面插画" />
        </div>
        <fieldset v-if="art" aria-label="选择桌面立绘" class="flex min-w-0 flex-wrap gap-2 p-3">
          <button
            v-for="id in desktopPortraitIds"
            :key="id"
            type="button"
            :aria-pressed="portrait === id"
            class="relative flex min-w-[min(8rem,100%)] max-w-sm flex-1 flex-col items-center overflow-hidden rounded-lg border text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent"
            :class="
              portrait === id
                ? 'border-accent bg-accent-soft/45 text-accent'
                : 'border-line text-ink-soft hover:bg-paper'
            "
            @click="portrait = id"
          >
            <span
              class="relative block h-20 w-full overflow-hidden bg-linear-to-br from-indigo-100 to-rose-50 dark:from-slate-700 dark:to-indigo-950"
            >
              <img
                :src="portraits[id].src"
                alt=""
                draggable="false"
                class="absolute top-1 left-1/2 h-44 max-w-none"
                :style="{ transform: `translateX(-${portraits[id].focus})` }"
              >
            </span>
            <span class="py-2">{{ portraits[id].label }}</span>
            <span
              v-if="portrait === id"
              class="absolute top-2 right-2 rounded-full bg-accent p-1 text-paper"
            >
              <Check :size="12" :stroke-width="3" aria-hidden="true" />
            </span>
          </button>
        </fieldset>
      </div>
    </section>
    <p class="px-1 text-xs text-ink-soft">更改自动保存，并立即应用到工作台。</p>
  </div>
</template>

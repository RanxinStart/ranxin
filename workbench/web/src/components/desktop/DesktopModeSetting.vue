<script setup lang="ts">
import { Boxes, Zap } from "@lucide/vue";
import type { DesktopMode, DesktopModeState } from "@shared/desktop-mode-types";
import { computed, onMounted, ref } from "vue";
import { client, errorMessage } from "@/api";
import AppButton from "@/components/base/AppButton.vue";

const state = ref<DesktopModeState | null>(null);
const busy = ref(false);
const error = ref("");
const pending = computed(() => state.value && state.value.selected !== state.value.running);
const headers = { "x-ranxin-preferences": "1" };
const modes = [
  { value: "built", label: "构建模式", note: "运行已构建的前端文件。", icon: Boxes },
  { value: "live", label: "Live 热更新", note: "直接使用前端源码，自动更新。", icon: Zap },
] as const;

async function load() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    state.value = (
      await client.get<DesktopModeState>("/desktop/mode", { headers, timeout: 5000 })
    ).data;
  } catch {
    error.value = "运行模式设置尚不可用，请重开工作台后再试。";
  } finally {
    busy.value = false;
  }
}

async function select(mode: DesktopMode) {
  if (busy.value || !state.value || mode === state.value.selected) return;
  busy.value = true;
  error.value = "";
  try {
    state.value = (
      await client.patch<DesktopModeState>(
        "/desktop/mode",
        { mode },
        {
          headers,
          timeout: 5000,
        },
      )
    ).data;
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    busy.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <section aria-label="运行模式" data-desktop-mode>
    <h3 class="mb-2 pl-1 text-xs font-semibold text-ink-soft">启动方式</h3>
    <div class="space-y-3 rounded-xl border border-line bg-surface p-3.5">
      <div class="flex items-center justify-between gap-2">
        <h4 class="text-sm font-medium">运行模式</h4>
        <span
          v-if="state"
          class="flex items-center gap-1.5 rounded-full bg-accent-soft px-2 py-1 text-[11px] font-medium text-accent"
          ><span class="size-1.5 rounded-full bg-accent" />当前：{{
            state.running === "live" ? "Live" : "构建"
          }}</span
        >
      </div>
      <fieldset v-if="state" class="grid grid-cols-2 gap-2" aria-label="下次启动模式">
        <button
          v-for="item in modes"
          :key="item.value"
          type="button"
          :disabled="busy"
          :aria-pressed="state.selected === item.value"
          class="flex min-w-0 flex-col items-start gap-1.5 rounded-lg border p-3 text-left hover:bg-paper disabled:opacity-60"
          :class="state.selected === item.value ? 'border-accent bg-accent-soft/45' : 'border-line'"
          @click="select(item.value)"
        >
          <component :is="item.icon" :size="19" class="text-accent" aria-hidden="true" />
          <span class="text-xs font-semibold">{{ item.label }}</span
          ><span class="text-[11px] leading-4 text-ink-soft">{{ item.note }}</span>
        </button>
      </fieldset>
      <p
        v-if="pending"
        role="status"
        class="rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent"
      >
        已保存下次启动模式。保存当前工作后关闭并重新打开 workbench.exe 即可生效。
      </p>
      <p v-else-if="state" class="text-xs text-ink-soft">
        前端 Live 热更新无需重开。业务后端变更通过「刷新界面」按需更新；更换启动模式时才需重开。
      </p>
      <p v-if="!state && busy" class="text-xs text-ink-soft">正在读取运行模式…</p>
      <div v-if="error" class="flex items-center justify-between gap-2">
        <p role="status" class="text-xs text-ochre">{{ error }}</p>
        <AppButton size="sm" :disabled="busy" @click="load">重试</AppButton>
      </div>
    </div>
  </section>
</template>

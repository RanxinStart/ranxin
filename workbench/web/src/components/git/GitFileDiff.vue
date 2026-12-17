<script setup lang="ts">
import { ArrowLeft } from "@lucide/vue";
import { onMounted, ref } from "vue";
import type { Change } from "@/apiWorkspace";
import AppButton from "@/components/base/AppButton.vue";
import { usePreference } from "@/lib/desktopPreferences";
import SideBySide from "./SideBySide.vue";

defineProps<{
  change: Change;
  patch?: { lines: string[]; truncated: boolean };
  error: string;
  backLabel?: string;
}>();
const emit = defineEmits<{ close: [] }>();
const split = usePreference("ranxin:v5:git:split", false);
const back = ref<InstanceType<typeof AppButton>>();
onMounted(() => back.value?.focus());
</script>
<template>
  <section
    aria-label="文件差异"
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface"
  >
    <div
      class="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2"
    >
      <AppButton variant="secondary" ref="back" class="shrink-0" @click="emit('close')">
        <ArrowLeft :size="15" />{{ backLabel ?? "返回变更文件" }}
      </AppButton>
      <strong class="min-w-0 flex-1 truncate font-mono text-[13px]" :title="change.path">{{
        change.path
      }}</strong>
      <AppButton
        variant="secondary"
        v-if="patch"
        class="ml-auto hidden shrink-0 @min-[760px]/app:inline-flex"
        @click="split = !split"
      >
        {{ split ? "行内显示" : "并排显示" }}
      </AppButton>
    </div>
    <p v-if="change.binary" class="m-auto p-4 text-sm text-ink-soft">二进制文件不提供文本差异。</p>
    <p v-else-if="error" role="alert" class="overflow-auto break-all p-4 text-sm text-ochre">
      {{ error }}
    </p>
    <template v-else-if="patch">
      <SideBySide
        v-if="split"
        :lines="patch.lines"
        class="hidden min-h-0 flex-1 @min-[760px]/app:block"
      />
      <div
        class="min-h-0 flex-1 overflow-auto overscroll-contain py-2 font-mono text-xs leading-6"
        :class="{ '@min-[760px]/app:hidden': split }"
      >
        <div v-if="patch.lines.some(Boolean)" class="min-w-max">
          <div
            v-for="(line, i) in patch.lines"
            :key="i"
            class="whitespace-pre px-3"
            :class="
              line.startsWith('+')
                ? 'bg-emerald-500/10'
                : line.startsWith('-')
                  ? 'bg-red-500/10'
                  : line.startsWith('@@')
                    ? 'bg-accent-soft text-accent'
                    : ''
            "
          >
            {{ line || " " }}
          </div>
        </div>
        <p v-else class="p-3">当前比较范围没有文本差异。</p>
      </div>
      <p v-if="patch.truncated" class="shrink-0 border-t border-line p-3 text-xs">
        仅预览前 1200 行
      </p>
    </template>
    <p v-else role="status" class="m-auto text-sm text-ink-soft">正在读取差异…</p>
  </section>
</template>

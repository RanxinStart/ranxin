<script setup lang="ts">
import { ArrowLeft, ArrowRight, Loader2, ScanSearch, Search } from "@lucide/vue";
import { computed } from "vue";
import type { useGilbertEditor } from "@/tools/GilbertObfuscator/composables/useGilbertEditor";
import { MAX_CANDIDATES } from "@/tools/GilbertObfuscator/engine";

const { editor, locked } = defineProps<{
  editor: ReturnType<typeof useGilbertEditor>;
  locked: boolean;
}>();
const emit = defineEmits<{ screenshot: [] }>();
const { imageData, processing, activeRound, difference, trace, auto } = editor;
const { autoRunning, autoPaused, checkedCount, autoMessage, autoSignature } = auto;
const points = computed(() => trace.value.slice(-32));
const maxScore = computed(() => Math.max(1, ...points.value.map((point) => point.score)));
</script>
<template>
  <aside class="g-sidebar divide-y divide-[var(--g-line)] bg-[var(--g-surface)]">
    <section class="space-y-3 p-3">
      <h3 class="text-xs font-semibold tracking-wide text-[var(--g-muted)]">像素置换</h3>
      <div class="flex items-center justify-between gap-2 rounded-md bg-[var(--g-soft)] p-3">
        <span class="text-xs text-[var(--g-muted)]">相对输入轮数</span
        ><strong class="font-mono text-2xl text-[var(--g-accent)]"
          >{{ activeRound > 0 ? "+" : "" }}{{ activeRound }}</strong
        >
      </div>
      <div class="flex gap-2">
        <button
          type="button"
          class="g-btn flex-1"
          :disabled="locked || !imageData"
          @click="editor.shift(-1)"
        >
          <ArrowLeft />上一轮
        </button>
        <button
          type="button"
          class="g-btn flex-1"
          :disabled="locked || !imageData"
          @click="editor.shift(1)"
        >
          下一轮<ArrowRight />
        </button>
      </div>
      <p class="text-xs leading-5 text-[var(--g-muted)]">上一轮解混淆，下一轮混淆，互为逆操作。</p>
    </section>
    <section class="space-y-3 p-3">
      <h3 class="text-xs font-semibold tracking-wide text-[var(--g-muted)]">恢复搜寻</h3>
      <button
        type="button"
        class="g-btn g-primary w-full"
        :disabled="locked || !imageData"
        @click="editor.find"
      >
        <Loader2 v-if="autoRunning && !autoPaused" class="animate-spin" /><Search v-else />{{
          autoPaused ? "等待确认" : autoRunning ? "寻找中…" : "自动寻找"
        }}
      </button>
      <button
        type="button"
        class="g-btn w-full"
        :disabled="locked || !imageData"
        @click="emit('screenshot')"
      >
        <ScanSearch />裁剪 / 截图搜寻
      </button>
      <progress
        class="w-full accent-[var(--g-accent)]"
        :value="checkedCount"
        :max="MAX_CANDIDATES"
        aria-label="自动寻找进度"
      />
      <p class="text-xs text-[var(--g-muted)]">{{ checkedCount }} / {{ MAX_CANDIDATES }} 候选</p>
      <div class="flex flex-wrap gap-1.5">
        <button
          type="button"
          class="g-btn flex-1"
          :disabled="!autoRunning"
          @click="auto.cancelAutoSearch"
        >
          停止并恢复输入
        </button>
        <button
          type="button"
          class="g-btn flex-1"
          :disabled="!autoPaused"
          @click="auto.continueAutoSearch"
        >
          误判继续
        </button>
        <button
          type="button"
          class="g-btn g-primary flex-1"
          :disabled="!autoPaused"
          @click="editor.accept"
        >
          还原成功
        </button>
      </div>
      <p
        role="status"
        class="truncate text-xs leading-5 text-[var(--g-accent)]"
        :title="autoMessage"
      >
        {{ autoMessage || "等候搜寻" }}
      </p>
    </section>
    <section class="space-y-2 p-3">
      <h3 class="text-xs font-semibold tracking-wide text-[var(--g-muted)]">块连接处色差</h3>
      <p class="font-mono text-2xl">
        {{ difference === null ? "—" : difference.toFixed(2) }}
      </p>
      <div
        class="flex h-20 items-end gap-1 rounded-md bg-[var(--g-bg)] p-2"
        role="img"
        aria-label="近期候选色差"
      >
        <span v-if="!points.length" class="m-auto text-xs text-(--g-muted)">暂无色差记录</span>
        <span
          v-for="(point, index) in points"
          :key="index"
          class="min-w-0 flex-1 rounded-t-sm bg-[var(--g-accent)] opacity-80"
          :style="{ height: `${Math.max(2, (point.score / maxScore) * 100)}%` }"
          :title="`第 ${point.round} 轮 · 色差 ${point.score.toFixed(2)}`"
        />
      </div>
      <p class="truncate font-mono text-[11px] text-[var(--g-muted)]">
        像素签名 {{ autoSignature || "—" }}
      </p>
      <p class="text-xs text-[var(--g-muted)]">数值越低表示连接越自然，不等于一定还原成功。</p>
    </section>
    <p class="p-3 text-xs text-[var(--g-accent)]" role="status">
      {{ processing ? "正在置换像素…" : " " }}
    </p>
  </aside>
</template>

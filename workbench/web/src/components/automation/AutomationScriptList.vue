<script setup lang="ts">
import { Copy, SquareTerminal } from "@lucide/vue";
import type {
  AutomationKind,
  AutomationRun,
  AutomationScript,
  AutomationTarget,
} from "@shared/automation";
import { computed, ref } from "vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import {
  filterScripts,
  formatShortDate,
  kindLabels,
  runDotClass,
  runStateLabels,
  scriptTargetLabel,
} from "@/lib/automation";

const props = defineProps<{
  scripts: readonly AutomationScript[];
  runs: readonly AutomationRun[];
  targets: readonly AutomationTarget[];
  selectedScriptId: string;
  selectedRunId: string;
}>();

const emit = defineEmits<{
  "select-script": [id: string];
  "select-run": [id: string];
}>();

const mode = ref<"scripts" | "runs">("scripts");
const { copy } = useDesktopClipboard();
function rowMenu(kind: "script" | "run", id: string) {
  const script = kind === "script";
  return [
    {
      id: "details",
      label: script ? "查看脚本详情" : "查看执行记录",
      icon: SquareTerminal,
      select: () => {
        if (script) emit("select-script", id);
        else emit("select-run", id);
      },
    },
    {
      id: "copy-id",
      label: script ? "复制脚本编号" : "复制记录编号",
      icon: Copy,
      select: () => {
        void copy(id);
      },
    },
  ];
}
const query = ref("");
const kindFilter = ref<AutomationKind | "">("");

const visibleScripts = computed(() => filterScripts(props.scripts, query.value, kindFilter.value));
const visibleRuns = computed(() => {
  const term = query.value.trim().toLowerCase();
  if (!term) return props.runs;
  return props.runs.filter((run) =>
    `${run.scriptName} ${run.targetLabel}`.toLowerCase().includes(term),
  );
});
const activeCount = computed(() => props.runs.filter((run) => run.state === "running").length);
</script>

<template>
  <section aria-label="脚本与执行记录" class="flex h-full min-h-0 min-w-0 flex-col bg-paper">
    <div class="flex items-center gap-1.5 border-b border-line px-2 py-1.5">
      <div class="segmented min-w-0 flex-1">
        <button
          type="button"
          class="segment flex-1 justify-center px-2 py-0.5 text-xs"
          :aria-pressed="mode === 'scripts'"
          @click="mode = 'scripts'"
        >
          脚本 {{ scripts.length }}
        </button>
        <button
          type="button"
          class="segment flex-1 justify-center gap-1 px-2 py-0.5 text-xs"
          :aria-pressed="mode === 'runs'"
          @click="mode = 'runs'"
        >
          <span v-if="activeCount" class="size-1.5 rounded-full bg-accent"></span>
          记录 {{ runs.length }}
        </button>
      </div>
    </div>

    <div class="space-y-1.5 border-b border-line px-2 py-1.5">
      <input
        v-model="query"
        type="search"
        class="field px-2 py-1 text-xs"
        :placeholder="mode === 'scripts' ? '搜索名称、说明或内容' : '搜索执行记录'"
        aria-label="搜索列表"
      >
      <select
        v-if="mode === 'scripts'"
        v-model="kindFilter"
        class="field px-2 py-1 text-xs"
        aria-label="按运行类型筛选"
      >
        <option value="">全部类型</option>
        <option value="local-powershell">本机 PowerShell</option>
        <option value="local-bash">本机 Bash</option>
        <option value="ssh">SSH 远程</option>
      </select>
    </div>

    <div class="min-h-0 flex-1 overflow-auto overscroll-contain p-1.5">
      <template v-if="mode === 'scripts'">
        <p
          v-if="!visibleScripts.length"
          role="status"
          class="px-3 py-6 text-center text-xs leading-5 text-ink-soft"
        >
          <SquareTerminal class="mx-auto mb-2 text-ink-soft/60" :size="22" />
          <template v-if="!scripts.length">
            还没有脚本。<br>复制上方登记指令，向 AI 说明步骤和要保留的结果。
          </template>
          <template v-else>没有符合筛选条件的脚本。</template>
        </p>
        <div
          v-for="script in visibleScripts"
          :key="script.id"
          class="group mb-1 rounded-lg border border-transparent"
          :class="
            script.id === selectedScriptId ? 'border-accent/30 bg-accent-soft' : 'hover:bg-accent/5'
          "
        >
          <div class="flex items-start gap-1 px-2 py-2">
            <AppContextMenu label="自动化脚本操作" :items="rowMenu('script', script.id)">
              <button
                type="button"
                class="min-w-0 flex-1 text-left"
                :aria-current="script.id === selectedScriptId"
                @click="emit('select-script', script.id)"
              >
                <span class="flex items-center gap-1.5">
                  <strong class="truncate text-[13px] font-medium">{{ script.name }}</strong>
                </span>
                <span class="mt-1 block truncate text-[11px] text-ink-soft">
                  {{ scriptTargetLabel(script, targets) }}
                </span>
                <span class="mt-0.5 flex items-center gap-2 text-[11px] text-ink-soft">
                  <span class="rounded bg-paper-deep px-1 py-0.5 text-[10px] text-ink-soft">
                    {{ kindLabels[script.kind] }}
                  </span>
                  <span
                    >{{ script.steps?.length ?? 1 }} 步 · {{ script.params.length }} 个参数</span
                  >
                </span>
              </button>
            </AppContextMenu>
          </div>
        </div>
      </template>

      <template v-else>
        <p
          v-if="!visibleRuns.length"
          role="status"
          class="px-3 py-6 text-center text-xs text-ink-soft"
        >
          {{ runs.length ? "没有匹配的执行记录。" : "还没有执行记录，运行脚本后会显示在这里。" }}
        </p>
        <AppContextMenu
          v-for="run in visibleRuns"
          :key="run.id"
          label="自动化执行记录操作"
          :items="rowMenu('run', run.id)"
        >
          <button
            type="button"
            class="mb-1 block w-full rounded-lg px-2.5 py-2 text-left hover:bg-accent/5 aria-[current=true]:bg-accent-soft"
            :aria-current="run.id === selectedRunId"
            @click="emit('select-run', run.id)"
          >
            <span class="flex items-center gap-1.5 text-xs">
              <span class="size-1.5 shrink-0 rounded-full" :class="runDotClass(run.state)"></span>
              <strong class="min-w-0 flex-1 truncate font-medium">{{ run.scriptName }}</strong>
              <span
                class="shrink-0 text-[11px]"
                :class="run.state === 'running' ? 'text-accent' : 'text-ink-soft'"
              >
                {{ runStateLabels[run.state] }}
              </span>
            </span>
            <span
              class="mt-1 flex items-center justify-between gap-2 pl-3 text-[11px] text-ink-soft"
            >
              <span class="truncate">{{ run.targetLabel }}</span>
              <time class="shrink-0 tabular-nums" :datetime="run.startedAt">{{
                formatShortDate(run.startedAt)
              }}</time>
            </span>
          </button>
        </AppContextMenu>
      </template>
    </div>
  </section>
</template>

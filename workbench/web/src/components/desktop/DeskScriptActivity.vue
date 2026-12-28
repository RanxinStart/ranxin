<script setup lang="ts">
import { ChevronRight, Terminal } from "@lucide/vue";
import { isPreferenceValue, workfeedScriptsKey } from "@shared/preferences";
import { useDocumentVisibility, useEventListener, useIntervalFn } from "@vueuse/core";
import { isAxiosError } from "axios";
import { computed, onMounted, ref, watch } from "vue";
import { errorMessage } from "@/api";
import { fetchScriptShortcuts, quickRunScript, type ScriptShortcut } from "@/apiAutomation";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { kindLabels } from "@/lib/automation";
import { usePreference } from "@/lib/desktopPreferences";

const command = useWindowCommands();
const setting = usePreference(workfeedScriptsKey, "default");
const visibility = useDocumentVisibility();
const scripts = ref<ScriptShortcut[]>();
const issue = ref("");
const runIssue = ref("");
const pending = ref("");
let refreshing = false,
  sequence = 0;
const chosen = computed<string[] | undefined>(() =>
  setting.value !== "default" && isPreferenceValue(workfeedScriptsKey, setting.value)
    ? JSON.parse(setting.value)
    : undefined,
);
const liveScripts = computed(() => scripts.value ?? []);
const ids = computed(() =>
  (chosen.value ?? liveScripts.value.slice(0, 3).map((s) => s.id)).filter((id) =>
    liveScripts.value.some((script) => script.id === id),
  ),
);
const visible = computed(() =>
  ids.value.flatMap((id) => {
    const script = liveScripts.value.find((entry) => entry.id === id);
    return script ? [script] : [];
  }),
);
const options = computed(() => [
  { value: "default", label: "恢复默认展示", disabled: chosen.value === undefined },
  ...liveScripts.value.map((s) => ({
    value: s.id,
    label: (ids.value.includes(s.id) ? "移除 · " : "展示 · ") + s.name,
    disabled: ids.value.length >= 6 && !ids.value.includes(s.id),
  })),
]);

function toggle(id: string) {
  setting.value =
    id === "default"
      ? "default"
      : JSON.stringify(
          ids.value.includes(id)
            ? ids.value.filter((entry) => entry !== id)
            : [...ids.value, id].slice(0, 6),
        );
}
function open(script?: string, run?: string) {
  command({
    type: "open",
    target: {
      path: "/automation",
      query: {
        ...(script && { script }),
        ...(run && { run }),
        workfeed: `${Date.now()}-${++sequence}`,
      },
    },
  });
}

async function refresh() {
  if (refreshing || visibility.value !== "visible") return;
  refreshing = true;
  try {
    scripts.value = await fetchScriptShortcuts();
    issue.value = "";
  } catch {
    issue.value = "脚本清单暂不可用";
  } finally {
    refreshing = false;
  }
}
async function run(script: ScriptShortcut) {
  if (pending.value || !script.ready || script.running || issue.value) return;
  pending.value = script.id;
  runIssue.value = "";
  try {
    const started = await quickRunScript(script);
    open(script.id, started.id);
  } catch (reason) {
    runIssue.value =
      isAxiosError(reason) && !reason.response
        ? "未确认是否启动，请打开脚本核对运行记录。"
        : errorMessage(reason);
  } finally {
    pending.value = "";
    void refresh();
  }
}
onMounted(refresh);
watch(visibility, refresh);
useEventListener("focus", refresh);
useIntervalFn(refresh, 20_000);
</script>

<template>
  <article
    data-activity="自定义脚本"
    class="min-w-0 px-1.5 py-2.5 text-xs @min-[480px]:px-3"
    aria-label="自定义脚本"
  >
    <div class="flex min-h-6 items-center gap-1.5">
      <Terminal :size="15" class="shrink-0 text-ink-soft" aria-hidden="true" />
      <h3 class="text-[13px] font-semibold">自定义脚本</h3>
      <SearchSelect
        v-if="liveScripts.length && !issue"
        size="compact"
        :options="options"
        class="ml-auto"
        aria-label="配置脚本展示"
        placeholder="配置"
        @change="toggle"
      />
      <button
        type="button"
        class="ml-auto flex items-center rounded text-ink-soft hover:text-accent"
        aria-label="自定义脚本详情"
        @click="open()"
      >
        详情<ChevronRight :size="13" />
      </button>
    </div>
    <p
      v-if="issue || !scripts || !visible.length"
      role="status"
      class="mt-2 border-l-2 border-line pl-2 text-ink-soft"
    >
      {{
        issue ||
        (!scripts ? "正在读取…" : liveScripts.length ? "没有选择展示的脚本。" : "暂无已登记脚本。")
      }}
    </p>
    <ul v-else class="mt-1.5">
      <li
        v-for="script in visible"
        :key="script.id"
        class="flex min-h-6 min-w-0 items-center gap-1.5"
      >
        <button
          type="button"
          class="min-w-0 flex-1 truncate rounded text-left hover:text-accent"
          :title="script.name + ' · ' + kindLabels[script.kind]"
          @click="open(script.id)"
        >
          {{ script.name }}
        </button>
        <button
          v-if="script.ready && !script.running"
          type="button"
          class="shrink-0 rounded px-1.5 text-accent hover:bg-accent-soft disabled:opacity-50"
          :disabled="!!pending"
          :title="'使用已保存参数或默认值 · ' + kindLabels[script.kind]"
          :aria-label="'运行 ' + script.name"
          @click="run(script)"
        >
          {{ pending === script.id ? "启动中…" : "运行" }}
        </button>
        <button
          v-else
          type="button"
          class="shrink-0 rounded px-1.5 text-ink-soft hover:text-accent"
          :aria-label="'打开 ' + script.name"
          @click="open(script.id)"
        >
          {{ script.running ? "运行中" : "查看参数或环境" }}
        </button>
      </li>
    </ul>
    <p v-if="runIssue" class="mt-1 break-words text-danger" role="alert">{{ runIssue }}</p>
  </article>
</template>

<script setup lang="ts">
import { ArrowUpRight, Copy, Users } from "@lucide/vue";
import { overlaps, protectedText, type RecordDto, states } from "@shared/coordination";
import { useClipboard } from "@vueuse/core";
import { computed, inject, onMounted, type Ref, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { errorMessage } from "@/api";
import { useServices, withDesktopEndpoint } from "@/components/services/api";
import { manualTasks } from "@/composables/useCoordination";

defineProps<{ comparing: boolean }>();
const emit = defineEmits<{ compare: [baseline: string] }>();
const project = inject<Ref<string>>("v5Project", ref(""));
const route = useRoute();
const rows = ref<RecordDto[]>([]),
  selected = ref(String(route.query.manual ?? "")),
  busy = ref(false),
  error = ref(""),
  text = ref(""),
  preview = ref(false);
const { copy, copied } = useClipboard({ legacy: true });
const { data: servicesData } = useServices();
const visible = computed(() =>
  rows.value.filter(
    (row) =>
      (!project.value || project.value === row.project) &&
      [row.goal, row.owner, row.project, states[row.state]]
        .join(" ")
        .toLowerCase()
        .includes(text.value.trim().toLowerCase()),
  ),
);
const current = computed(
  () => visible.value.find((row) => row.id === selected.value) ?? visible.value[0],
);
const conflicts = computed(() => (current.value ? overlaps(current.value, rows.value) : []));
watch(
  () => route.query.manual,
  (id) => {
    if (id) {
      selected.value = String(id);
      text.value = "";
    }
  },
);
watch(current, () => {
  preview.value = false;
});
async function refresh() {
  if (busy.value) return;
  busy.value = true;
  try {
    rows.value = await manualTasks();
    error.value = "";
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
const request = computed(() => {
  const item = current.value;
  return withDesktopEndpoint(
    protectedText(
      item
        ? [
            "请接手以下本地任务。先核对工作区、任务范围和现有改动，保留其他执行者的代码。",
            "目标：" + item.goal,
            "记录：" + item.id + " · v" + item.revision + " · " + item.at,
            "项目：" +
              item.project +
              " · " +
              (item.branch || "未开始") +
              " · " +
              (item.head || "无基点"),
            "执行方：" + item.owner + "（本地记录） · " + states[item.state],
            "验收条件：" + item.acceptance,
            "声明写入范围：" + (item.paths || "未声明"),
            "同文件风险：" +
              (conflicts.value.map((c) => c.other.goal + " / " + c.hits.join("、")).join("；") ||
                "未发现本地记录重叠"),
            "基线：" + (item.baseline || "未记录") + "。期间变化需核对归属。",
            "验证证据：" + (item.evidence || "未记录"),
            "验收人：" + (item.reviewer || "待确认"),
            "下一步：" + (item.next || "请核实待完成项并给出安排"),
            "结束时列出改动、验证结果和风险。不要自动提交或推送。",
          ].join("\n")
        : (servicesData.value.repositoryRoot
            ? "请检查 " + servicesData.value.repositoryRoot + " 目录"
            : "请先读取当前工作目录（pwd）下的工作台目录，") +
            (project.value ? "中 " + project.value + " 项目" : "") +
            "的本机任务、基线和未提交变更，梳理待办、并行修改风险和建议的下一步。先只读检查，不修改文件或执行发布。",
    ),
  );
});
onMounted(refresh);
defineExpose({ refresh });
</script>
<template>
  <section class="flex min-h-full min-w-0 flex-col @min-[760px]/app:h-full">
    <header class="flex flex-wrap items-center shrink-0 gap-2 border-b border-line px-3 py-2">
      <Users :size="18" class="text-accent" />
      <h2 class="text-sm font-semibold">
        协作记录 <span class="font-mono text-xs text-ink-soft">{{ visible.length }}</span>
      </h2>
      <span class="text-xs text-ink-soft">本机只读 · 未连接外部执行器</span>
      <input
        v-if="rows.length"
        v-model="text"
        aria-label="筛选任务"
        class="min-w-0 rounded-lg border border-line bg-paper px-3 py-1.5 text-xs @min-[700px]/app:ml-auto"
        placeholder="目标、执行方、状态"
      >
      <button
        type="button"
        class="btn-quiet ml-auto"
        :aria-expanded="preview"
        @click="preview = !preview"
      >
        {{ preview ? "收起请求" : "查看 AI 请求" }}
      </button>
      <button type="button" class="btn" :disabled="busy" @click="copy(request)">
        <Copy :size="14" aria-hidden="true" />{{ copied ? "已复制" : "复制 AI 请求" }}
      </button>
    </header>
    <p v-if="error" role="alert" class="px-5 pt-4 text-ochre">{{ error }}</p>
    <div
      v-if="current"
      class="grid min-h-0 min-w-0 flex-1 grid-cols-1 @min-[760px]/app:grid-cols-[minmax(260px,32%)_minmax(0,1fr)] @min-[760px]/app:grid-rows-1"
    >
      <div
        class="max-h-64 divide-y divide-line overflow-auto border-line bg-paper/50 @min-[760px]/app:max-h-none @min-[760px]/app:border-r"
      >
        <button
          v-for="row in visible"
          type="button"
          :key="row.id"
          @click="selected = row.id"
          :aria-pressed="row.id === current.id"
          class="grid w-full grid-cols-1 gap-1 px-3 py-2 text-left hover:bg-paper"
          :class="{ 'bg-accent-soft': row.id === current.id }"
        >
          <span class="truncate font-medium">{{ row.goal }}</span>
          <span class="truncate text-xs text-ink-soft"
            >{{ states[row.state] }}
            · {{ row.owner }} · {{ row.project }}</span
          >
        </button>
      </div>
      <article
        class="min-w-0 space-y-3 [overflow-wrap:anywhere] p-4 text-[13px] @min-[760px]/app:overflow-auto"
      >
        <h3 class="font-semibold">{{ current.goal }}</h3>
        <p class="text-xs text-ink-soft">
          {{ current.project }} · {{ current.owner }} · {{ states[current.state] }} · v{{
            current.revision
          }} · {{ new Date(current.at).toLocaleString() }}
        </p>
        <div
          v-if="conflicts.length"
          class="space-y-1 rounded-lg bg-ochre/10 p-3 text-ochre"
          role="status"
        >
          <strong>文件写入范围重叠，需协调分工</strong>
          <p v-for="c in conflicts" :key="c.other.id">
            {{ c.other.goal }} · {{ c.other.owner }} · {{ c.hits.join("、") }}
          </p>
        </div>
        <p class="whitespace-pre-line">验收条件　{{ current.acceptance }}</p>
        <p>写入范围　{{ current.paths.split("\n").join("、") || "未声明" }}</p>
        <p class="whitespace-pre-line">
          验证记录　{{ current.evidence || "未记录" }} · 验收人 {{ current.reviewer || "待确认" }}
        </p>
        <p>下一步　{{ current.next || "待补充" }}</p>
        <button
          type="button"
          v-if="current.baseline"
          :disabled="comparing"
          class="inline-flex items-center gap-2 text-accent"
          @click="emit('compare', current.baseline)"
        >
          {{ current.branch }} · {{ current.head.slice(0, 8) }} 比较任务基线<ArrowUpRight
            :size="14"
          />
        </button>
      </article>
    </div>
    <p v-else class="p-5 text-sm text-ink-soft">
      {{
        busy
          ? "正在读取协作记录…"
          : rows.length
            ? "当前范围内没有匹配的记录"
            : "暂无本地协作记录。可复制 AI 请求，交给执行工具检查任务与变更。"
      }}
    </p>
    <div
      v-if="preview"
      class="border-t border-line bg-paper p-3 @min-[760px]/app:max-h-[40%] @min-[760px]/app:overflow-auto"
    >
      <pre class="whitespace-pre-wrap break-all text-[13px]">{{request}}</pre>
      <p class="mt-2 text-xs text-ink-soft">请在发送前核对内容，工作台不会自动发送。</p>
    </div>
  </section>
</template>

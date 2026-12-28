<script setup lang="ts">
import { ArrowLeft, Globe, RefreshCw } from "@lucide/vue";
import { onlineLabels } from "@shared/online";
import { computed, ref, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import { useOnlineDisplay } from "@/composables/useOnlineMonitor";
import { formatDateTime } from "@/lib/format";

const props = defineProps<{ target?: string }>();
const emit = defineEmits<{ back: [] }>();
const { online, loading, issue, refresh } = useOnlineDisplay();
const selected = ref(props.target);
watch(
  () => props.target,
  (id) => {
    selected.value = id;
  },
);
const reading = computed(
  () => online.value.find((row) => row.id === selected.value) ?? online.value[0],
);
function healthy(status: string) {
  return status === "healthy" || status === "reachable" || status === "redirect";
}
</script>

<template>
  <AppWorkspace label="线上服务监控">
    <template #toolbar>
      <AppButton variant="ghost" size="sm" @click="emit('back')"
        ><ArrowLeft :size="14" />本地服务</AppButton
      >
      <h2 class="text-sm font-semibold">线上服务监控</h2>
      <AppButton variant="ghost" size="sm" class="ml-auto" :busy="loading" @click="refresh">
        <RefreshCw :size="14" />查看最新状态
      </AppButton>
    </template>
    <div class="space-y-3 p-3">
      <p class="text-xs text-ink-soft">
        仅探测已登记的公开入口，不启动或停止服务。站点可达不代表后端健康。最近结果保留 60 秒。
      </p>
      <p v-if="issue" role="alert" class="rounded border border-line p-2 text-sm text-danger">
        {{ issue }}{{ online.length ? "，下方为上次观测。" : "。" }}
      </p>
      <p v-else-if="loading && !online.length" role="status" class="text-sm text-ink-soft">
        正在探测线上服务…
      </p>
      <div
        v-if="online.length"
        class="grid gap-3 @min-[580px]/app:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
      >
        <ul class="divide-y divide-line rounded-xl border border-line" aria-label="监控目标">
          <li v-for="row in online" :key="row.id">
            <button
              type="button"
              class="flex min-h-10 w-full min-w-0 items-center gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-accent-soft aria-pressed:bg-accent-soft"
              :aria-pressed="reading?.id === row.id"
              @click="selected = row.id"
            >
              <Globe :size="15" aria-hidden="true" class="shrink-0 text-ink-soft" />
              <span class="min-w-0 flex-1 truncate">{{ row.name }}</span>
              <span
                class="shrink-0 text-xs"
                :class="healthy(row.status) ? 'text-ink-soft' : 'text-danger'"
                >{{
                  onlineLabels[row.status]
                }}</span
              >
            </button>
          </li>
        </ul>
        <section
          v-if="reading"
          class="min-w-0 rounded-xl border border-line p-3"
          aria-label="探测明细"
        >
          <h3 class="mb-2 font-semibold">{{ reading.name }}</h3>
          <dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
            <dt class="text-ink-soft">探测类型</dt>
            <dd>{{ reading.kind === "health" ? "健康端点 · GET" : "站点响应 · HEAD" }}</dd>
            <dt class="text-ink-soft">地址</dt>
            <dd class="break-all">{{ reading.url }}</dd>
            <dt class="text-ink-soft">结果</dt>
            <dd>
              {{ onlineLabels[reading.status] }}{{
                reading.httpStatus !== null ? " · HTTP " + reading.httpStatus : ""
              }}
            </dd>
            <dt class="text-ink-soft">耗时</dt>
            <dd>{{ reading.latencyMs }} ms</dd>
            <dt class="text-ink-soft">最近观测</dt>
            <dd>
              <time :datetime="reading.checkedAt">{{ formatDateTime(reading.checkedAt) }}</time>
            </dd>
          </dl>
          <p v-if="reading.status === 'redirect'" class="mt-3 text-xs text-ink-soft">
            仅确认原入口响应，未访问重定向目标。
          </p>
        </section>
      </div>
    </div>
  </AppWorkspace>
</template>

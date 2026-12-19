<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import type { ServiceEnvironment } from "@shared/external-service-panel";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed, markRaw, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { errorMessage } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import {
  fetchEnvironments,
  labels,
  message,
  ports,
  status,
  useServices,
} from "@/components/services/api";
import ServiceEndpoints from "@/components/services/ServiceEndpoints.vue";
import { useWindowView } from "@/composables/windowView";
import ServiceConfirmDialog from "@/popup/service/ServiceConfirmDialog.vue";

const route = useRoute();
const view = useWindowView();
const { data, last, offline, refresh, perform } = useServices();
const row = computed(() =>
  data.value.services.find(
    (item) => item.dir === route.params.id && item.kind === "lifecycle" && !item.project,
  ),
);
const events = computed(() =>
  data.value.events.filter((item) => item.id === row.value?.dir).slice(0, 4),
);
const pending = ref(false);
const issue = ref("");
const environments = ref<ServiceEnvironment[]>([]);
const envIssue = ref("");
const envLoaded = ref(false);
const envLoading = ref(false);
const refreshKey = ref(0);
watch(
  [() => row.value?.dir, refreshKey],
  async ([id], prev, onCleanup) => {
    if (id !== prev?.[0]) {
      environments.value = [];
      envLoaded.value = false;
    }
    envIssue.value = "";
    envLoading.value = false;
    if (!id) return;
    const abort = new AbortController();
    onCleanup(() => abort.abort());
    envLoading.value = true;
    try {
      const list = await fetchEnvironments(id, abort.signal);
      if (!abort.signal.aborted) {
        environments.value = list;
        envLoaded.value = true;
      }
    } catch {
      if (!abort.signal.aborted)
        envIssue.value =
          envLoaded.value && environments.value.length
            ? "刷新失败，以下为上次成功读取的配置。"
            : "环境地址暂不可用，请刷新重试。";
    } finally {
      if (!abort.signal.aborted) envLoading.value = false;
    }
  },
  { immediate: true },
);
function refreshView() {
  void refresh();
  refreshKey.value++;
}
type Action = "start" | "restart" | "stop";
const actionLabels: Record<Action, string> = { start: "启动", restart: "重启", stop: "停止" };

async function execute(action: Action, withBatch: boolean) {
  const service = row.value;
  if (!service || pending.value || offline.value) return;
  const { dir, instance } = service;
  pending.value = true;
  issue.value = "";
  try {
    const suffix =
      action === "stop" || (service.panel && !service.panel.batch)
        ? ""
        : withBatch
          ? "（含跑批）"
          : "（不含跑批）";
    const verb = actionLabels[action];
    const approved = await useFunctionComponent({
      viewId: view ?? "default",
      component: markRaw(ServiceConfirmDialog),
      props: {
        title: `${verb}整套服务${suffix}？`,
        lines: [`${service.name} · ${ports(service)}`],
        confirmText: `确认${verb}`,
        tone: action === "stop" ? "danger" : "neutral",
      },
    });
    if (approved !== true) return;
    if (row.value?.dir !== dir || row.value.instance !== instance) {
      issue.value = "服务实例已变化，请刷新后重试。";
      return;
    }
    await perform({ id: dir, action, instance, ...(action === "stop" ? {} : { withBatch }) });
  } catch (err) {
    issue.value = errorMessage(err);
    await refresh();
  } finally {
    pending.value = false;
  }
}
</script>
<template>
  <AppWorkspace label="外部服务管理" :scroll="true">
    <template #toolbar>
      <strong class="min-w-0 flex-1 truncate text-sm">{{ row?.name ?? "外部服务" }}</strong>
      <span
        v-if="row"
        class="shrink-0 rounded px-2 py-1 text-xs"
        :class="row.state === 'idle' ? 'bg-paper-deep text-ink-soft' : 'bg-accent-soft text-accent'"
        >{{
          labels[status(row)]
        }}</span
      >
      <AppButton variant="secondary" class="shrink-0" @click="refreshView">
        <RefreshCw :size="14" />刷新
      </AppButton>
    </template>
    <div class="mx-auto w-full max-w-5xl space-y-4 p-3 @min-[760px]/app:p-5">
      <p
        v-if="issue || offline"
        role="alert"
        class="break-words rounded-lg bg-ochre/10 p-2 text-xs text-ochre"
      >
        {{ issue || offline }}
      </p>
      <template v-if="row">
        <p class="text-xs text-ink-soft">{{ message(row) }}</p>
        <p v-if="row.panelIssue" role="alert" class="text-xs text-ochre">{{ row.panelIssue }}</p>
        <ServiceEndpoints
          :key="row.dir"
          :row="row"
          :disabled="pending || !!offline"
          @execute="execute"
        />
        <section aria-label="环境地址配置" class="space-y-2 border-t border-line pt-3">
          <h2 class="font-semibold">环境地址配置</h2>
          <p class="text-xs text-ink-soft">
            这是已保存的配置，不代表远程连通或当前进程使用。只显示地址，不显示凭证。
          </p>
          <div
            v-if="environments.length"
            class="grid gap-2 @min-[650px]/app:grid-cols-2 @min-[900px]/app:grid-cols-3"
          >
            <article
              v-for="profile in environments"
              :key="profile.id"
              class="min-w-0 rounded-lg border border-line bg-paper px-3 py-2"
            >
              <div class="flex flex-wrap items-center justify-between gap-1 text-xs">
                <h3 class="font-semibold">{{ profile.label }}</h3>
                <span
                  v-if="profile.mode"
                  class="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-accent"
                  >{{
                    profile.mode
                  }}</span
                >
              </div>
              <code class="mt-1 block break-all text-xs text-ink-soft">{{ profile.file }}</code>
              <p v-if="profile.mock !== undefined" class="mt-1 text-xs text-ink-soft">
                模拟模式：{{ profile.mock ? "开" : "关" }}
              </p>
              <dl
                v-if="profile.addresses.length"
                class="mt-2 space-y-1.5 border-t border-line pt-2 text-xs"
              >
                <div v-for="address in profile.addresses" :key="address.label">
                  <dt class="text-ink-soft">{{ address.label }}</dt>
                  <dd class="select-all break-all font-mono">{{ address.value }}</dd>
                </div>
              </dl>
              <p v-else class="mt-2 text-xs text-ink-soft">
                {{ profile.available ? "没有可展示的地址" : "配置文件未找到或不可读" }}
              </p>
            </article>
          </div>
          <p v-else-if="envLoading" role="status" class="text-xs text-ink-soft">
            正在读取环境地址…
          </p>
          <p v-else-if="envLoaded && !envIssue" class="text-xs text-ink-soft">暂无环境地址配置。</p>
          <p v-if="envIssue" role="alert" class="text-xs text-ochre">{{ envIssue }}</p>
        </section>
        <section
          aria-label="最近事件"
          class="space-y-1 border-t border-line pt-3 text-xs text-ink-soft"
        >
          <h2 class="font-semibold">最近事件</h2>
          <p v-if="!events.length">本次工作台暂无操作。</p>
          <p v-for="(event, index) in events" :key="event.at + index">
            <time :datetime="event.at">{{ new Date(event.at).toLocaleTimeString() }}</time>
            · {{ event.message }}
          </p>
        </section>
      </template>
      <p v-else class="text-sm text-ink-soft">
        {{ last ? "找不到对应的已登记外部服务。" : "正在读取服务状态…" }}
      </p>
    </div>
    <template #status
      ><span class="text-ink-soft"
        >服务由项目管理 · {{ offline ? "刷新失败" : last || "同步中" }}</span
      ></template
    >
  </AppWorkspace>
</template>

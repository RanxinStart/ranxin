<script setup lang="ts">
import { ArrowRight, GitBranch, Network, RefreshCw, Server, Waypoints } from "@lucide/vue";
import { useIntervalFn } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import { fetchMap } from "@/api";
import type { ProjectMap } from "@/types/map";

const map = ref<ProjectMap>();
const selected = ref("nginx-gateway");
const git = ref(false);
const busy = ref(false);
const failed = ref(false);
const updated = ref("");
const nodes = computed(() => map.value?.nodes ?? []);
const gateway = computed(() => nodes.value.find((n) => n.dir === "nginx-gateway"));
const routed = computed(() => nodes.value.filter((n) => n.routes.length));
const other = computed(() => nodes.value.filter((n) => !n.routes.length && n !== gateway.value));
const changed = computed(() =>
  nodes.value.filter((n) => n.changes).sort((a, b) => b.changes - a.changes),
);
const total = computed(() => changed.value.reduce((sum, n) => sum + n.changes, 0));
const current = computed(() => {
  const list = git.value ? changed.value : nodes.value;
  return list.find((n) => n.dir === selected.value) ?? list[0];
});
const rules: Record<string, string> = {
  ".": "root-agents",
  "nginx-gateway": "architecture",
  workbench: "workbench-local",
  "ranxin-agent-memory": "memory-local",
  docs: "rule-writing",
  scripts: "workflows",
};
const rule = computed(() => {
  const dir = current.value?.dir ?? "";
  return (
    rules[dir] ??
    (/^ranxin-(tools|view|data|control|skill)$/.test(dir)
      ? `${dir.slice(7)}-local`
      : "architecture")
  );
});
async function reload() {
  if (busy.value) return;
  busy.value = true;
  try {
    map.value = await fetchMap();
    updated.value = new Date().toLocaleTimeString("zh-CN");
    failed.value = false;
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
onMounted(reload);
useIntervalFn(() => {
  if (!document.hidden) void reload();
}, 30000);
function kind(code: string) {
  if (["DD", "AA"].includes(code) || code.includes("U")) return "冲突";
  if (code === "??") return "未跟踪";
  if (code.includes("D")) return "删除";
  if (code.includes("A")) return "新增";
  return "修改";
}
const colors: Record<string, string> = {
  冲突: "bg-red-700 text-white",
  删除: "bg-red-100 text-red-800",
  新增: "bg-emerald-100 text-emerald-800",
  修改: "bg-amber-100 text-amber-900",
  未跟踪: "bg-slate-100 text-slate-700",
};
</script>
<template>
  <div class="h-full overflow-auto">
    <div class="mx-auto max-w-[1560px] p-6 xl:p-9">
      <header class="mb-6 flex flex-wrap items-center gap-4">
        <h1 class="text-3xl font-semibold tracking-tight">项目地图</h1>
        <span
          class="flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 font-mono text-accent"
          ><GitBranch :size="15" />{{ map?.branch }}</span
        >
        <div class="ml-auto flex items-center gap-3 text-xs text-ink-soft">
          <span v-if="updated">上次读取 {{ updated }} · 每 30 秒更新</span>
          <button
            type="button"
            class="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 hover:text-accent"
            :disabled="busy"
            @click="reload"
          >
            <RefreshCw :size="14" :class="{ 'animate-spin': busy }" />刷新
          </button>
        </div>
      </header>
      <p v-if="failed" role="alert" class="mb-4 text-red-700">
        读取失败，请检查本地工作台服务和 Git。{{ map ? "当前保留上次结果。" : "" }}
      </p>
      <p v-for="error in map?.errors" :key="error" class="text-ochre">{{ error }}</p>
      <div
        v-if="map"
        class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]"
      >
        <section class="overflow-hidden rounded-2xl border border-line bg-surface">
          <div class="flex items-center gap-5 border-b border-line px-5">
            <button
              type="button"
              class="flex items-center gap-2 border-b-2 py-4 font-semibold"
              :class="!git ? 'border-accent text-accent' : 'border-transparent text-ink-soft'"
              @click="git = false"
            >
              <Network :size="17" />全局架构
            </button>
            <button
              type="button"
              class="flex items-center gap-2 border-b-2 py-4 font-semibold"
              :class="git ? 'border-accent text-accent' : 'border-transparent text-ink-soft'"
              @click="git = true"
            >
              <GitBranch :size="16" />Git 变更
              <span class="rounded bg-amber-50 px-2 text-ochre">{{ total }}</span>
            </button>
          </div>
          <template v-if="!git">
            <div class="overflow-x-auto">
              <div class="canvas min-w-[540px] p-6">
                <div class="mb-4 flex justify-between text-xs text-ink-soft">
                  <strong>网关 → 项目入口</strong
                  ><span>本地静态配置 · {{ routed.length }} 个已匹配项目</span>
                </div>
                <div class="grid grid-cols-[26%_12%_62%] items-center">
                  <button
                    v-if="gateway"
                    type="button"
                    class="rounded-xl border bg-ink px-2 py-5 text-white shadow-md hover:bg-accent"
                    :class="{ 'ring-2 ring-accent ring-offset-2': current === gateway }"
                    @click="selected = gateway.dir"
                  >
                    <Waypoints class="mx-auto mb-2" :size="26" /><strong>{{ gateway.name }}</strong>
                    <span class="block font-mono text-xs text-blue-200">{{ gateway.dir }}</span>
                    <span v-if="gateway.changes" class="text-amber-200"
                      >{{ gateway.changes }}
                      项变更</span
                    >
                  </button>
                  <svg
                    aria-hidden="true"
                    class="h-full w-full"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                  >
                    <path
                      v-for="(n, i) in routed"
                      :key="n.dir"
                      :d="
                        'M0 50 C55 50 45 ' +
                        ((i + 0.5) * 100) / routed.length +
                        ' 100 ' +
                        ((i + 0.5) * 100) / routed.length
                      "
                      fill="none"
                      :stroke="current === n || current === gateway ? '#397bd4' : '#b7c6dc'"
                      :stroke-width="current === n ? 3 : 1.5"
                      vector-effect="non-scaling-stroke"
                    />
                  </svg>
                  <div>
                    <div v-for="n in routed" :key="n.dir" class="flex h-[76px] items-center">
                      <button
                        type="button"
                        class="flex w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left transition hover:border-accent"
                        :class="
                          current === n ? 'border-accent ring-2 ring-accent-soft' : 'border-line'
                        "
                        @click="selected = n.dir"
                      >
                        <span class="rounded-lg bg-accent-soft p-2 text-accent"
                          ><Server :size="17" /></span
                        >
                        <span class="min-w-0 flex-1"
                          ><strong class="block truncate">{{ n.name }}</strong
                          ><span class="block truncate font-mono text-xs text-ink-soft">{{
                            n.routes[0]?.domains[0]
                          }}</span></span
                        >
                        <span v-if="n.changes" class="text-ochre">+{{ n.changes }}</span>
                        <span class="text-xs text-ink-soft"
                          >P{{ n.priority }}
                          · {{ n.containers.length }} 容器</span
                        >
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div class="border-t border-line p-5">
              <h2 class="mb-3 font-semibold">其他目录与未匹配入口</h2>
              <div class="grid grid-cols-2 gap-2 xl:grid-cols-3">
                <button
                  v-for="n in other"
                  :key="n.dir"
                  type="button"
                  class="rounded-lg border p-3 text-left hover:border-accent"
                  :class="current === n ? 'border-accent bg-accent-soft' : 'border-line'"
                  @click="selected = n.dir"
                >
                  <span
                    v-if="n.changes"
                    class="float-right rounded bg-amber-50 px-1.5 text-xs text-ochre"
                    >{{ n.changes }}
                    项</span
                  >
                  <strong>{{ n.name }}</strong
                  ><span class="block font-mono text-xs text-ink-soft">{{ n.dir }}</span>
                </button>
              </div>
            </div>
          </template>
          <div v-else class="space-y-3 p-6">
            <h2 class="text-lg font-semibold">{{ changed.length }} 个目录 · {{ total }} 个文件</h2>
            <p class="text-xs text-ink-soft">当前工作区与暂存区，重命名按删除和新增分别统计。</p>
            <button
              v-for="n in changed"
              :key="n.dir"
              type="button"
              class="block w-full rounded-xl border p-4 text-left hover:border-accent"
              :class="current === n ? 'border-accent bg-accent-soft' : 'border-line'"
              @click="selected = n.dir"
            >
              <strong>{{ n.name }}</strong>
              <span class="font-mono text-xs text-ink-soft">{{ n.dir }}</span
              ><b class="float-right">{{ n.changes }}</b>
              <span class="mt-3 block h-2 rounded bg-paper-deep"
                ><span
                  class="block h-full rounded bg-accent"
                  :style="{ width: (n.changes / total) * 100 + '%' }"
                /></span
              >
            </button>
          </div>
        </section>
        <aside
          v-if="current"
          class="rounded-2xl border border-line bg-surface p-5 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-6rem)] lg:overflow-auto"
        >
          <div class="flex justify-between text-xs text-ink-soft">
            <span>P{{ current.priority }} · 目录详情</span
            ><RouterLink class="text-accent" :to="'/rules/' + rule">查看规则 ↗</RouterLink>
          </div>
          <h2 class="mt-3 text-xl font-semibold">{{ current.name }}</h2>
          <p class="font-mono text-xs text-ink-soft">{{ current.dir }}</p>
          <template v-if="current === gateway">
            <h3 class="mt-5 mb-2 font-semibold">静态路由</h3>
            <button
              v-for="n in routed"
              :key="n.dir"
              type="button"
              class="flex w-full items-center justify-between border-t border-line py-3 text-left hover:text-accent"
              @click="selected = n.dir"
            >
              <span
                >{{ n.routes[0]?.domains[0]
                }}<small class="block font-mono text-ink-soft">{{
                  n.routes[0]?.entry
                }}</small></span
              ><ArrowRight :size="16" />
            </button>
            <p class="mt-3 text-xs text-ink-soft">
              依据 nginx-gateway/conf.d 下的静态 .conf 与 Compose
              容器名匹配。未包含动态生成路由和线上状态。
            </p>
          </template>
          <div
            v-for="r in current.routes"
            :key="r.source"
            class="mt-4 rounded-lg bg-accent-soft p-3 text-xs"
          >
            <strong>{{ r.domains.join(" · ") }}</strong>
            <p class="mt-1 font-mono break-all">{{ r.source }}</p>
            <button
              type="button"
              class="mt-2 text-accent"
              @click="
                selected = 'nginx-gateway';
                git = false;
              "
            >
              ← 返回网关
            </button>
          </div>
          <div v-if="current.containers.length" class="mt-5">
            <p v-if="!current.routes.length" class="mb-2 text-ochre">未匹配静态网关路由</p>
            <h3 class="font-semibold">容器清单</h3>
            <small class="text-ink-soft">docker-compose.yaml</small>
            <p
              v-for="c in current.containers"
              :key="c"
              class="mt-2 rounded bg-paper px-3 py-2 font-mono text-xs"
              :class="{ 'text-accent': c.endsWith('-entry') }"
            >
              {{ c }}
            </p>
          </div>
          <div class="mt-5 border-t border-line pt-4">
            <h3 class="font-semibold">文件变更 · {{ current.changes }}</h3>
            <p v-if="!current.changes" class="mt-2 text-ink-soft">当前目录没有本地变更</p>
            <div
              v-for="f in current.files"
              :key="f.path + f.status"
              class="mt-3 flex items-start gap-2 text-xs"
            >
              <span class="shrink-0 rounded px-1.5 py-1" :class="colors[kind(f.status)]">{{
                kind(f.status)
              }}</span>
              <span class="break-all font-mono"
                >{{ f.path
                }}<small v-if="f.status !== '??'" class="block text-ink-soft"
                  >{{ f.status[0] !== " " ? "已暂存 " : "" }}
                  {{ f.status[1] !== " " ? "未暂存" : "" }}</small
                ></span
              >
            </div>
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>
<style scoped>
.canvas {
  background-image: radial-gradient(#dce2eb 1px, transparent 1px);
  background-size: 18px 18px;
  background-color: #f8faff;
}
</style>

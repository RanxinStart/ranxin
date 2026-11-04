<script setup lang="ts">
import {
  ArrowRight,
  ArrowUpRight,
  FileJson,
  FolderKanban,
  RefreshCw,
  ShieldCheck,
} from "lucide-vue-next";
import { computed, onMounted, ref } from "vue";
import { getDashboard } from "@/api";
import { currentUser } from "@/auth";
import PageHeading from "@/components/base/PageHeading.vue";
import type { DashboardStatsDto } from "@/types/dashboard";

const stats = ref<DashboardStatsDto | null>(null);
const loading = ref(false);
const error = ref("");
const distribution = computed(() => [
  { label: "在线", value: stats.value?.online_projects ?? 0, color: "var(--rx-success)" },
  { label: "离线", value: stats.value?.offline_projects ?? 0, color: "var(--rx-warning)" },
  { label: "已注册", value: stats.value?.registered_projects ?? 0, color: "var(--rx-primary)" },
  { label: "已弃用", value: stats.value?.deprecated_projects ?? 0, color: "var(--rx-muted)" },
]);
const metrics = computed(() => [
  { label: "项目总数", value: stats.value?.total_projects, detail: "已纳入控制面" },
  { label: "在线项目", value: stats.value?.online_projects, detail: "当前项目状态" },
  { label: "待发布配置", value: stats.value?.pending_config_changes, detail: "等待应用的变更" },
  { label: "配置版本", value: stats.value?.total_config_versions, detail: "已保存的版本记录" },
]);
const entries = computed(() => [
  {
    to: "/projects",
    icon: FolderKanban,
    title: "管理项目",
    description: "域名、入口与健康检查",
  },
  {
    to: "/oauth",
    icon: ShieldCheck,
    title: "管理 MCP 授权",
    description: "客户端访问范围与授权记录",
  },
  ...(currentUser.value?.role === "super_admin"
    ? [
        {
          to: "/config",
          icon: FileJson,
          title: "检查配置变更",
          description: "版本对比与配置应用",
        },
      ]
    : []),
]);
const architectureNodes = [
  { title: "Host", detail: "TLS · 域名分发" },
  { title: "Gateway", detail: "项目入口映射" },
  { title: "Project Entry", detail: "项目内部路由" },
  { title: "Services", detail: "API · MCP · Web" },
];
async function load() {
  loading.value = true;
  error.value = "";
  try {
    const r = await getDashboard();
    stats.value = r.data;
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}
onMounted(load);
</script>
<template>
  <div>
    <div class="flex items-start justify-between gap-4">
      <PageHeading />
      <button type="button" class="button mt-6" :disabled="loading" @click="load">
        <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />刷新
      </button>
    </div>
    <div v-if="error" class="notice" role="alert">{{ error }}</div>
    <div class="grid grid-cols-2 xl:grid-cols-4 gap-4" :aria-busy="loading">
      <div v-for="metric in metrics" :key="metric.label" class="panel p-5 md:p-6">
        <p class="text-xs text-rx-muted">{{ metric.label }}</p>
        <p class="text-4xl font-semibold tracking-tight mt-4 mb-3 tabular-nums">
          {{ metric.value ?? "—" }}
        </p>
        <p class="text-[11px] text-rx-text-tertiary">{{ metric.detail }}</p>
      </div>
    </div>
    <div class="grid xl:grid-cols-[1.25fr_1fr] gap-6 mt-6">
      <section class="panel p-6 md:p-7">
        <div class="section-heading">
          <div>
            <p class="eyebrow">PROJECTS</p>
            <h3 class="panel-title">项目状态分布</h3>
          </div>
          <RouterLink to="/projects" class="text-xs text-rx-primary inline-flex gap-1 items-center"
            >全部项目<ArrowUpRight :size="14" /></RouterLink
          >
        </div>
        <template v-if="stats">
          <div
            class="flex h-3 rounded-full overflow-hidden bg-rx-panel-elevated my-7"
            role="img"
            :aria-label="distribution.map((d) => `${d.label} ${d.value} 个`).join('，')"
          >
            <div
              v-for="part in distribution"
              :key="part.label"
              :style="{
                width: `${stats.total_projects ? (part.value / stats.total_projects) * 100 : 0}%`,
                background: part.color,
              }"
            />
          </div>
          <div class="grid grid-cols-2 gap-x-6 gap-y-4">
            <div
              v-for="part in distribution"
              :key="part.label"
              class="flex items-center gap-2 text-xs"
            >
              <span class="w-2 h-2 rounded-full" :style="{ background: part.color }" />
              <span class="text-rx-muted">{{ part.label }}</span
              ><strong class="ml-auto text-sm tabular-nums">{{ part.value }}</strong>
            </div>
          </div>
          <p v-if="stats.total_projects === 0" class="text-xs text-rx-muted mt-5">
            注册项目后，这里会显示实际状态分布。
          </p>
        </template>
        <p v-else class="empty-state">{{ loading ? "正在读取项目状态…" : "暂无可用数据" }}</p>
      </section>
      <section class="panel p-6 md:p-7">
        <p class="eyebrow">WORKSPACE</p>
        <h3 class="panel-title mb-5">常用入口</h3>
        <RouterLink
          v-for="entry in entries"
          :key="entry.to"
          :to="entry.to"
          class="flex items-center gap-3 py-3 border-b border-rx-border last:border-0 group"
          ><span class="brand-mark !w-9 !h-9 !rounded-lg"
            ><component :is="entry.icon" :size="17" /></span
          >
          <div class="flex-1">
            <p class="text-sm font-medium">{{ entry.title }}</p>
            <p class="text-[11px] text-rx-muted">{{ entry.description }}</p>
          </div>
          <ArrowUpRight :size="16" class="text-rx-muted group-hover:text-rx-primary" /></RouterLink
        >
      </section>
    </div>
    <section class="panel p-6 md:p-7 mt-6">
      <div class="section-heading">
        <div>
          <p class="eyebrow">ARCHITECTURE</p>
          <h3 class="panel-title">流量入口的职责边界</h3>
        </div>
      </div>
      <div class="flex flex-col sm:flex-row gap-3 sm:items-center">
        <template v-for="(node, i) in architectureNodes" :key="node.title"
          ><ArrowRight
            v-if="i"
            :size="16"
            class="text-rx-muted rotate-90 sm:rotate-0 self-center"
          />
          <div class="relation-node">
            <p class="font-medium text-sm">{{ node.title }}</p>
            <p class="text-[11px] text-rx-muted mt-1">{{ node.detail }}</p>
          </div></template
        >
      </div>
    </section>
  </div>
</template>

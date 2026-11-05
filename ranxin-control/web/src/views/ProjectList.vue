<script setup lang="ts">
import { Pencil, Plus, Power, Trash2 } from "lucide-vue-next";
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { getProjects, unregisterProject } from "@/api";
import PageHeading from "@/components/base/PageHeading.vue";
import ConfirmDialog from "@/popup/base/ConfirmDialog.vue";
import ProjectEditPopup from "@/popup/project/ProjectEditPopup.vue";
import type { ProjectSummaryDto } from "@/types/project";

const router = useRouter();
const projects = ref<ProjectSummaryDto[]>([]);
const loading = ref(false);
const error = ref("");

const unregisterDialogOpen = ref(false);
const unregisterTargetId = ref<number | null>(null);
const unregistering = ref(false);

const editDialogOpen = ref(false);
const editTargetId = ref<number | null>(null);

function askEdit(id: number) {
  editTargetId.value = id;
  editDialogOpen.value = true;
}

async function loadProjects() {
  loading.value = true;
  error.value = "";
  try {
    const res = await getProjects();
    projects.value = res.data;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    loading.value = false;
  }
}

function askUnregister(id: number) {
  unregisterTargetId.value = id;
  unregisterDialogOpen.value = true;
}

async function unregister() {
  if (unregisterTargetId.value === null || unregistering.value) return;
  unregistering.value = true;
  try {
    await unregisterProject(unregisterTargetId.value);
    await loadProjects();
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    unregistering.value = false;
    unregisterDialogOpen.value = false;
    unregisterTargetId.value = null;
  }
}

function statusClass(status: string) {
  switch (status) {
    case "online":
      return "text-rx-success bg-rx-success/10 border-rx-success/20";
    case "offline":
      return "text-rx-warning bg-rx-warning/10 border-rx-warning/20";
    case "deprecated":
      return "text-rx-muted bg-rx-muted/10 border-rx-muted/20";
    default:
      return "text-rx-primary bg-rx-primary/10 border-rx-primary/20";
  }
}

function statusLabel(status: string) {
  const map: Record<string, string> = {
    draft: "草稿",
    registered: "已注册",
    online: "在线",
    offline: "离线",
    deprecated: "已废弃",
  };
  return map[status] || status;
}

onMounted(loadProjects);
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-4 mb-6">
      <PageHeading />
      <button
        type="button"
        class="flex items-center gap-2 px-4 py-2 bg-rx-primary text-rx-on-primary hover:bg-rx-primary-hover rounded-lg transition-colors"
        @click="router.push('/projects/new')"
      >
        <Plus class="w-4 h-4" />
        注册项目
      </button>
    </div>

    <div
      v-if="error"
      class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20"
    >
      {{ error }}
    </div>

    <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="bg-rx-bg border-b border-rx-border text-rx-muted">
          <tr>
            <th class="px-4 py-3 font-medium">名称</th>
            <th class="px-4 py-3 font-medium">域名</th>
            <th class="px-4 py-3 font-medium">Entry 服务</th>
            <th class="px-4 py-3 font-medium">状态</th>
            <th class="px-4 py-3 font-medium">健康路径</th>
            <th class="px-4 py-3 font-medium text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="project in projects"
            :key="project.id"
            class="border-b border-rx-border last:border-0 hover:bg-rx-panel-elevated/50"
          >
            <td class="px-4 py-3">
              <div class="font-medium">{{ project.display_name }}</div>
              <div class="text-xs text-rx-muted">{{ project.name }}</div>
            </td>
            <td class="px-4 py-3 font-mono">{{ project.domain }}</td>
            <td class="px-4 py-3 font-mono text-rx-muted">{{ project.entry_service }}</td>
            <td class="px-4 py-3">
              <span class="px-2 py-1 rounded border text-xs" :class="statusClass(project.status)">
                {{ statusLabel(project.status) }}
              </span>
            </td>
            <td class="px-4 py-3 text-rx-muted">{{ project.health_path }}</td>
            <td class="px-4 py-3 text-right">
              <div class="flex items-center justify-end gap-2">
                <button
                  type="button"
                  class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-primary"
                  title="编辑"
                  @click="askEdit(project.id)"
                >
                  <Pencil class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-warning"
                  title="生命周期"
                  @click="router.push(`/lifecycle?project=${project.id}`)"
                >
                  <Power class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-danger"
                  title="注销"
                  @click="askUnregister(project.id)"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </td>
          </tr>
          <tr v-if="projects.length === 0 && !loading">
            <td colspan="6" class="px-4 py-8 text-center text-rx-muted">
              暂无项目，点击右上角注册新项目
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <ProjectEditPopup v-model="editDialogOpen" :project-id="editTargetId" @saved="loadProjects" />

    <ConfirmDialog
      v-model="unregisterDialogOpen"
      title="注销项目"
      message="确定要注销该项目吗？"
      confirm-text="注销"
      danger
      :loading="unregistering"
      @confirm="unregister"
    />
  </div>
</template>

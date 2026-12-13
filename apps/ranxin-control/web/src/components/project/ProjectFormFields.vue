<script setup lang="ts">
import type { ProjectFormState } from "@/types/project";

const form = defineModel<ProjectFormState>({ required: true });
defineProps<{ status?: string }>();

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
</script>

<template>
  <div class="space-y-5">
    <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div>
        <label for="projectform-field-1" class="block text-sm text-rx-muted mb-1"
          >项目标识（英文）</label
        >
        <input
          id="projectform-field-1"
          v-model="form.name"
          required
          class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
          placeholder="ranxin-view"
        >
      </div>
      <div>
        <label for="projectform-field-2" class="block text-sm text-rx-muted mb-1">显示名称</label>
        <input
          id="projectform-field-2"
          v-model="form.display_name"
          required
          class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
          placeholder="视觉展示舱"
        >
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div>
        <label for="projectform-field-3" class="block text-sm text-rx-muted mb-1">主域名</label>
        <input
          id="projectform-field-3"
          v-model="form.domain"
          required
          class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
          placeholder="ranxin.cc"
        >
      </div>
      <div>
        <label for="projectform-field-4" class="block text-sm text-rx-muted mb-1"
          >Entry 服务名</label
        >
        <input
          id="projectform-field-4"
          v-model="form.entry_service"
          required
          class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
          placeholder="view-entry"
        >
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div>
        <label for="projectform-field-5" class="block text-sm text-rx-muted mb-1"
          >Entry 端口（默认 80）</label
        >
        <input
          id="projectform-field-5"
          v-model.number="form.entry_port"
          type="number"
          class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
        >
      </div>
      <div>
        <label for="projectform-field-6" class="block text-sm text-rx-muted mb-1"
          >健康检查路径</label
        >
        <input
          id="projectform-field-6"
          v-model="form.health_path"
          class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
          placeholder="/api/health"
        >
      </div>
    </div>

    <div>
      <label for="projectform-field-7" class="block text-sm text-rx-muted mb-1"
        >额外域名（每行一个）</label
      >
      <textarea
        id="projectform-field-7"
        v-model="form.extra_domains"
        rows="2"
        class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
        placeholder="blog.ranxin.cc"
      />
    </div>

    <div>
      <label for="projectform-field-8" class="block text-sm text-rx-muted mb-1"
        >依赖服务（每行一个）</label
      >
      <textarea
        id="projectform-field-8"
        v-model="form.dependencies"
        rows="2"
        class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
        placeholder="postgres-data"
      />
    </div>

    <div>
      <label for="projectform-field-9" class="block text-sm text-rx-muted mb-1"
        >docker-compose 文件路径</label
      >
      <input
        id="projectform-field-9"
        v-model="form.compose_file_path"
        required
        class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
        placeholder="apps/ranxin-view/docker-compose.yaml"
      >
    </div>

    <div>
      <label for="projectform-field-10" class="block text-sm text-rx-muted mb-1">描述</label>
      <textarea
        id="projectform-field-10"
        v-model="form.description"
        rows="3"
        class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
      />
    </div>

    <div v-if="status" class="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div>
        <span class="block text-sm text-rx-muted mb-1">状态</span>
        <div>
          <span
            class="inline-flex items-center px-3 py-1.5 rounded-lg border text-sm"
            :class="statusClass(status)"
          >
            {{ statusLabel(status) }}
          </span>
        </div>
        <p class="mt-1.5 text-xs text-rx-muted">
          状态由生命周期操作与 Gateway 巡检自动维护，不可在此修改
        </p>
      </div>
    </div>
  </div>
</template>

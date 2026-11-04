<script setup lang="ts">
import { Hammer, Layers, Play, RotateCcw, Server, Square } from "lucide-vue-next";
import type { useLifecycle } from "@/composables/useLifecycle";

const { model } = defineProps<{ model: ReturnType<typeof useLifecycle> }>();
const {
  projects,
  selectedId,
  loading,
  acting,
  selectedProject,
  askAction,
  statusClass,
  statusLabel,
} = model;
</script>

<template>
  <section class="lg:w-96 shrink-0 flex flex-col gap-4">
    <!-- 项目选择器 -->
    <div class="rounded-lg overflow-hidden border border-rx-border bg-rx-panel">
      <div class="flex items-center justify-between px-4 py-2.5 border-b border-rx-border">
        <div class="flex items-center gap-2">
          <Layers class="w-4 h-4 text-rx-text-tertiary" />
          <span class="text-xs font-semibold text-rx-text-secondary">选择项目</span>
        </div>
        <span class="text-xs text-rx-text-tertiary">{{ projects.length }} 个项目</span>
      </div>
      <div class="flex flex-col gap-0.5 p-2">
        <button
          type="button"
          v-for="p in projects"
          :key="p.id"
          class="flex items-center gap-2.5 px-3 py-2 text-xs rounded-md truncate transition-colors duration-150 text-left"
          :class="
            selectedId === p.id
              ? 'text-rx-primary bg-rx-primary-muted'
              : 'text-rx-text-secondary hover:bg-rx-panel-elevated hover:text-rx-text'
          "
          @click="selectedId = p.id"
        >
          <span
            class="w-1.5 h-1.5 shrink-0 rounded-full"
            :class="selectedId === p.id ? 'bg-rx-primary' : 'bg-rx-text-tertiary'"
          />
          <span class="truncate">
            {{ p.display_name }}
            <span :class="selectedId === p.id ? 'text-rx-primary' : 'text-rx-text-tertiary'">
              ({{ p.name }})
            </span>
          </span>
        </button>
        <div
          v-if="projects.length === 0 && !loading"
          class="px-3 py-2 text-xs text-rx-text-tertiary"
        >
          暂无项目
        </div>
      </div>
    </div>

    <!-- 当前项目 -->
    <h2 class="text-sm font-semibold text-rx-text-secondary">当前项目</h2>

    <!-- 项目信息卡 -->
    <div
      v-if="selectedProject"
      class="rounded-lg overflow-hidden border border-rx-border bg-rx-panel"
    >
      <!-- 卡片头部 -->
      <div class="px-4 py-3 border-b border-rx-border flex items-center justify-between">
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <div
            class="w-8 h-8 flex items-center justify-center shrink-0 rounded-md bg-rx-primary-muted"
          >
            <Server class="w-4 h-4 text-rx-primary" />
          </div>
          <div class="min-w-0 flex-1">
            <div class="text-sm font-semibold truncate text-rx-text">
              {{ selectedProject.display_name }}
            </div>
            <div class="text-xs truncate text-rx-text-tertiary">{{ selectedProject.name }}</div>
          </div>
        </div>
        <span
          class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 rounded-full border"
          :class="statusClass(selectedProject.status)"
        >
          <span
            class="w-1.5 h-1.5 rounded-full"
            :class="
              selectedProject.status === 'online'
                ? 'bg-rx-success'
                : selectedProject.status === 'offline'
                  ? 'bg-rx-warning'
                  : 'bg-rx-text-tertiary'
            "
          />
          {{ statusLabel(selectedProject.status) }}
        </span>
      </div>

      <!-- 卡片主体 -->
      <div class="px-4 py-3 flex flex-col gap-2.5">
        <div class="flex items-center justify-between">
          <span class="text-xs text-rx-text-tertiary">标识</span>
          <span class="text-xs font-mono text-rx-text-secondary">{{ selectedProject.name }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-xs text-rx-text-tertiary">域名</span>
          <span class="text-xs font-mono text-rx-primary">{{ selectedProject.domain }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-xs text-rx-text-tertiary">状态</span>
          <span
            class="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium whitespace-nowrap rounded-sm border"
            :class="statusClass(selectedProject.status)"
          >
            <span
              class="w-1.5 h-1.5 rounded-full"
              :class="
                selectedProject.status === 'online'
                  ? 'bg-rx-success'
                  : selectedProject.status === 'offline'
                    ? 'bg-rx-warning'
                    : 'bg-rx-text-tertiary'
              "
            />
            {{ statusLabel(selectedProject.status) }}
          </span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-xs text-rx-text-tertiary">编排文件</span>
          <span class="text-xs text-rx-text-secondary truncate max-w-[180px]">{{
            selectedProject.compose_file_path
          }}</span>
        </div>
      </div>

      <!-- 卡片操作 -->
      <div class="px-4 py-3 flex items-center gap-2 flex-wrap border-t border-rx-border">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-md border border-rx-success text-rx-success transition-colors duration-150 hover:bg-rx-success-muted disabled:opacity-50"
          :disabled="acting"
          @click="askAction('start')"
        >
          <Play class="w-3 h-3" />
          启动
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-md border border-rx-danger text-rx-danger transition-colors duration-150 hover:bg-rx-danger-muted disabled:opacity-50"
          :disabled="acting"
          @click="askAction('stop')"
        >
          <Square class="w-3 h-3" />
          停止
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-md border border-rx-primary text-rx-primary transition-colors duration-150 hover:bg-rx-primary-muted disabled:opacity-50"
          :disabled="acting"
          @click="askAction('restart')"
        >
          <RotateCcw class="w-3 h-3" />
          重启
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-md border border-rx-primary text-rx-primary transition-colors duration-150 hover:bg-rx-primary-muted disabled:opacity-50"
          :disabled="acting"
          @click="askAction('build')"
        >
          <Hammer class="w-3 h-3" />
          构建
        </button>
      </div>
    </div>

    <div
      v-else
      class="rounded-lg border border-rx-border bg-rx-panel p-4 text-rx-text-secondary text-sm"
    >
      暂无项目
    </div>
  </section>
</template>

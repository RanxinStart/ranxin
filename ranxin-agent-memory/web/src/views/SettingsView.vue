<template>
  <div class="space-y-6 w-full">
    <!-- 页面标题 -->
    <div class="flex items-center justify-between mb-2">
      <h2 class="text-xl text-[var(--color-text-primary)] font-medium tracking-wide flex items-center gap-2 m-0">
        <RIcon :icon="SettingsOutline" :size="20" class="text-[var(--color-primary)] animate-pulse" /> 系统通用设置
      </h2>
    </div>

    <!-- 主面板 -->
    <div class="grid gap-6">
      <!-- 系统信息 -->
      <div :class="tailwindStyle.card">
        <h3 :class="tailwindStyle.sectionTitle" class="flex items-center gap-2">
          <RIcon :icon="InformationCircleOutline" :size="16" class="text-[var(--color-primary)]" /> 运行核心概览
        </h3>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div :class="[tailwindStyle.gridItem, 'text-center']">
            <span :class="tailwindStyle.gridLabel" class="flex items-center justify-center gap-1.5"><RIcon :icon="BulbOutline" :size="13" /> 记忆池总数</span>
            <span :class="tailwindStyle.infoValue" class="text-emerald-400 [text-shadow:0_0_15px_rgba(52,211,153,0.25)]">{{ memoryCount }}</span>
          </div>
          <div :class="[tailwindStyle.gridItem, 'text-center']">
            <span :class="tailwindStyle.gridLabel" class="flex items-center justify-center gap-1.5"><RIcon :icon="KeyOutline" :size="13" /> 已签发密钥数</span>
            <span :class="tailwindStyle.infoValue" class="text-[var(--color-secondary-light)] [text-shadow:0_0_15px_rgba(167,139,250,0.25)]">{{ apiKeyCount }}</span>
          </div>
          <div :class="[tailwindStyle.gridItem, 'text-center']">
            <span :class="tailwindStyle.gridLabel" class="flex items-center justify-center gap-1.5"><RIcon :icon="CodeSlashOutline" :size="13" /> 平台前端版本</span>
            <span :class="tailwindStyle.infoValue" class="text-[var(--color-primary)] [text-shadow:0_0_15px_rgba(244,63,94,0.25)]">v{{ frontendVersion }}</span>
          </div>
        </div>
      </div>

      <!-- 版本信息 -->
      <div :class="tailwindStyle.card" class="border-[rgba(147,112,219,0.3)]">
        <h3 :class="tailwindStyle.sectionTitle" class="flex items-center gap-2">
          <RIcon :icon="GitBranchOutline" :size="16" class="text-[var(--color-secondary)]" /> 编译与构建分支
        </h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div :class="tailwindStyle.gridItem">
            <span :class="tailwindStyle.gridLabel">Web UI 版本</span>
            <span :class="tailwindStyle.versionValue">v{{ frontendVersion }}</span>
          </div>
          <div :class="tailwindStyle.gridItem">
            <span :class="tailwindStyle.gridLabel">Web UI 构建时间</span>
            <span :class="tailwindStyle.versionValue">{{ frontendBuildTime }}</span>
          </div>
          <div :class="tailwindStyle.gridItem">
            <span :class="tailwindStyle.gridLabel">Server 后端版本</span>
            <span :class="tailwindStyle.versionValue">v{{ backendVersion }}</span>
          </div>
          <div :class="tailwindStyle.gridItem">
            <span :class="tailwindStyle.gridLabel">Server 后端构建时间</span>
            <span :class="tailwindStyle.versionValue">{{ backendBuildTime }}</span>
          </div>
          <div :class="tailwindStyle.gridItem">
            <span :class="tailwindStyle.gridLabel">MCP 服务版本</span>
            <span :class="tailwindStyle.versionValue">v{{ mcpVersion }}</span>
          </div>
          <div :class="tailwindStyle.gridItem">
            <span :class="tailwindStyle.gridLabel">MCP 构建时间</span>
            <span :class="tailwindStyle.versionValue">{{ mcpBuildTime }}</span>
          </div>
        </div>
      </div>

      <!-- 关于系统 -->
      <div :class="tailwindStyle.card" class="border-[rgba(80,200,120,0.3)]">
        <h3 :class="tailwindStyle.sectionTitle" class="flex items-center gap-2">
          <RIcon :icon="HeartOutline" :size="16" class="text-emerald-400" /> 关于产品设计
        </h3>
        <div class="flex flex-col gap-3">
          <p class="text-[13px] text-[var(--color-text-muted)] leading-[1.7] m-0">
            <b>ranxin-agent-memory</b> 是一个面向未来的长期记忆系统。基于高阶 pgvector 向量搜索与 Model Context Protocol (MCP) 核心体系，致力于让 AI 具备跨越会话的持久记忆与项目级语境理解。
          </p>
          <p class="text-[13px] text-[var(--color-text-muted)] leading-[1.7] m-0">
            所有记忆分块与知识文档都采用高级 BGE 中文语义模型构建索引，具备智能检索与动态衰减策略，为您的开发助手（Cursor/Trae 等）提供深度的架构哲学以及决策依据支持。
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { memoriesApi, authApi, versionApi } from '@/api'
import RIcon from '@/components/RIcon.vue'
import { SettingsOutline, InformationCircleOutline, GitBranchOutline, HeartOutline, BulbOutline, KeyOutline, CodeSlashOutline } from '@vicons/ionicons5'

const tailwindStyle = {
  card: 'p-5 min-[1920px]:p-6 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_rgba(255,143,163,0.12)] transition-all duration-300',
  sectionTitle: 'text-sm font-semibold text-[var(--color-text-primary)] m-0 mb-4 flex items-center gap-2 pb-3 border-b border-[rgba(255,255,255,0.03)]',
  gridItem: 'flex flex-col gap-1.5 p-4 bg-[var(--color-bg-input-dark)] border border-[rgba(255,255,255,0.02)] rounded-xl hover:bg-[rgba(255,255,255,0.015)] transition-all duration-200',
  gridLabel: 'text-[11px] text-[var(--color-text-muted)] uppercase tracking-[1px] font-semibold',
  infoValue: 'text-2xl font-bold font-mono',
  versionValue: 'text-sm font-mono text-[var(--color-text-primary)] font-medium',
}

const memoryCount = ref('-')
const apiKeyCount = ref('-')
const frontendVersion = ref(__APP_VERSION__)
const frontendBuildTime = ref(__BUILD_TIME__)
const backendVersion = ref('-')
const backendBuildTime = ref('-')
const mcpVersion = ref('-')
const mcpBuildTime = ref('-')

const loadData = async () => {
  try {
    const response = await memoriesApi.list(1, 0)
    memoryCount.value = String(response.data.total || 0)
  } catch (e) {
    memoryCount.value = '无法获取'
  }

  try {
    const keysResponse = await authApi.listKeys()
    apiKeyCount.value = String(keysResponse.data?.length || 0)
  } catch (e) {
    apiKeyCount.value = '无法获取'
  }

  try {
    const versionResponse = await versionApi.get()
    backendVersion.value = versionResponse.data.version
    backendBuildTime.value = versionResponse.data.build_time
  } catch (e) {
    backendVersion.value = '无法获取'
    backendBuildTime.value = '无法获取'
  }

  try {
    const mcpResponse = await versionApi.getMcp()
    mcpVersion.value = mcpResponse.data.version || '-'
    mcpBuildTime.value = mcpResponse.data.build_time || '-'
  } catch (e) {
    mcpBuildTime.value = '无法获取'
  }
}

onMounted(() => {
  loadData()
})
</script>

<style scoped>
</style>

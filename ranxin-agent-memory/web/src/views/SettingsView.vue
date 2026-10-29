<template>
  <div class="st">
    <GSectionHeading
      eyebrow="Appendix"
      title="设置"
      description="运行环境清点：记忆总量与三处构建版本。此处只读，配置改动请走部署流程。"
    >
      <template #actions>
        <GButton variant="ghost" :icon="RefreshOutline" :loading="loading" @click="loadData">
          重新读取
        </GButton>
      </template>
    </GSectionHeading>

    <div class="st__grid">
      <GSurface padding="lg" class="st__hero">
        <span class="label-caps">记忆池总量</span>
        <p class="st__value">{{ memoryCount }}</p>
        <p class="st__hint">所有项目与用户的记忆条数合计</p>
        <div class="st__hero-foot">
          <span class="label-caps">平台前端</span>
          <span class="st__version">v{{ frontendVersion }}</span>
        </div>
      </GSurface>

      <GSurface padding="lg" class="st__build">
        <div class="st__build-head">
          <RIcon :icon="GitBranchOutline" :size="15" class="st__build-icon" />
          <span class="label-caps">构建与版本</span>
        </div>

        <dl class="st__rows">
          <div v-for="row in buildRows" :key="row.label" class="st__row">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </div>
        </dl>
      </GSurface>
    </div>

    <GSurface tone="paper" padding="lg" class="st__about">
      <div class="st__about-head">
        <span class="label-caps">About</span>
        <h2 class="st__about-title">关于这套系统</h2>
      </div>
      <div class="st__about-text">
        <p>
          <b>ranxin-agent-memory</b> 是一套面向 AI 助手的长期记忆系统：以 PostgreSQL + pgvector 承载语义检索，
          以 Model Context Protocol 作为读写入口，让记忆跨越会话、跨越客户端。
        </p>
        <p>
          所有记忆与知识文档都用 BGE 中文语义模型建立索引，配合可信度反馈与短期记忆自动衰减，
          为 Cursor、Trae 等开发助手提供稳定的项目语境与架构依据。
        </p>
      </div>
    </GSurface>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import GSectionHeading from '@/components/ui/GSectionHeading.vue'
import GSurface from '@/components/ui/GSurface.vue'
import GButton from '@/components/ui/GButton.vue'
import RIcon from '@/components/RIcon.vue'
import { GitBranchOutline, RefreshOutline } from '@vicons/ionicons5'
import { memoriesApi, versionApi } from '@/api'

const loading = ref(true)
const memoryCount = ref('—')
const frontendVersion = ref(__APP_VERSION__)
const frontendBuildTime = ref(__BUILD_TIME__)
const backendVersion = ref('—')
const backendBuildTime = ref('—')
const mcpVersion = ref('—')
const mcpBuildTime = ref('—')

const buildRows = computed(() => [
  { label: 'Web UI', value: `v${frontendVersion.value}` },
  { label: 'Web 构建时间', value: frontendBuildTime.value },
  { label: 'Server', value: backendVersion.value === '—' ? '—' : `v${backendVersion.value}` },
  { label: 'Server 构建时间', value: backendBuildTime.value },
  { label: 'MCP', value: mcpVersion.value === '—' ? '—' : `v${mcpVersion.value}` },
  { label: 'MCP 构建时间', value: mcpBuildTime.value },
])

const loadData = async () => {
  loading.value = true

  const [memoryResult, versionResult, mcpResult] = await Promise.allSettled([
    memoriesApi.list({ pageSize: 1 }),
    versionApi.get(),
    versionApi.getMcp(),
  ])

  memoryCount.value =
    memoryResult.status === 'fulfilled'
      ? String(memoryResult.value.data?.total ?? 0)
      : '无法读取'

  if (versionResult.status === 'fulfilled') {
    backendVersion.value = versionResult.value.data?.version || '—'
    backendBuildTime.value = versionResult.value.data?.build_time || '—'
  } else {
    backendVersion.value = '无法读取'
    backendBuildTime.value = '无法读取'
  }

  if (mcpResult.status === 'fulfilled') {
    mcpVersion.value = mcpResult.value.data?.version || '—'
    mcpBuildTime.value = mcpResult.value.data?.build_time || '—'
  } else {
    mcpVersion.value = '无法读取'
    mcpBuildTime.value = '无法读取'
  }

  loading.value = false
}

onMounted(loadData)
</script>

<style scoped>
.st {
  display: flex;
  flex-direction: column;
}

.st__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
  gap: 16px;
  margin-top: 24px;
}

/* ── 总量 ── */
.st__hero {
  display: flex;
  flex-direction: column;
}

.st__value {
  margin: 10px 0 0;
  font-family: var(--font-serif);
  font-size: 48px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.01em;
  color: var(--fg-1);
  font-variant-numeric: tabular-nums;
}

.st__hint {
  margin: 10px 0 0;
  font-size: 11.5px;
  color: var(--fg-4);
}

.st__hero-foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid var(--line-1);
}

.st__version {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--sakura);
}

/* ── 构建信息 ── */
.st__build {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.st__build-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line-1);
}

.st__build-icon {
  color: var(--sky);
}

.st__rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
}

.st__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
}

.st__row dt {
  font-size: 11.5px;
  color: var(--fg-4);
}

.st__row dd {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--fg-2);
  text-align: right;
  word-break: break-all;
}

/* ── 关于 ── */
.st__about {
  margin-top: 16px;
}

.st__about-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--line-1);
}

.st__about-head .label-caps {
  color: var(--paper-fg-3);
}

.st__about-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 16px;
  font-weight: 600;
  color: var(--paper-fg-1);
}

.st__about-text {
  font-size: 13.5px;
  line-height: 1.95;
  color: var(--paper-fg-2);
}

.st__about-text p {
  margin: 0 0 0.9em;
}

.st__about-text p:last-child {
  margin-bottom: 0;
}

.st__about-text b {
  font-weight: 600;
  color: var(--paper-fg-1);
}

@media (max-width: 900px) {
  .st__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

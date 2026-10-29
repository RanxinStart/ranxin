<template>
  <div class="ov">
    <GSectionHeading
      eyebrow="Overture"
      title="记忆宫殿"
      description="夜间阅览室：长期记忆、项目知识与架构决策在此归档。此处只做清点与入口，具体检索在各分册中完成。"
    >
      <template #actions>
        <GButton variant="ghost" :icon="RefreshOutline" :loading="loading" @click="loadStats">
          刷新清点
        </GButton>
      </template>
    </GSectionHeading>

    <!-- 清点：三个数字 -->
    <div class="ov__stats">
      <GSurface padding="lg" class="ov__stat">
        <span class="label-caps">总记忆数</span>
        <p class="ov__value">
          {{ loading ? '—' : totalMemories }}
          <span class="ov__unit">条</span>
        </p>
        <p class="ov__hint">经 MCP 与 API 写入，按语义索引归档</p>
      </GSurface>

      <GSurface padding="lg" class="ov__stat">
        <span class="label-caps">活跃项目</span>
        <p class="ov__value">
          {{ loading ? '—' : totalProjects }}
          <span class="ov__unit">个</span>
        </p>
        <p class="ov__hint">以 project_name 隔离的知识库</p>
      </GSurface>

      <GSurface padding="lg" class="ov__stat ov__stat--wide">
        <span class="label-caps">服务端点</span>
        <p class="ov__endpoint">memory.ranxin.cc</p>
        <div class="ov__endpoint-list">
          <span><b>MCP</b> /mcp</span>
          <span><b>API</b> /api</span>
        </div>
      </GSurface>
    </div>

    <!-- 分册入口 -->
    <section class="ov__section">
      <div class="ov__section-head">
        <span class="label-caps">Chapters</span>
        <span class="ov__section-line" aria-hidden="true" />
      </div>

      <div class="ov__chapters">
        <router-link v-for="entry in entries" :key="entry.to" :to="entry.to" class="ov__chapter">
          <span class="ov__chapter-icon">
            <RIcon :icon="entry.icon" :size="17" />
          </span>
          <span class="ov__chapter-body">
            <span class="ov__chapter-title">{{ entry.title }}</span>
            <span class="ov__chapter-desc">{{ entry.description }}</span>
          </span>
          <RIcon :icon="ArrowForwardOutline" :size="14" class="ov__chapter-arrow" />
        </router-link>
      </div>
    </section>

    <!-- 关于：翻到纸页 -->
    <GSurface tone="paper" padding="lg" class="ov__about">
      <div class="ov__about-head">
        <span class="label-caps">About</span>
        <h2 class="ov__about-title">ranxin-agent-memory</h2>
      </div>
      <div class="ov__about-text">
        <p>
          这是一套为 AI 编程助手准备的长期记忆底座。记忆以语义分块存入 PostgreSQL + pgvector，
          通过 MCP 协议交给 Cursor、Trae 等客户端读写，让跨会话的偏好、项目背景与架构决策不必每次重述。
        </p>
        <p>
          记忆分四层：个人事实、项目知识、设计哲学与架构决策，另有一层七天后自动衰减的会话记忆。
          个人层不需要项目名，项目层一律以 <code>project_name</code> 隔离，命名规则见接入指南。
        </p>
      </div>
    </GSurface>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import GSectionHeading from '@/components/ui/GSectionHeading.vue'
import GSurface from '@/components/ui/GSurface.vue'
import GButton from '@/components/ui/GButton.vue'
import RIcon from '@/components/RIcon.vue'
import {
  ArrowForwardOutline,
  BookOutline,
  BulbOutline,
  HelpCircleOutline,
  RefreshOutline,
} from '@vicons/ionicons5'
import { healthApi, projectApi } from '@/api'

const totalMemories = ref(0)
const totalProjects = ref(0)
const loading = ref(true)

const entries = [
  {
    to: '/memories',
    title: '记忆池',
    description: '按项目、类型、来源与可信度检索每一条记忆',
    icon: BulbOutline,
  },
  {
    to: '/project-knowledge',
    title: '项目知识库',
    description: '为每个项目维护背景文档，并按语义分块检索',
    icon: BookOutline,
  },
  {
    to: '/guide',
    title: '接入指南',
    description: 'MCP 常驻配置、按需 SKILL 与 memoryName 命名规则',
    icon: HelpCircleOutline,
  },
]

const loadStats = async () => {
  loading.value = true
  const [healthRes, projectRes] = await Promise.allSettled([
    healthApi.check(),
    projectApi.listProjects(),
  ])

  if (healthRes.status === 'fulfilled') {
    totalMemories.value = healthRes.value.data?.memories_count || 0
  }
  if (projectRes.status === 'fulfilled') {
    totalProjects.value = projectRes.value.data?.list?.length || 0
  }
  loading.value = false
}

onMounted(loadStats)
</script>

<style scoped>
.ov {
  display: flex;
  flex-direction: column;
}

/* ── 清点 ── */
.ov__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-top: 26px;
}

.ov__stat {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ov__value {
  margin: 4px 0 0;
  font-family: var(--font-serif);
  font-size: 44px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.01em;
  color: var(--fg-1);
  font-variant-numeric: tabular-nums;
}

.ov__unit {
  margin-left: 7px;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 400;
  color: var(--fg-3);
}

.ov__hint {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--fg-4);
}

.ov__stat--wide {
  justify-content: space-between;
}

.ov__endpoint {
  margin: 4px 0 0;
  font-family: var(--font-mono);
  font-size: 15px;
  letter-spacing: 0.01em;
  color: var(--fg-2);
  word-break: break-all;
}

.ov__endpoint-list {
  display: flex;
  gap: 14px;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--fg-4);
}

.ov__endpoint-list b {
  margin-right: 4px;
  font-weight: 600;
  color: var(--sakura);
}

/* ── 分册 ── */
.ov__section {
  margin-top: 34px;
}

.ov__section-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}

.ov__section-line {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, var(--line-2), transparent);
}

.ov__chapters {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.ov__chapter {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 18px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-lg);
  background: var(--surface-card);
  text-decoration: none;
  transition:
    border-color var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out),
    transform var(--dur-2) var(--ease-out);
}

.ov__chapter:hover {
  border-color: rgba(var(--sakura-rgb) / 0.42);
  background: var(--surface-hover);
  transform: translateY(-1px);
}

.ov__chapter-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  color: var(--sakura);
}

.ov__chapter-body {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: 1;
  min-width: 0;
}

.ov__chapter-title {
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 600;
  color: var(--fg-1);
}

.ov__chapter-desc {
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--fg-3);
}

.ov__chapter-arrow {
  flex-shrink: 0;
  margin-top: 3px;
  color: var(--fg-4);
  transition: color var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-out);
}

.ov__chapter:hover .ov__chapter-arrow {
  color: var(--sakura);
  transform: translateX(2px);
}

/* ── 关于 ── */
.ov__about {
  margin-top: 34px;
}

.ov__about-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--line-1);
}

.ov__about-head .label-caps {
  color: var(--paper-fg-3);
}

.ov__about-title {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--paper-fg-1);
}

.ov__about-text {
  font-size: 13.5px;
  line-height: 1.95;
  color: var(--paper-fg-2);
}

.ov__about-text p {
  margin: 0 0 0.9em;
}

.ov__about-text p:last-child {
  margin-bottom: 0;
}

.ov__about-text code {
  padding: 1px 5px;
  border-radius: var(--r-xs);
  background: rgba(34, 28, 46, 0.07);
  font-family: var(--font-mono);
  font-size: 12px;
  color: #7a4b62;
}

@media (max-width: 1100px) {
  .ov__stats,
  .ov__chapters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .ov__stat--wide {
    grid-column: span 2;
  }
}

@media (max-width: 700px) {
  .ov__stats,
  .ov__chapters {
    grid-template-columns: minmax(0, 1fr);
  }

  .ov__stat--wide {
    grid-column: auto;
  }

  .ov__value {
    font-size: 38px;
  }
}
</style>

<template>
  <GDialog v-model:show="visible" size="lg" tone="paper" :closable="true">
    <template #header>
      <div class="detail-head">
        <span class="label-caps detail-head__eyebrow">Memory · 记忆详情</span>
        <h2 class="detail-head__title clamp-2">{{ summary }}</h2>
      </div>
    </template>

    <div class="detail">
      <div class="detail__content">{{ content }}</div>

      <section class="detail__section">
        <span class="detail__section-label">归属</span>
        <GMetaList :items="ownerItems" />
      </section>

      <section class="detail__section">
        <span class="detail__section-label">信号</span>
        <GMetaList :items="signalItems" />
      </section>

      <section v-if="metadata && Object.keys(metadata).length > 0" class="detail__section">
        <span class="detail__section-label">元数据</span>
        <pre class="detail__json">{{ metadataJson }}</pre>
      </section>
    </div>

    <template #footer>
      <GButton variant="ghost" @click="close(false)">关闭</GButton>
    </template>
  </GDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { usePopupMethods, usePopupVisible } from '@stardev/fn-component-gen'
import GDialog from '@/components/ui/GDialog.vue'
import GButton from '@/components/ui/GButton.vue'
import GMetaList from '@/components/ui/GMetaList.vue'
import { scoreTone } from '@/utils/meta'
import type { MetaItem } from '@/types'

const props = defineProps<{
  content: string
  id: string
  projectName?: string
  clientName?: string
  apiKeyLabel?: string
  credibility?: number
  useCount?: number
  successCount?: number
  failCount?: number
  createdAt: string
  score?: number
  metadata?: Record<string, unknown>
}>()

const visible = usePopupVisible()
const { close } = usePopupMethods()

const summary = computed(() => {
  const firstLine = (props.content || '').split('\n')[0].trim()
  return firstLine || '记忆详情'
})

const ownerItems = computed<MetaItem[]>(() => [
  { label: '项目', value: props.projectName || '—' },
  { label: '客户端', value: props.clientName || '—' },
  { label: '密钥标签', value: props.apiKeyLabel || '—' },
  { label: '记忆 ID', value: props.id, mono: true },
])

const signalItems = computed<MetaItem[]>(() => {
  const items: MetaItem[] = []

  if (props.credibility !== undefined) {
    items.push({
      label: '可信度',
      value: `${(props.credibility * 100).toFixed(0)}%`,
      tone: scoreTone(props.credibility) as MetaItem['tone'],
    })
  }

  if (props.score !== undefined) {
    items.push({
      label: '相似度',
      value: `${(props.score * 100).toFixed(1)}%`,
      tone: scoreTone(props.score) as MetaItem['tone'],
    })
  }

  items.push({ label: '引用次数', value: props.useCount ?? '—' })
  items.push({ label: '创建时间', value: props.createdAt, mono: true })
  items.push({ label: '正面反馈', value: props.successCount ?? '—', tone: 'ok' })
  items.push({ label: '负面反馈', value: props.failCount ?? '—', tone: 'alert' })

  return items
})

const metadataJson = computed(() => JSON.stringify(props.metadata, null, 2))
</script>

<style scoped>
.detail-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.detail-head__eyebrow {
  color: #a4812a;
}

.detail-head__title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--paper-fg-1);
  word-break: break-word;
}

.detail {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding-top: 4px;
}

.detail__content {
  padding: 18px 20px;
  border-left: 2px solid rgba(var(--sakura-rgb) / 0.85);
  border-radius: 0 var(--r-sm) var(--r-sm) 0;
  background: rgba(34, 28, 46, 0.04);
  font-size: 14.5px;
  line-height: 1.95;
  color: var(--paper-fg-1);
  white-space: pre-wrap;
  word-break: break-word;
}

.detail__section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 16px;
  border-top: 1px solid var(--line-1);
}

.detail__section-label {
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: #a4812a;
}

.detail__json {
  margin: 0;
  padding: 13px 15px;
  border-radius: var(--r-sm);
  background: rgba(34, 28, 46, 0.055);
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.75;
  color: var(--paper-fg-2);
  white-space: pre-wrap;
  word-break: break-all;
}
</style>

<template>
  <GDialog v-model:show="visible" size="xl" tone="paper" :closable="true">
    <template #header>
      <div class="doc-head">
        <span class="label-caps doc-head__eyebrow">Knowledge · 文档详情</span>
        <h2 class="doc-head__title">{{ docTitle }}</h2>
      </div>
    </template>

    <div class="doc">
      <div class="doc__meta">
        <GBadge v-if="status" :tone="docStatusTone(status)" dot>{{ docStatusLabel(status) }}</GBadge>
        <GBadge tone="violet">{{ chunkCount }} 分块</GBadge>
        <span v-if="createdAt" class="doc__date">{{ createdAt }}</span>
      </div>

      <div v-if="chunks.length === 0" class="doc__empty">这份文档还没有可展示的分块。</div>

      <article v-for="(chunk, index) in chunks" :key="chunk.id" class="chunk">
        <header class="chunk__head">
          <span class="chunk__index">#{{ chunk.metadata?.chunk_index ?? index + 1 }}</span>
          <span v-if="chunk.metadata?.heading" class="chunk__heading">
            {{ chunk.metadata.heading }}
          </span>
        </header>
        <p class="chunk__text">{{ chunk.content }}</p>
      </article>
    </div>

    <template #footer>
      <GButton variant="ghost" @click="close(false)">关闭</GButton>
    </template>
  </GDialog>
</template>

<script setup lang="ts">
import { usePopupMethods, usePopupVisible } from '@stardev/fn-component-gen'
import GDialog from '@/components/ui/GDialog.vue'
import GButton from '@/components/ui/GButton.vue'
import GBadge from '@/components/ui/GBadge.vue'
import { docStatusLabel, docStatusTone } from '@/utils/meta'
import type { ProjectChunk } from '@/types'

defineProps<{
  docTitle: string
  chunkCount: number
  status: string
  createdAt: string
  chunks: ProjectChunk[]
}>()

const visible = usePopupVisible()
const { close } = usePopupMethods()
</script>

<style scoped>
.doc-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.doc-head__eyebrow {
  color: #a4812a;
}

.doc-head__title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--paper-fg-1);
  word-break: break-word;
}

.doc {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 4px;
}

.doc__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line-1);
}

.doc__date {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--paper-fg-3);
}

.doc__empty {
  padding: 26px 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--paper-fg-3);
}

.chunk {
  padding: 15px 17px;
  border: 1px solid var(--line-1);
  border-radius: var(--r-sm);
  background: rgba(34, 28, 46, 0.028);
}

.chunk__head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 8px;
}

.chunk__index {
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.06em;
  color: #a4812a;
}

.chunk__heading {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--paper-fg-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chunk__text {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.9;
  color: var(--paper-fg-2);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>

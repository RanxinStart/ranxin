<template>
  <GDialog v-model:show="visible" size="sm" :closable="false" :close-on-veil="false">
    <template #header>
      <div class="del-head">
        <span class="del-head__mark">
          <RIcon :icon="AlertCircleOutline" :size="18" />
        </span>
        <span class="del-head__text">
          <span class="label-caps del-head__eyebrow">Irreversible</span>
          <span class="del-head__title">删除这份文档？</span>
        </span>
      </div>
    </template>

    <div class="del">
      <p class="del__desc">
        文档及其全部 {{ chunkCount }} 个语义分块都会从索引中移除，无法恢复。
      </p>
      <div class="del__preview">
        <span class="del__preview-label">文档</span>
        <p class="del__preview-title">{{ docTitle }}</p>
        <p class="del__preview-meta">{{ chunkCount }} 个分块</p>
      </div>
    </div>

    <template #footer>
      <GButton variant="ghost" @click="close(false)">取消</GButton>
      <GButton variant="danger-solid" @click="confirm(true)">删除文档</GButton>
    </template>
  </GDialog>
</template>

<script setup lang="ts">
import { usePopupMethods, usePopupVisible } from '@stardev/fn-component-gen'
import GDialog from '@/components/ui/GDialog.vue'
import GButton from '@/components/ui/GButton.vue'
import RIcon from '@/components/RIcon.vue'
import { AlertCircleOutline } from '@vicons/ionicons5'

defineProps<{
  docTitle: string
  chunkCount: number
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()
</script>

<style scoped>
.del-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.del-head__mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border: 1px solid rgba(var(--alert-rgb) / 0.32);
  border-radius: 50%;
  background: rgba(var(--alert-rgb) / 0.1);
  color: var(--alert);
}

.del-head__text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.del-head__eyebrow {
  color: var(--alert);
}

.del-head__title {
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 600;
  color: var(--fg-1);
}

.del {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 2px;
}

.del__desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.8;
  color: var(--fg-3);
}

.del__preview {
  padding: 13px 15px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--surface-inset);
}

.del__preview-label {
  display: block;
  margin-bottom: 6px;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--fg-4);
}

.del__preview-title {
  margin: 0 0 4px;
  font-size: 13px;
  font-weight: 500;
  color: var(--fg-1);
  word-break: break-word;
}

.del__preview-meta {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--fg-4);
}
</style>

import type { BadgeTone } from '@/types'

export type { BadgeTone }

/** 可信度 / 相似度共用的高低档位 */
export const scoreTone = (value?: number): BadgeTone => {
  if (value === undefined || value === null) return 'neutral'
  if (value >= 0.8) return 'ok'
  if (value >= 0.5) return 'warn'
  return 'alert'
}

const MEMORY_KIND_LABELS: Record<string, string> = {
  user_fact: '用户事实',
  user_raw: '用户原始',
  design_philosophy: '设计哲学',
  architecture_decision: '架构决策',
  episodic_memory: '会话记忆',
}

export const memoryKindLabel = (kind?: string): string => {
  if (!kind) return ''
  return MEMORY_KIND_LABELS[kind] || kind
}

export const MEMORY_KIND_OPTIONS = [
  { value: '', label: '全部类型' },
  { value: 'user_fact', label: '用户事实' },
  { value: 'user_raw', label: '用户原始' },
  { value: 'design_philosophy', label: '设计哲学' },
  { value: 'architecture_decision', label: '架构决策' },
  { value: 'episodic_memory', label: '会话记忆' },
]

export const MEMORY_STATUS_OPTIONS = [
  { value: '', label: '默认' },
  { value: 'all', label: '全部' },
  { value: 'active', label: '活跃' },
  { value: 'deprecated', label: '已弃用' },
]

export const MEMORY_SOURCE_OPTIONS = [
  { value: '', label: '全部来源' },
  { value: 'chat', label: '对话' },
  { value: 'api', label: 'API' },
]

export const DOC_STATUS_OPTIONS = [
  { value: '', label: '默认' },
  { value: 'all', label: '全部' },
  { value: 'active', label: '活跃' },
  { value: 'draft', label: '草稿' },
  { value: 'deprecated', label: '已弃用' },
]

const DOC_STATUS_LABELS: Record<string, string> = {
  active: '已嵌入',
  embedded: '已嵌入',
  pending: '处理中',
  draft: '草稿',
  deprecated: '已弃用',
  error: '错误',
  failed: '失败',
}

export const docStatusLabel = (status?: string): string => {
  if (!status) return ''
  return DOC_STATUS_LABELS[status] || status
}

export const docStatusTone = (status?: string): BadgeTone => {
  switch (status) {
    case 'active':
    case 'embedded':
      return 'ok'
    case 'pending':
    case 'draft':
      return 'warn'
    case 'error':
    case 'failed':
    case 'deprecated':
      return 'alert'
    default:
      return 'neutral'
  }
}

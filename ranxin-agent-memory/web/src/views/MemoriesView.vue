<template>
  <div class="flex flex-col lg:flex-row gap-6 items-start w-full">
    <!-- 左侧：检索与过滤面板 -->
    <div class="w-full lg:w-80 shrink-0 lg:sticky lg:top-4 flex flex-col gap-5">
      <!-- 标题与控制卡片 -->
      <div class="p-5 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] flex flex-col gap-4">
        <div class="flex items-center justify-between">
          <div class="flex items-baseline gap-2">
            <h2 class="text-base font-semibold text-[var(--color-text-primary)] flex items-center gap-2 m-0">
              <RIcon :icon="BulbOutline" :size="18" class="text-[var(--color-primary)]" />
              记忆池管理
            </h2>
          </div>
          <span class="text-xs text-[var(--color-text-muted)] bg-[var(--color-bg-pink)] px-2.5 py-0.5 rounded-full font-mono">{{ total }} 条</span>
        </div>
        
        <div class="flex gap-2">
          <button @click="refresh" :class="[tailwindStyle.btnOutline, 'w-full py-2 text-[13px] flex items-center justify-center gap-1.5']" :disabled="loading">
            <RIcon :icon="RefreshOutline" :size="14" /> 刷新数据
          </button>
        </div>
      </div>

      <!-- 检索与筛选选项 -->
      <div class="p-5 bg-[var(--color-bg-card)] border border-[rgba(147,112,219,0.25)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)]">
        <div class="flex items-center gap-2.5 mb-4">
          <RIcon :icon="SearchOutline" :size="16" class="text-[var(--color-secondary)]" />
          <h4 class="text-sm font-semibold text-[var(--color-text-primary)] m-0">检索与过滤</h4>
        </div>
        
        <div class="flex flex-col gap-4">
          <!-- 搜索输入框 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">搜索记忆内容</label>
            <div class="flex items-center gap-2 py-2 px-3 bg-[var(--color-bg-input)] border border-[var(--color-border-pink)] rounded-xl transition-[border-color] duration-300 focus-within:border-[var(--color-border-pink-hover)]">
              <input
                v-model="searchQuery"
                type="text"
                class="flex-1 bg-transparent border-none text-[var(--color-text-primary)] text-[13px] outline-none min-w-0 placeholder:text-[var(--color-text-muted)]"
                placeholder="回车或点击搜索..."
                @keyup.enter="handleSearch"
              />
              <button v-if="searchQuery" @click="clearSearch" class="bg-transparent border-none text-[var(--color-text-muted)] text-base cursor-pointer px-0.5 shrink-0 hover:text-[var(--color-primary)]">
                <RIcon :icon="CloseOutline" :size="14" />
              </button>
            </div>
            <button @click="handleSearch" :class="[tailwindStyle.btnPrimary, 'w-full py-2 text-[13px] mt-1']" :disabled="searching || !searchQuery">
              {{ searching ? '搜索中...' : '开始检索' }}
            </button>
          </div>

          <!-- 项目筛选 -->
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between">
              <label class="text-xs text-[var(--color-text-muted)] font-medium">所属项目</label>
              <button @click="loadProjects" class="bg-transparent border-none text-[var(--color-primary)] text-[11px] cursor-pointer hover:underline flex items-center gap-0.5" :disabled="loadingProjects">
                <RIcon :icon="RefreshOutline" :size="10" /> 同步
              </button>
            </div>
            <SelectOptions :model-value="projectName" @update:model-value="(val: string) => { projectName = val; onProjectChange(); }" :options="projectOptions" />
          </div>

          <!-- 类型过滤 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">记忆类型</label>
            <SelectOptions :model-value="filterKind" @update:model-value="(val: string) => filterKind = val" :options="kindOptions" />
          </div>

          <!-- 状态过滤 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">有效状态</label>
            <SelectOptions :model-value="filterStatus" @update:model-value="(val: string) => filterStatus = val" :options="statusOptions" />
          </div>

          <!-- 来源过滤 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">记忆来源</label>
            <SelectOptions :model-value="filterSource" @update:model-value="(val: string) => filterSource = val" :options="sourceOptions" />
          </div>

          <!-- 客户端名称 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">客户端名称 (Client Name)</label>
            <input 
              v-model="filterClientName" 
              type="text" 
              placeholder="输入客户端进行模糊筛选" 
              class="w-full px-3 py-2 bg-[rgba(0,0,0,0.4)] border border-[var(--color-bg-pink)] rounded-xl text-[var(--color-text-primary)] text-[13px] font-mono outline-none transition-colors duration-200 focus:border-[var(--color-primary)] placeholder:text-[#555570]" 
            />
          </div>

          <!-- 密钥标签 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">密钥标签 (API Key Label)</label>
            <input 
              v-model="filterApiKeyLabel" 
              type="text" 
              placeholder="输入密钥标签进行模糊筛选" 
              class="w-full px-3 py-2 bg-[rgba(0,0,0,0.4)] border border-[var(--color-bg-pink)] rounded-xl text-[var(--color-text-primary)] text-[13px] font-mono outline-none transition-colors duration-200 focus:border-[var(--color-primary)] placeholder:text-[#555570]" 
            />
          </div>
        </div>
      </div>
    </div>

    <!-- 右侧：记忆卡片列表与分页 -->
    <div class="flex-1 min-w-0 space-y-6 w-full">
      <!-- 搜索指示器 -->
      <div v-if="searchResults.length > 0" class="flex items-center gap-3 px-4 py-2 bg-[var(--color-bg-pink-subtle)] border border-[var(--color-border-pink)] rounded-xl text-[13px]">
        <span class="text-[var(--color-primary)] flex items-center gap-1.5 font-medium"><RIcon :icon="SearchOutline" :size="14" /> 检索结果</span>
        <span class="text-[var(--color-text-primary)]">{{ searchResults.length }} 条记忆</span>
        <button @click="clearSearch" class="bg-transparent border-none text-[var(--color-text-muted)] text-xs cursor-pointer ml-auto hover:text-[var(--color-primary)]">清除检索</button>
      </div>

      <!-- 加载状态 -->
      <div v-if="loading" class="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div class="shimmer-card" v-for="i in 4" :key="i"></div>
      </div>

      <!-- 暂无数据（空状态） -->
      <div v-else-if="displayMemories.length === 0" class="p-10 min-[1920px]:p-12 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] text-center">
        <RIcon :icon="searchQuery ? SearchOutline : BulbOutline" :size="48" class="text-[var(--color-primary)] opacity-30 mb-4 mx-auto" />
        <h3 class="text-base font-semibold text-[var(--color-text-primary)] m-0 mb-2">
          {{ searchQuery ? '未检索到匹配的记忆' : '暂无记忆数据' }}
        </h3>
        <p class="text-xs text-[var(--color-text-muted)] m-0 max-w-[280px] mx-auto leading-relaxed">
          {{ searchQuery ? '建议您更换搜索词或调整左侧的过滤选项重新检索。' : '系统尚无记录，可以通过 MCP 客户端或 API 写入新记忆。' }}
        </p>
      </div>

      <!-- 记忆列表网格 -->
      <div v-else class="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div
          v-for="(memory, idx) in displayMemories"
          :key="memory.id"
          class="group relative overflow-hidden p-5 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_rgba(255,143,163,0.15)] transition-all duration-300 flex flex-col h-44 cursor-pointer"
          :style="{ animationDelay: `${idx * 0.05}s` }"
          @click="openDetail(memory)"
        >
          <!-- 标签首栏 -->
          <div class="flex gap-1.5 mb-3 flex-wrap min-h-0">
            <span v-if="memory.project_name" class="text-[10px] font-semibold px-2 py-0.5 rounded-md text-[#4ade80] bg-[rgba(74,222,128,0.1)] border border-[rgba(74,222,128,0.15)]" title="项目">
              {{ memory.project_name }}
            </span>
            <span v-if="memory.client_name" class="text-[10px] font-semibold px-2 py-0.5 rounded-md text-[#60a5fa] bg-[rgba(96,165,250,0.1)] border border-[rgba(96,165,250,0.15)]" title="客户端">
              {{ memory.client_name }}
            </span>
            <span v-if="memory.api_key_label" class="text-[10px] font-semibold px-2 py-0.5 rounded-md text-[#c084fc] bg-[rgba(192,132,252,0.1)] border border-[rgba(192,132,252,0.15)]" title="API Key">
              {{ memory.api_key_label }}
            </span>
            <span v-if="memory.memory_kind" class="text-[10px] font-semibold px-2 py-0.5 rounded-md text-[var(--color-secondary-light)] bg-[rgba(147,112,219,0.15)] border border-[rgba(147,112,219,0.2)]" title="类型">
              {{ getKindLabel(memory.memory_kind) }}
            </span>
          </div>

          <!-- 内容主体 -->
          <div class="text-[13px] leading-[1.6] text-[var(--color-text-primary)] break-words flex-1 min-h-0 overflow-hidden [display:-webkit-box] [-webkit-line-clamp:3] [-webkit-box-orient:vertical]">
            {{ memory.content }}
          </div>

          <!-- 底部元信息 -->
          <div class="flex items-center justify-between mt-auto pt-3 border-t border-[rgba(255,255,255,0.05)]">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-[10px] text-[var(--color-text-muted)]">{{ formatDate(memory.created_at) }}</span>
              <span v-if="memory.credibility !== undefined" class="text-[10px] px-2 py-0.5 rounded-full border" :class="credClass(memory.credibility)">
                可信度 {{ (memory.credibility * 100).toFixed(0) }}%
              </span>
              <span v-if="memory.use_count !== undefined && memory.use_count > 0" class="text-[10px] font-medium text-[#9370db] bg-[rgba(147,112,219,0.1)] border border-[rgba(147,112,219,0.15)] px-2 py-0.5 rounded-full">
                使用 {{ memory.use_count }} 次
              </span>
            </div>
            <div class="flex items-center gap-2">
              <span v-if="memory.score !== undefined" class="text-[10px] font-semibold text-[#9370db] bg-[rgba(147,112,219,0.1)] px-2 py-0.5 rounded-full">
                相似度 {{ (memory.score * 100).toFixed(1) }}%
              </span>
              <button @click.stop="confirmDelete(memory)" class="bg-transparent border-none text-[var(--color-primary)] opacity-60 hover:opacity-100 text-[11px] font-semibold cursor-pointer transition-opacity duration-200 px-2 py-0.5 flex items-center gap-1">
                <RIcon :icon="TrashOutline" :size="12" /> 删除
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 分页器 -->
      <div v-if="totalPage > 1 && !searchQuery" class="flex items-center justify-center gap-4 pt-4">
        <button @click="prev" :disabled="page <= 1" :class="[tailwindStyle.btnOutline, 'px-5 py-2 text-[13px] flex items-center gap-1']">
          <RIcon :icon="ChevronBackOutline" :size="14" /> 上一页
        </button>
        <span class="text-[var(--color-text-muted)] text-[13px] font-mono">{{ page }} / {{ totalPage }}</span>
        <button @click="next" :disabled="finished" :class="[tailwindStyle.btnOutline, 'px-5 py-2 text-[13px] flex items-center gap-1']">
          下一页 <RIcon :icon="ChevronForwardOutline" :size="14" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useFunctionComponent } from '@stardev/fn-component-gen'
import { memoriesApi, projectApi } from '@/api'
import { usePagination } from '@/hooks/useApiControl'
import { formatDateShort } from '@/utils/dayjs'
import RIcon from '@/components/RIcon.vue'
import SelectOptions from '@/components/SelectOptions.vue'
import { BulbOutline, RefreshOutline, SearchOutline, CloseOutline, TrashOutline, ChevronBackOutline, ChevronForwardOutline } from '@vicons/ionicons5'

interface Memory {
  id: string
  project_name?: string
  content: string
  memory_kind?: string
  source?: string
  credibility?: number
  use_count?: number
  success_count?: number
  fail_count?: number
  metadata?: any
  created_at: string
  score?: number
  client_name?: string
  api_key_label?: string
}

interface ProjectItem {
  id: string
  name: string
  description?: string
  created_at?: string
}

const tailwindStyle = {
  card: 'rounded-2xl bg-[var(--color-bg-card)] border border-[var(--color-border-pink)]',
  btnPrimary: 'bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-deep)] text-white rounded-xl cursor-pointer transition-all duration-300 hover:shadow-[0_4px_15px_var(--color-shadow-pink)] disabled:opacity-50 disabled:cursor-not-allowed',
  btnOutline: 'bg-transparent border border-[var(--color-border-pink)] rounded-xl text-[var(--color-primary)] cursor-pointer transition-all duration-300 hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_var(--color-shadow-pink)] disabled:opacity-40 disabled:cursor-not-allowed',
  btnDanger: 'bg-gradient-to-br from-[#ff6b6b] to-[#c0392b] text-white rounded-xl px-4 py-2 cursor-pointer transition-all duration-300 shadow-[0_4px_15px_rgba(255,80,80,0.3)] hover:shadow-[0_6px_25px_rgba(255,80,80,0.4)] disabled:opacity-50 disabled:cursor-not-allowed',
  tag: 'text-[11px] px-2 py-0.5 rounded-[10px] whitespace-nowrap',
  filterChip: 'flex items-center gap-1.5 px-2.5 py-1 bg-[var(--color-bg-input)] border border-[var(--color-bg-pink)] rounded-[20px] transition-all duration-200',
}

const searchResults = ref<Memory[]>([])
const searching = ref(false)
const searchQuery = ref('')
const projectName = ref('')

const projectList = ref<ProjectItem[]>([])
const loadingProjects = ref(false)

const filterKind = ref('')
const filterStatus = ref('')
const filterSource = ref('')
const filterClientName = ref('')
const filterApiKeyLabel = ref('')

const projectOptions = computed(() => [
  { value: '', label: '全部项目' },
  ...projectList.value.map(p => ({ value: p.name, label: p.name })),
])

const kindOptions = [
  { value: '', label: '全部' },
  { value: 'user_fact', label: '用户事实' },
  { value: 'user_raw', label: '用户原始' },
  { value: 'design_philosophy', label: '设计哲学' },
  { value: 'architecture_decision', label: '架构决策' },
  { value: 'episodic_memory', label: '会话记忆' },
]

const getKindLabel = (kind?: string) => {
  if (!kind) return ''
  const opt = kindOptions.find(o => o.value === kind)
  return opt ? opt.label : kind
}

const statusOptions = [
  { value: '', label: '默认' },
  { value: 'all', label: '全部' },
  { value: 'active', label: '活跃' },
  { value: 'deprecated', label: '已弃用' },
]

const sourceOptions = [
  { value: '', label: '全部' },
  { value: 'chat', label: '对话' },
  { value: 'api', label: 'API' },
]

const buildFilterParams = () => ({
  projectName: projectName.value || undefined,
  kinds: filterKind.value || undefined,
  status: filterStatus.value || undefined,
  source: filterSource.value || undefined,
  clientName: filterClientName.value.trim() || undefined,
  apiKeyLabel: filterApiKeyLabel.value.trim() || undefined,
})

const {
  loading,
  run: runMemories,
  page,
  finished,
  list: memoryList,
  total,
  totalPage,
  next,
  prev,
  reload: reloadMemories,
  reset: resetPagination,
} = usePagination(
  (params: any) => memoriesApi.list(params).then(r => r.data),
  {
    defaultPageSize: 20,
    paramKeys: { page: 'pageNum', pageSize: 'pageSize' },
  }
)

const displayMemories = computed(() =>
  searchQuery.value ? searchResults.value : memoryList.value as Memory[]
)

const loadMemories = () => {
  runMemories(buildFilterParams())
}

const loadProjects = async () => {
  loadingProjects.value = true
  try {
    const response = await projectApi.listProjects()
    projectList.value = response.data.list || []
  } catch (e) {
    console.error('Failed to load projects:', e)
  } finally {
    loadingProjects.value = false
  }
}

const onProjectChange = () => {
  clearSearch()
  loadMemories()
}

const handleSearch = async () => {
  if (!searchQuery.value.trim()) return
  searching.value = true
  try {
    const kinds = filterKind.value || undefined
    const clientName = filterClientName.value.trim() || undefined
    const source = filterSource.value || undefined
    const apiKeyLabel = filterApiKeyLabel.value.trim() || undefined
    const status = filterStatus.value || undefined
    const response = await memoriesApi.search(
      searchQuery.value, 20, projectName.value || 'default',
      kinds, clientName, source, apiKeyLabel, status
    )
    searchResults.value = response.data.results || []
  } catch (e) {
    console.error('Search failed:', e)
  } finally {
    searching.value = false
  }
}

const clearSearch = () => {
  searchQuery.value = ''
  searchResults.value = []
}

const openDetail = async (memory: Memory) => {
  useFunctionComponent({
    component: (await import('@/components/popup/MemoryDetailPopup.vue')).default,
    props: {
      content: memory.content,
      id: memory.id,
      projectName: memory.project_name,
      clientName: memory.client_name,
      apiKeyLabel: memory.api_key_label,
      credibility: memory.credibility,
      useCount: memory.use_count,
      successCount: memory.success_count,
      failCount: memory.fail_count,
      createdAt: formatDate(memory.created_at),
      score: memory.score,
      metadata: memory.metadata,
    },
  })
}

const confirmDelete = async (memory: Memory) => {
  try {
    await useFunctionComponent({
      component: (await import('@/components/popup/MemoryDeletePopup.vue')).default,
      props: { memoryContent: memory.content },
    })
    await memoriesApi.delete(memory.id, projectName.value || 'default')
    reloadMemories()
  } catch {
    // user cancelled
  }
}

const refresh = () => {
  resetPagination()
  clearSearch()
  loadMemories()
}

const formatDate = (dateStr: string) => {
  if (!dateStr) return ''
  return formatDateShort(dateStr)
}

const credClass = (cred: number) => {
  if (cred >= 0.8) return 'text-[#4ade80] bg-[rgba(74,222,128,0.1)] border-[rgba(74,222,128,0.15)]'
  if (cred >= 0.5) return 'text-[#fbbf24] bg-[rgba(251,191,36,0.1)] border-[rgba(251,191,36,0.15)]'
  return 'text-[#f87171] bg-[rgba(248,113,113,0.1)] border-[rgba(248,113,113,0.15)]'
}

watch([filterKind, filterStatus, filterSource, filterClientName, filterApiKeyLabel], () => {
  if (!searchQuery.value) {
    loadMemories()
  }
})

onMounted(() => {
  loadProjects()
  loadMemories()
})
</script>

<style scoped>
@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.shimmer-card {
  height: 176px;
  border-radius: 16px;
  background: linear-gradient(90deg,
    rgba(20, 20, 40, 0.8) 25%,
    rgba(255, 143, 163, 0.08) 50%,
    rgba(20, 20, 40, 0.8) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}
</style>

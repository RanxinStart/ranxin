<template>
  <div class="flex flex-col lg:flex-row gap-6 items-start w-full">
    <!-- 左侧：项目切换与操作面板 -->
    <div class="w-full lg:w-80 shrink-0 lg:sticky lg:top-4 flex flex-col gap-5">
      <!-- 知识库标题与信息 -->
      <div class="p-5 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] flex flex-col gap-4">
        <div class="flex items-center justify-between">
          <div class="flex items-baseline gap-2">
            <h2 class="text-base font-semibold text-[var(--color-text-primary)] flex items-center gap-2 m-0">
              <RIcon :icon="BookOutline" :size="18" class="text-[var(--color-primary)]" />
              项目知识库
            </h2>
          </div>
          <span class="text-xs text-[var(--color-text-muted)] bg-[var(--color-bg-pink)] px-2.5 py-0.5 rounded-full font-mono">{{ total }} 篇</span>
        </div>

        <!-- 当前选择项目指示 -->
        <div v-if="projectName" class="flex flex-col gap-1.5 p-3.5 bg-[var(--color-bg-input-dark)] border border-[rgba(255,143,163,0.08)] rounded-xl">
          <span class="text-[10px] text-[var(--color-text-muted)] font-medium">当前活动项目</span>
          <span class="text-sm font-semibold text-[var(--color-secondary-light)] break-all">{{ projectName }}</span>
        </div>

        <div class="flex flex-col gap-2">
          <!-- 刷新项目 -->
          <button @click="refresh" :class="[tailwindStyle.btnOutline, 'w-full py-2 text-[13px] flex items-center justify-center gap-1.5']" :disabled="loading">
            <RIcon :icon="RefreshOutline" :size="14" /> 刷新数据
          </button>
        </div>
      </div>

      <!-- 项目与筛选配置卡片 -->
      <div class="p-5 bg-[var(--color-bg-card)] border border-[rgba(147,112,219,0.25)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] flex flex-col gap-4">
        <div class="flex items-center gap-2 mb-1">
          <RIcon :icon="SearchOutline" :size="16" class="text-[var(--color-secondary)]" />
          <h4 class="text-sm font-semibold text-[var(--color-text-primary)] m-0">选择项目与检索</h4>
        </div>

        <div class="flex flex-col gap-4">
          <!-- 项目选择下拉框 -->
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between">
              <label class="text-xs text-[var(--color-text-muted)] font-medium">切换项目</label>
              <button @click="loadProjects" class="bg-transparent border-none text-[var(--color-primary)] text-[11px] cursor-pointer hover:underline flex items-center gap-0.5" :disabled="loadingProjects">
                <RIcon :icon="RefreshOutline" :size="10" /> 同步
              </button>
            </div>
            <SelectOptions :model-value="projectName" @update:model-value="(val: string) => { projectName = val; onProjectChange(); }" :options="projectOptions" />
          </div>

          <!-- 文档检索输入框 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">检索文档内容</label>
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

          <!-- 状态过滤 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">文档状态</label>
            <SelectOptions :model-value="filterStatus" @update:model-value="(val: string) => filterStatus = val" :options="docStatusOptions" />
          </div>
        </div>
      </div>

      <!-- 操作面板卡片 -->
      <div class="p-5 bg-[var(--color-bg-card)] border border-[rgba(80,200,120,0.25)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] flex flex-col gap-3">
        <div class="flex items-center gap-2 mb-1">
          <RIcon :icon="AddCircleOutline" :size="16" class="text-emerald-400" />
          <h4 class="text-sm font-semibold text-[var(--color-text-primary)] m-0">快捷操作面板</h4>
        </div>

        <button @click="toggleCreateProject" :class="[tailwindStyle.btnOutline, 'w-full py-2 text-[13px] flex items-center justify-center gap-1.5']">
          <RIcon :icon="AddCircleOutline" :size="14" /> 新建项目库
        </button>

        <button v-if="projectName" @click="toggleUpload" :class="[tailwindStyle.btnOutline, 'w-full py-2 text-[13px] flex items-center justify-center gap-1.5']">
          <RIcon v-if="showUpload" :icon="ChevronUpOutline" :size="14" />
          <RIcon v-else :icon="CloudUploadOutline" :size="14" />
          {{ showUpload ? '收起上传表单' : '上传知识文档' }}
        </button>

        <button v-if="projectName && projectName !== 'default'" @click="confirmDeleteProject" :class="[tailwindStyle.btnDanger, 'w-full py-2 text-[13px] flex items-center justify-center gap-1.5']">
          <RIcon :icon="TrashOutline" :size="14" /> 删除当前项目
        </button>
      </div>

      <!-- 新建项目表单 (在左侧栏展开) -->
      <div v-if="showCreateProject" class="p-5 bg-[var(--color-bg-card)] border border-[var(--color-primary)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.4)] flex flex-col gap-4 animate-fade-in">
        <h4 class="text-sm font-semibold text-[var(--color-text-primary)] m-0 flex items-center gap-1.5">
          <RIcon :icon="AddCircleOutline" :size="15" class="text-[var(--color-primary)]" />
          新建项目
        </h4>
        <div class="flex flex-col gap-1.5">
          <label class="text-xs text-[var(--color-text-muted)] font-medium">项目库名称</label>
          <input
            v-model="newProjectName"
            type="text"
            class="w-full px-3 py-2 bg-[rgba(0,0,0,0.4)] border border-[var(--color-bg-pink)] rounded-xl text-[var(--color-text-primary)] text-[13px] font-mono outline-none transition-colors duration-200 focus:border-[var(--color-primary)] placeholder:text-[#555570]"
            placeholder="如 my-web-project"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <label class="text-xs text-[var(--color-text-muted)] font-medium">项目库描述</label>
          <input
            v-model="newProjectDesc"
            type="text"
            class="w-full px-3 py-2 bg-[rgba(0,0,0,0.4)] border border-[var(--color-bg-pink)] rounded-xl text-[var(--color-text-primary)] text-[13px] outline-none transition-colors duration-200 focus:border-[var(--color-primary)] placeholder:text-[#555570]"
            placeholder="项目文档及知识背景描述"
          />
        </div>
        <div class="flex justify-end gap-2.5 pt-1.5">
          <button @click="showCreateProject = false" class="px-3.5 py-1.5 bg-transparent border border-[var(--color-border-pink)] rounded-lg text-xs text-[var(--color-text-muted)] cursor-pointer hover:text-[var(--color-text-primary)] transition-colors">取消</button>
          <button @click="handleCreateProject" :class="[tailwindStyle.btnPrimary, '!px-4.5 !py-1.5 !text-xs !rounded-lg']" :disabled="creatingProject || !newProjectName.trim()">
            {{ creatingProject ? '创建中...' : '确认创建' }}
          </button>
        </div>
      </div>

      <!-- 上传文档表单 (在左侧栏展开) -->
      <div v-if="showUpload" class="p-5 bg-[var(--color-bg-card)] border border-[var(--color-primary)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.4)] flex flex-col gap-4 animate-fade-in">
        <h4 class="text-sm font-semibold text-[var(--color-text-primary)] m-0 flex items-center gap-1.5">
          <RIcon :icon="CloudUploadOutline" :size="15" class="text-[var(--color-primary)]" />
          上传文档
        </h4>
        <div class="flex flex-col gap-1.5">
          <label class="text-xs text-[var(--color-text-muted)] font-medium">文档标题</label>
          <input
            v-model="uploadTitle"
            type="text"
            class="w-full px-3 py-2 bg-[rgba(0,0,0,0.4)] border border-[var(--color-bg-pink)] rounded-xl text-[var(--color-text-primary)] text-[13px] outline-none transition-colors duration-200 focus:border-[var(--color-primary)] placeholder:text-[#555570]"
            placeholder="请输入文档标题"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <label class="text-xs text-[var(--color-text-muted)] font-medium">文档内容 (Markdown格式)</label>
          <textarea
            v-model="uploadContent"
            class="w-full px-3 py-2 bg-[rgba(0,0,0,0.5)] border border-[var(--color-bg-pink)] rounded-xl text-[var(--color-text-primary)] text-[13px] font-mono outline-none resize-y min-h-[160px] transition-colors duration-200 focus:border-[var(--color-primary)] placeholder:text-[#555570]"
            rows="8"
            placeholder="粘贴Markdown文档内容，系统将自动进行分块语义嵌入..."
          ></textarea>
        </div>
        <div class="flex justify-end gap-2.5 pt-1.5">
          <button @click="showUpload = false" class="px-3.5 py-1.5 bg-transparent border border-[var(--color-border-pink)] rounded-lg text-xs text-[var(--color-text-muted)] cursor-pointer hover:text-[var(--color-text-primary)] transition-colors">取消</button>
          <button @click="handleUpload" :class="[tailwindStyle.btnPrimary, '!px-4.5 !py-1.5 !text-xs !rounded-lg']" :disabled="uploading || !uploadContent">
            {{ uploading ? '正在解析...' : '确认上传' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 右侧：项目库网格 或 项目内部文档列表 -->
    <div class="flex-1 min-w-0 space-y-6 w-full">
      <!-- 搜索指示器 -->
      <div v-if="searchResults.length > 0" class="flex items-center gap-3 px-4 py-2 bg-[var(--color-bg-pink-subtle)] border border-[var(--color-border-pink)] rounded-xl text-[13px]">
        <span class="text-[var(--color-primary)] flex items-center gap-1.5 font-medium"><RIcon :icon="SearchOutline" :size="14" /> 检索结果</span>
        <span class="text-[var(--color-text-primary)]">{{ searchResults.length }} 篇文档</span>
        <button @click="clearSearch" class="bg-transparent border-none text-[var(--color-text-muted)] text-xs cursor-pointer ml-auto hover:text-[var(--color-primary)]">清除检索</button>
      </div>

      <!-- 全部项目大网格 (未选择具体项目且非检索状态) -->
      <div v-if="!projectName && !searchQuery" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        <div
          v-for="(proj, idx) in projectList"
          :key="proj.id"
          class="group relative overflow-hidden p-5 bg-[var(--color-bg-card)] border border-[rgba(147,112,219,0.25)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] transition-all duration-300 hover:border-[var(--color-secondary)] hover:shadow-[0_0_15px_rgba(147,112,219,0.15)] flex flex-col justify-between h-40 cursor-pointer"
          @click="selectProject(proj.name)"
        >
          <div class="flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <h4 class="text-[15px] font-semibold text-[var(--color-text-primary)] m-0 group-hover:text-[var(--color-secondary-light)] transition-colors duration-200">{{ proj.name }}</h4>
              <RIcon :icon="ArrowForwardOutline" :size="14" class="text-[var(--color-secondary-light)] opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all duration-300" />
            </div>
            <p v-if="proj.description" class="text-[13px] text-[var(--color-text-muted)] m-0 leading-relaxed overflow-hidden text-ellipsis whitespace-nowrap">{{ proj.description }}</p>
            <p v-else class="text-[13px] italic text-[rgba(232,232,240,0.25)] m-0">暂无该项目库背景介绍</p>
          </div>
          <div class="flex items-center justify-between pt-3 border-t border-[rgba(255,255,255,0.04)] mt-auto">
            <span class="text-[10px] text-[var(--color-text-muted)] font-mono">{{ formatDate(proj.created_at || '') }}</span>
            <span class="text-[10px] font-medium text-[var(--color-secondary-light)] bg-[rgba(147,112,219,0.1)] px-2 py-0.5 rounded-full border border-[rgba(147,112,219,0.15)]">浏览库</span>
          </div>
        </div>
      </div>

      <!-- 加载状态 -->
      <div v-else-if="loading" class="space-y-4">
        <div class="shimmer-card" v-for="i in 3" :key="i"></div>
      </div>

      <!-- 暂无文档 (空状态) -->
      <div v-else-if="displayDocuments.length === 0 && !searchQuery" class="p-10 min-[1920px]:p-12 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] text-center">
        <RIcon :icon="BookOutline" :size="48" class="text-[var(--color-primary)] opacity-30 mb-4 mx-auto" />
        <h3 class="text-base font-semibold text-[var(--color-text-primary)] m-0 mb-2">项目库尚无文档</h3>
        <p class="text-xs text-[var(--color-text-muted)] m-0 max-w-[320px] mx-auto leading-relaxed">
          该项目库暂未上传任何参考背景文档。您可以点击左侧快捷栏「上传知识文档」进行 Markdown 上传。
        </p>
      </div>

      <!-- 检索空状态 -->
      <div v-else-if="displayDocuments.length === 0 && searchQuery" class="p-10 min-[1920px]:p-12 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] text-center">
        <RIcon :icon="SearchOutline" :size="48" class="text-[var(--color-primary)] opacity-30 mb-4 mx-auto" />
        <h3 class="text-base font-semibold text-[var(--color-text-primary)] m-0 mb-2">未检索到项目知识</h3>
        <p class="text-xs text-[var(--color-text-muted)] m-0 max-w-[280px] mx-auto leading-relaxed">
          未能在当前项目库中查找到匹配内容，请尝试精简检索关键词或检查所属项目。
        </p>
      </div>

      <!-- 文档列表 -->
      <div v-else class="flex flex-col gap-4">
        <div
          v-for="(doc, idx) in displayDocuments"
          :key="doc.doc_id || idx"
          class="group relative overflow-hidden p-5 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_rgba(255,143,163,0.15)] transition-all duration-300 flex flex-col gap-3.5 cursor-pointer"
          @click="openDetail(doc)"
        >
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <h4 class="text-[15px] font-semibold text-[var(--color-text-primary)] m-0 overflow-hidden text-ellipsis whitespace-nowrap max-w-[500px] group-hover:text-[var(--color-primary)] transition-colors duration-200">
                {{ doc.title || '未命名文档' }}
              </h4>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="text-[10px] font-semibold text-[var(--color-secondary-light)] bg-[rgba(147,112,219,0.1)] border border-[rgba(147,112,219,0.15)] px-2.5 py-0.5 rounded-full">{{ doc.chunk_count }} 语义分块</span>
              <span v-if="doc.status" class="text-[10px] font-bold px-2.5 py-0.5 rounded-full border" :class="{
                'text-[#4ade80] bg-[rgba(74,222,128,0.1)] border-[rgba(74,222,128,0.15)]': doc.status === 'active',
                'text-[#f87171] bg-[rgba(248,113,113,0.1)] border-[rgba(248,113,113,0.15)]': doc.status === 'deprecated',
                'text-[#fbbf24] bg-[rgba(251,191,36,0.1)] border-[rgba(251,191,36,0.15)]': doc.status === 'draft',
              }">
                {{ doc.status.toUpperCase() }}
              </span>
            </div>
          </div>

          <div class="flex items-center justify-between flex-wrap gap-2 pt-2.5 border-t border-[rgba(255,255,255,0.05)] mt-1">
            <div class="flex items-center gap-3 flex-wrap text-[11px] text-[var(--color-text-muted)]">
              <span>创建：{{ formatDate(doc.created_at) }}</span>
              <span v-if="doc.updated_at && doc.updated_at !== doc.created_at">
                更新：{{ formatDate(doc.updated_at) }}
              </span>
            </div>
            <div class="flex items-center gap-2">
              <button @click.stop="confirmDelete(doc)" class="bg-transparent border-none text-[var(--color-primary)] opacity-60 hover:opacity-100 text-[11px] font-semibold cursor-pointer transition-opacity duration-200 px-2 py-0.5 flex items-center gap-1">
                <RIcon :icon="TrashOutline" :size="12" /> 删除文档
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 分页组件 -->
      <div v-if="totalPage > 1 && !searchQuery && projectName" class="flex items-center justify-center gap-4 pt-4">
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
import { projectApi } from '@/api'
import { usePagination } from '@/hooks/useApiControl'
import { formatDateShort } from '@/utils/dayjs'
import { useFunctionComponent } from '@stardev/fn-component-gen'
import RIcon from '@/components/RIcon.vue'
import SelectOptions from '@/components/SelectOptions.vue'
import { 
  BookOutline, 
  AddCircleOutline, 
  ChevronUpOutline, 
  CloudUploadOutline, 
  TrashOutline, 
  RefreshOutline, 
  SearchOutline, 
  CloseOutline, 
  ArrowForwardOutline, 
  ChevronBackOutline, 
  ChevronForwardOutline 
} from '@vicons/ionicons5'

interface ProjectDocument {
  doc_id: string
  title: string
  status: string
  chunk_count: number
  created_at: string
  updated_at: string
}

interface ProjectChunk {
  id: string
  content: string
  metadata: any
  memory_kind?: string
  created_at: string
}

interface ProjectItem {
  id: string
  name: string
  description?: string
  created_at?: string
}

const tailwindStyle = {
  card: 'bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)]',
  btnPrimary: 'bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-deep)] text-white rounded-xl px-4 py-2 text-sm font-medium cursor-pointer transition-all duration-300 hover:shadow-[0_4px_15px_var(--color-shadow-pink)] disabled:opacity-50 disabled:cursor-not-allowed',
  btnOutline: 'bg-transparent border border-[var(--color-border-pink)] rounded-xl text-[var(--color-primary)] px-4 py-2 text-sm font-medium cursor-pointer transition-all duration-300 hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_var(--color-shadow-pink)] disabled:opacity-40 disabled:cursor-not-allowed',
  btnDanger: 'bg-transparent border border-[rgba(248,113,113,0.3)] text-[#f87171] rounded-xl px-4 py-2 text-sm font-medium cursor-pointer transition-all duration-300 hover:bg-[rgba(248,113,113,0.1)] hover:border-[#f87171] disabled:opacity-50 disabled:cursor-not-allowed',
  filterChip: 'flex items-center gap-1.5 px-2.5 py-1 bg-[var(--color-bg-input)] border border-[var(--color-bg-pink-subtle)] rounded-[20px] transition-all duration-200',
}

const searchResults = ref<ProjectDocument[]>([])
const searching = ref(false)
const searchQuery = ref('')
const projectName = ref('')
const projectList = ref<ProjectItem[]>([])
const loadingProjects = ref(false)

const filterStatus = ref('')

const projectOptions = computed(() => [
  { value: '', label: '全部项目库' },
  ...projectList.value.map(p => ({ value: p.name, label: p.name })),
])

const docStatusOptions = [
  { value: '', label: '默认' },
  { value: 'all', label: '全部' },
  { value: 'active', label: '活跃' },
  { value: 'draft', label: '草稿' },
  { value: 'deprecated', label: '已弃用' },
]

const buildFilterParams = () => ({
  projectName: projectName.value || 'default',
  status: filterStatus.value || undefined,
})

const {
  loading,
  run: runDocuments,
  page,
  finished,
  list: documentList,
  total,
  totalPage,
  next,
  prev,
  reload: reloadDocuments,
  reset: resetPagination,
} = usePagination(
  (params: any) => projectApi.listDocuments(params).then(r => r.data),
  {
    defaultPageSize: 20,
    paramKeys: { page: 'pageNum', pageSize: 'pageSize' },
  }
)

const showUpload = ref(false)
const uploadTitle = ref('')
const uploadContent = ref('')
const uploading = ref(false)

const showCreateProject = ref(false)
const newProjectName = ref('')
const newProjectDesc = ref('')
const creatingProject = ref(false)

const displayDocuments = computed(() =>
  searchQuery.value ? searchResults.value : documentList.value as ProjectDocument[]
)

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

const loadDocuments = () => {
  runDocuments(buildFilterParams())
}

const onProjectChange = () => {
  clearSearch()
  if (projectName.value) {
    loadDocuments()
  }
}

const selectProject = (name: string) => {
  projectName.value = name
  clearSearch()
  loadDocuments()
}

const handleSearch = async () => {
  if (!searchQuery.value.trim()) return
  searching.value = true
  try {
    const status = filterStatus.value || undefined
    const response = await projectApi.searchDocuments(
      projectName.value, searchQuery.value, 20,
      undefined, undefined, undefined, undefined, status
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

const toggleUpload = () => {
  showUpload.value = !showUpload.value
  if (showUpload.value) {
    showCreateProject.value = false
  } else {
    uploadTitle.value = ''
    uploadContent.value = ''
  }
}

const toggleCreateProject = () => {
  showCreateProject.value = !showCreateProject.value
  if (showCreateProject.value) {
    showUpload.value = false
  } else {
    newProjectName.value = ''
    newProjectDesc.value = ''
  }
}

const handleCreateProject = async () => {
  if (!newProjectName.value.trim()) return
  creatingProject.value = true
  const createdName = newProjectName.value.trim()
  try {
    await projectApi.createProject(createdName, newProjectDesc.value.trim())
    newProjectName.value = ''
    newProjectDesc.value = ''
    showCreateProject.value = false
    await loadProjects()
    projectName.value = createdName
    loadDocuments()
  } catch (e: any) {
    const msg = e?.response?.data?.detail || '创建失败'
    alert(msg)
  } finally {
    creatingProject.value = false
  }
}

const handleUpload = async () => {
  if (!uploadContent.value.trim()) return
  uploading.value = true
  try {
    await projectApi.uploadDocument(projectName.value, uploadContent.value, uploadTitle.value)
    uploadTitle.value = ''
    uploadContent.value = ''
    showUpload.value = false
    loadDocuments()
  } catch (e) {
    console.error('Upload failed:', e)
  } finally {
    uploading.value = false
  }
}

const openDetail = async (doc: ProjectDocument) => {
  let chunks: ProjectChunk[] = []
  try {
    const response = await projectApi.getDocumentDetail(projectName.value, doc.doc_id)
    chunks = response.data.chunks || []
  } catch (e) {
    console.error('Failed to load document detail:', e)
  }
  useFunctionComponent({
    component: (await import('@/components/popup/DocDetailPopup.vue')).default,
    props: {
      docTitle: doc.title || '未命名文档',
      chunkCount: doc.chunk_count,
      status: doc.status,
      createdAt: formatDate(doc.created_at),
      chunks,
    },
  })
}

const confirmDelete = async (doc: ProjectDocument) => {
  try {
    await useFunctionComponent({
      component: (await import('@/components/popup/DocDeletePopup.vue')).default,
      props: { docTitle: doc.title || '未命名', chunkCount: doc.chunk_count },
    })
    await projectApi.deleteDocument(projectName.value, doc.doc_id, true)
    reloadDocuments()
  } catch {}
}

const confirmDeleteProject = async () => {
  try {
    await useFunctionComponent({
      component: (await import('@/components/popup/ProjectDeletePopup.vue')).default,
      props: { projectName: projectName.value },
    })
    await projectApi.deleteProject(projectName.value)
    projectName.value = ''
    await loadProjects()
  } catch {}
}

const refresh = () => {
  resetPagination()
  clearSearch()
  if (projectName.value) {
    loadDocuments()
  } else {
    loadProjects()
  }
}

const formatDate = (dateStr: string) => {
  if (!dateStr) return ''
  return formatDateShort(dateStr)
}

watch([filterStatus], () => {
  if (!searchQuery.value) {
    loadDocuments()
  }
})

onMounted(() => {
  loadProjects()
  loadDocuments()
})
</script>

<style scoped>
.shimmer-card {
  height: 96px;
  border-radius: 16px;
  background: linear-gradient(90deg,
    rgba(20, 20, 40, 0.8) 25%,
    rgba(255, 143, 163, 0.08) 50%,
    rgba(20, 20, 40, 0.8) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

@keyframes shimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}

.animate-fade-in {
  animation: fadeIn 0.3s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>

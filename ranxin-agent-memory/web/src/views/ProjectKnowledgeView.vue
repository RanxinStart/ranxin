<template>
  <div class="kn">
    <GSectionHeading
      eyebrow="Volume II"
      title="项目知识库"
      description="每个项目一个独立知识库，文档按语义分块后供 MCP 检索。项目名即 project_name，跨项目互不可见。"
    >
      <template #actions>
        <GBadge tone="sky" dot>{{ projectName ? total : projects.length }} {{ projectName ? '篇' : '库' }}</GBadge>
        <GButton variant="ghost" :icon="RefreshOutline" :loading="loading || loadingProjects" @click="refresh">
          刷新
        </GButton>
      </template>
    </GSectionHeading>

    <div class="kn__body">
      <!-- 操作栏 -->
      <aside class="kn__aside">
        <GSurface padding="md" class="kn__panel">
          <div class="kn__panel-head">
            <span class="label-caps">当前项目</span>
            <button
              v-if="projectName"
              type="button"
              class="kn__link"
              @click="backToProjects"
            >
              返回全部
            </button>
          </div>

          <div class="kn__current" :class="{ 'is-empty': !projectName }">
            <span class="kn__current-name">{{ projectName || '未选择项目库' }}</span>
            <span class="kn__current-hint">
              {{ projectName ? '正在浏览该项目下的文档' : '从右侧格子或下方下拉选择一个库' }}
            </span>
          </div>

          <GField label="切换项目库">
            <GSelect
              :model-value="projectName"
              :options="projectOptions"
              placeholder="选择项目库"
              @update:model-value="selectProject"
            />
          </GField>
        </GSurface>

        <GFilterPanel label="检索与筛选">
          <GField
            label="检索文档"
            :hint="projectName ? '' : '需要先选定一个项目库，检索范围为该库内的分块'"
          >
            <GInput
              v-model="searchQuery"
              :icon="SearchOutline"
              :placeholder="projectName ? '描述要查找的内容' : '请先选择项目库'"
              clearable
              :disabled="!projectName"
              @keyup.enter="handleSearch"
            />
            <GButton
              variant="primary"
              block
              :loading="searching"
              :disabled="!projectName || !searchQuery.trim()"
              @click="handleSearch"
            >
              开始检索
            </GButton>
          </GField>

          <GField label="文档状态">
            <GSelect v-model="filterStatus" :options="DOC_STATUS_OPTIONS" :disabled="!projectName" />
          </GField>
        </GFilterPanel>

        <GSurface padding="md" class="kn__panel">
          <span class="label-caps">操作</span>
          <div class="kn__actions">
            <GButton variant="ghost" block :icon="AddCircleOutline" @click="openCreateDialog">
              新建项目库
            </GButton>
            <GButton
              variant="ghost"
              block
              :icon="CloudUploadOutline"
              :disabled="!projectName"
              @click="openUploadDialog"
            >
              上传知识文档
            </GButton>
            <GButton
              v-if="projectName && projectName !== 'default'"
              variant="danger"
              block
              :icon="TrashOutline"
              @click="confirmDeleteProject"
            >
              删除当前项目库
            </GButton>
          </div>
        </GSurface>
      </aside>

      <!-- 内容区 -->
      <section class="kn__main">
        <div v-if="searchQuery" class="kn__notice">
          <span class="kn__notice-mark" aria-hidden="true" />
          <span class="kn__notice-text">
            检索「{{ searchQuery }}」命中 <b>{{ searchResults.length }}</b> 段
          </span>
          <button type="button" class="kn__notice-close" @click="clearSearch">清除</button>
        </div>

        <!-- 项目库总览 -->
        <template v-if="!projectName && !searchQuery">
          <div v-if="loadingProjects" class="kn__projects">
            <GSkeleton v-for="i in 6" :key="i" :height="132" />
          </div>

          <GEmpty
            v-else-if="projects.length === 0"
            :icon="BookOutline"
            title="还没有项目库"
            description="先新建一个项目库，再上传 Markdown 背景文档；AI 会在写作与规划时检索这些内容。"
          >
            <GButton variant="primary" :icon="AddCircleOutline" @click="openCreateDialog">
              新建项目库
            </GButton>
          </GEmpty>

          <div v-else class="kn__projects">
            <button
              v-for="(proj, index) in projects"
              :key="proj.id"
              type="button"
              class="kn__project"
              :style="{ animationDelay: `${Math.min(index, 8) * 26}ms` }"
              @click="selectProject(proj.name)"
            >
              <span class="kn__project-top">
                <span class="kn__project-name">{{ proj.name }}</span>
                <RIcon :icon="ArrowForwardOutline" :size="13" class="kn__project-arrow" />
              </span>
              <span class="kn__project-desc">{{ proj.description || '暂无项目背景描述' }}</span>
              <span class="kn__project-meta">{{ formatDate(proj.created_at || '') || '—' }}</span>
            </button>
          </div>
        </template>

        <!-- 文档列表 -->
        <template v-else>
          <div v-if="loading" class="kn__docs">
            <GSkeleton v-for="i in 3" :key="i" :height="92" />
          </div>

          <GEmpty
            v-else-if="displayDocuments.length === 0"
            :icon="searchQuery ? SearchOutline : BookOutline"
            :title="searchQuery ? '没有匹配的段落' : '这个项目库还没有文档'"
            :description="
              searchQuery
                ? '换一种说法，或调整左侧的文档状态筛选。'
                : '上传 Markdown 文档后，系统会自动分块并建立语义索引。'
            "
          />

          <div v-else class="kn__docs">
            <article
              v-for="doc in displayDocuments"
              :key="doc.doc_id"
              class="kn__doc"
              role="button"
              tabindex="0"
              @click="openDetail(doc)"
              @keydown.enter.prevent="openDetail(doc)"
            >
              <div class="kn__doc-head">
                <h3 class="kn__doc-title">{{ doc.title || '未命名文档' }}</h3>
                <div class="kn__doc-badges">
                  <GBadge tone="violet">{{ doc.chunk_count }} 分块</GBadge>
                  <GBadge v-if="doc.status" :tone="docStatusTone(doc.status)">
                    {{ docStatusLabel(doc.status) }}
                  </GBadge>
                </div>
              </div>

              <div class="kn__doc-foot">
                <span>创建 {{ formatDate(doc.created_at) }}</span>
                <span v-if="doc.updated_at && doc.updated_at !== doc.created_at">
                  更新 {{ formatDate(doc.updated_at) }}
                </span>
                <button type="button" class="kn__doc-delete" @click.stop="confirmDelete(doc)">
                  <RIcon :icon="TrashOutline" :size="12" />
                  删除文档
                </button>
              </div>
            </article>
          </div>

          <GPager
            v-if="!searchQuery && projectName && totalPage > 1"
            :page="page"
            :total-page="totalPage"
            :disabled="loading"
            @prev="prev"
            @next="next"
          />
        </template>
      </section>
    </div>

    <!-- 新建项目库 -->
    <GDialog v-model:show="showCreate" title="新建项目库" size="sm">
      <div class="kn__form">
        <GField
          label="项目库名称"
          hint="建议用 git 仓库名 + 首个 commit 短哈希，例如 my-app-a1b2c3d；同一项目请保持一致。"
        >
          <GInput v-model="newProjectName" mono placeholder="my-app-a1b2c3d" />
        </GField>
        <GField label="项目库描述">
          <GTextarea v-model="newProjectDesc" :rows="3" placeholder="一句话说明这个项目的知识背景" />
        </GField>
        <p v-if="createError" class="kn__error">{{ createError }}</p>
      </div>
      <template #footer>
        <GButton variant="ghost" @click="showCreate = false">取消</GButton>
        <GButton
          variant="primary"
          :loading="creatingProject"
          :disabled="!newProjectName.trim()"
          @click="handleCreateProject"
        >
          确认创建
        </GButton>
      </template>
    </GDialog>

    <!-- 上传文档 -->
    <GDialog v-model:show="showUpload" :title="`上传到 ${projectName || '项目库'}`" size="lg">
      <div class="kn__form">
        <GField label="文档标题">
          <GInput v-model="uploadTitle" placeholder="例如：架构决策记录 / 接口约定" />
        </GField>
        <GField label="文档内容" hint="支持 Markdown。提交后系统会自动分块并写入语义索引。">
          <GTextarea
            v-model="uploadContent"
            :rows="12"
            mono
            placeholder="粘贴 Markdown 文档内容…"
          />
        </GField>
        <p v-if="uploadError" class="kn__error">{{ uploadError }}</p>
      </div>
      <template #footer>
        <GButton variant="ghost" @click="showUpload = false">取消</GButton>
        <GButton
          variant="primary"
          :loading="uploading"
          :disabled="!uploadContent.trim()"
          @click="handleUpload"
        >
          确认上传
        </GButton>
      </template>
    </GDialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useFunctionComponent } from '@stardev/fn-component-gen'
import GSectionHeading from '@/components/ui/GSectionHeading.vue'
import GSurface from '@/components/ui/GSurface.vue'
import GButton from '@/components/ui/GButton.vue'
import GBadge from '@/components/ui/GBadge.vue'
import GField from '@/components/ui/GField.vue'
import GInput from '@/components/ui/GInput.vue'
import GTextarea from '@/components/ui/GTextarea.vue'
import GSelect from '@/components/ui/GSelect.vue'
import GFilterPanel from '@/components/ui/GFilterPanel.vue'
import GDialog from '@/components/ui/GDialog.vue'
import GEmpty from '@/components/ui/GEmpty.vue'
import GSkeleton from '@/components/ui/GSkeleton.vue'
import GPager from '@/components/ui/GPager.vue'
import RIcon from '@/components/RIcon.vue'
import {
  AddCircleOutline,
  ArrowForwardOutline,
  BookOutline,
  CloudUploadOutline,
  RefreshOutline,
  SearchOutline,
  TrashOutline,
} from '@vicons/ionicons5'
import { projectApi } from '@/api'
import { usePagination } from '@/hooks/useApiControl'
import { useProjects } from '@/composables/useProjects'
import { formatDateShort } from '@/utils/dayjs'
import { DOC_STATUS_OPTIONS, docStatusLabel, docStatusTone } from '@/utils/meta'
import type { ProjectDocument } from '@/types'

const searchResults = ref<ProjectDocument[]>([])
const searching = ref(false)
const searchQuery = ref('')
const projectName = ref('')
const filterStatus = ref('')

const {
  projects,
  loading: loadingProjects,
  options: projectOptions,
  load: loadProjects,
} = useProjects('全部项目库')

const {
  loading,
  run: runDocuments,
  page,
  list: documentList,
  total,
  totalPage,
  next,
  prev,
  reload: reloadDocuments,
  reset: resetPagination,
} = usePagination(
  (params: any) => projectApi.listDocuments(params).then(response => response.data),
  {
    defaultPageSize: 20,
    paramKeys: { page: 'pageNum', pageSize: 'pageSize' },
  },
)

const showUpload = ref(false)
const uploadTitle = ref('')
const uploadContent = ref('')
const uploading = ref(false)
const uploadError = ref('')

const showCreate = ref(false)
const newProjectName = ref('')
const newProjectDesc = ref('')
const creatingProject = ref(false)
const createError = ref('')

const displayDocuments = computed<ProjectDocument[]>(() =>
  searchQuery.value ? searchResults.value : (documentList.value as ProjectDocument[]),
)

const loadDocuments = () => {
  if (!projectName.value) return
  runDocuments({
    projectName: projectName.value,
    status: filterStatus.value || undefined,
  })
}

const selectProject = (name: string) => {
  projectName.value = name
  clearSearch()
  if (name) {
    loadDocuments()
  }
}

const backToProjects = () => {
  projectName.value = ''
  clearSearch()
  resetPagination()
}

const handleSearch = async () => {
  const query = searchQuery.value.trim()
  if (!query || !projectName.value) return

  searching.value = true
  try {
    const response = await projectApi.searchDocuments(
      projectName.value,
      query,
      20,
      undefined,
      undefined,
      undefined,
      undefined,
      filterStatus.value || undefined,
    )
    searchResults.value = response.data.results || []
  } catch (error) {
    console.error('Search failed:', error)
    searchResults.value = []
  } finally {
    searching.value = false
  }
}

const clearSearch = () => {
  searchQuery.value = ''
  searchResults.value = []
}

const openCreateDialog = () => {
  newProjectName.value = ''
  newProjectDesc.value = ''
  createError.value = ''
  showCreate.value = true
}

const openUploadDialog = () => {
  if (!projectName.value) return
  uploadTitle.value = ''
  uploadContent.value = ''
  uploadError.value = ''
  showUpload.value = true
}

const handleCreateProject = async () => {
  const name = newProjectName.value.trim()
  if (!name) return

  creatingProject.value = true
  createError.value = ''
  try {
    await projectApi.createProject(name, newProjectDesc.value.trim())
    showCreate.value = false
    await loadProjects()
    selectProject(name)
  } catch (error: any) {
    createError.value = error?.response?.data?.detail || '创建失败，请稍后重试'
  } finally {
    creatingProject.value = false
  }
}

const handleUpload = async () => {
  if (!uploadContent.value.trim()) return

  uploading.value = true
  uploadError.value = ''
  try {
    await projectApi.uploadDocument(projectName.value, uploadContent.value, uploadTitle.value)
    showUpload.value = false
    loadDocuments()
  } catch (error: any) {
    uploadError.value = error?.response?.data?.detail || '上传失败，请检查内容后重试'
  } finally {
    uploading.value = false
  }
}

const openDetail = async (doc: ProjectDocument) => {
  let chunks = []
  try {
    const response = await projectApi.getDocumentDetail(projectName.value, doc.doc_id)
    chunks = response.data.chunks || []
  } catch (error) {
    console.error('Failed to load document detail:', error)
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
  } catch {
    // 用户取消
  }
}

const confirmDeleteProject = async () => {
  try {
    await useFunctionComponent({
      component: (await import('@/components/popup/ProjectDeletePopup.vue')).default,
      props: { projectName: projectName.value },
    })
    await projectApi.deleteProject(projectName.value)
    projectName.value = ''
    clearSearch()
    await loadProjects()
  } catch {
    // 用户取消
  }
}

const refresh = () => {
  resetPagination()
  clearSearch()
  loadProjects()
  if (projectName.value) {
    loadDocuments()
  }
}

const formatDate = (value: string) => (value ? formatDateShort(value) : '')

watch([filterStatus], () => {
  if (!searchQuery.value && projectName.value) {
    loadDocuments()
  }
})

onMounted(() => {
  loadProjects()
})
</script>

<style scoped>
.kn {
  display: flex;
  flex-direction: column;
}

.kn__body {
  display: grid;
  grid-template-columns: 296px minmax(0, 1fr);
  gap: 22px;
  align-items: start;
  margin-top: 24px;
}

/* ── 左栏 ── */
.kn__aside {
  position: sticky;
  top: 76px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-height: calc(100vh - 96px);
  overflow-y: auto;
  padding-right: 2px;
}

.kn__panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.kn__panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.kn__link {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--sakura);
  font-family: inherit;
  font-size: 11px;
  cursor: pointer;
}

.kn__link:hover {
  text-decoration: underline;
}

.kn__current {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 13px;
  border: 1px solid rgba(var(--sky-rgb) / 0.2);
  border-radius: var(--r-md);
  background: rgba(var(--sky-rgb) / 0.05);
}

.kn__current.is-empty {
  border-color: var(--line-2);
  background: var(--surface-inset);
}

.kn__current-name {
  font-family: var(--font-mono);
  font-size: 12.5px;
  color: var(--fg-1);
  word-break: break-all;
}

.kn__current.is-empty .kn__current-name {
  color: var(--fg-3);
}

.kn__current-hint {
  font-size: 11px;
  line-height: 1.55;
  color: var(--fg-4);
}

.kn__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.kn__error {
  margin: 0;
  padding: 8px 10px;
  border: 1px solid rgba(var(--alert-rgb) / 0.3);
  border-radius: var(--r-sm);
  background: rgba(var(--alert-rgb) / 0.08);
  font-size: 12px;
  line-height: 1.6;
  color: #f09aa0;
}

/* ── 右栏 ── */
.kn__main {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.kn__notice {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px;
  border: 1px solid rgba(var(--sky-rgb) / 0.22);
  border-radius: var(--r-md);
  background: rgba(var(--sky-rgb) / 0.05);
}

.kn__notice-mark {
  width: 5px;
  height: 5px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--sky);
}

.kn__notice-text {
  flex: 1;
  font-size: 12.5px;
  color: var(--fg-2);
}

.kn__notice-text b {
  font-weight: 600;
  color: var(--sky);
}

.kn__notice-close {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--fg-3);
  font-family: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.kn__notice-close:hover {
  color: var(--sky);
}

/* ── 项目格 ── */
.kn__projects {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(268px, 1fr));
  gap: 14px;
}

.kn__project {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-height: 132px;
  padding: 17px 18px 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-lg);
  background: var(--surface-card);
  text-align: left;
  cursor: pointer;
  animation: fade-up 320ms var(--ease-out) both;
  transition:
    border-color var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out),
    transform var(--dur-2) var(--ease-out);
}

.kn__project:hover {
  border-color: rgba(var(--sky-rgb) / 0.4);
  background: var(--surface-hover);
  transform: translateY(-1px);
}

.kn__project-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.kn__project-name {
  font-family: var(--font-mono);
  font-size: 13.5px;
  font-weight: 500;
  color: var(--fg-1);
  word-break: break-all;
}

.kn__project-arrow {
  flex-shrink: 0;
  color: var(--fg-4);
  transition: color var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-out);
}

.kn__project:hover .kn__project-arrow {
  color: var(--sky);
  transform: translateX(2px);
}

.kn__project-desc {
  flex: 1;
  font-size: 12px;
  line-height: 1.65;
  color: var(--fg-3);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.kn__project-meta {
  padding-top: 9px;
  border-top: 1px solid var(--line-1);
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--fg-4);
}

/* ── 文档卡 ── */
.kn__docs {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.kn__doc {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 16px 18px 13px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-lg);
  background: var(--surface-card);
  cursor: pointer;
  outline: none;
  transition:
    border-color var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out),
    transform var(--dur-2) var(--ease-out);
}

.kn__doc:hover,
.kn__doc:focus-visible {
  border-color: rgba(var(--sakura-rgb) / 0.36);
  background: var(--surface-hover);
  transform: translateY(-1px);
}

.kn__doc-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}

.kn__doc-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 15.5px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--fg-1);
  word-break: break-word;
}

.kn__doc-badges {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.kn__doc-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
  padding-top: 10px;
  border-top: 1px solid var(--line-1);
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--fg-4);
}

.kn__doc-delete {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  padding: 3px 6px;
  border: 0;
  border-radius: var(--r-xs);
  background: transparent;
  color: var(--fg-4);
  font-family: inherit;
  font-size: 10.5px;
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out), background-color var(--dur-1) var(--ease-out);
}

.kn__doc-delete:hover {
  color: var(--alert);
  background: rgba(var(--alert-rgb) / 0.1);
}

/* ── 弹层表单 ── */
.kn__form {
  display: flex;
  flex-direction: column;
  gap: 15px;
  padding-top: 4px;
}

@media (max-width: 1200px) {
  .kn__body {
    grid-template-columns: 260px minmax(0, 1fr);
  }
}

@media (max-width: 980px) {
  .kn__body {
    grid-template-columns: minmax(0, 1fr);
  }

  .kn__aside {
    position: static;
    max-height: none;
    overflow: visible;
  }
}
</style>

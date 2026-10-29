<template>
  <div class="mem">
    <GSectionHeading
      eyebrow="Volume I"
      title="记忆池"
      description="按项目、类型与来源检索归档的记忆。检索走语义匹配，输入自然语言比输入关键词更容易命中。"
    >
      <template #actions>
        <GBadge tone="sakura" dot>{{ searchQuery ? searchResults.length : total }} 条</GBadge>
        <GButton variant="ghost" :icon="RefreshOutline" :loading="loading" @click="refresh">
          刷新
        </GButton>
      </template>
    </GSectionHeading>

    <div class="mem__body">
      <!-- 索引栏 -->
      <aside class="mem__aside">
        <GSurface padding="md" class="mem__panel">
          <div class="mem__panel-head">
            <span class="label-caps">检索</span>
            <button v-if="hasFilters" type="button" class="mem__reset" @click="resetFilters">
              重置筛选
            </button>
          </div>

          <GField label="语义检索">
            <GInput
              v-model="searchQuery"
              :icon="SearchOutline"
              placeholder="描述你要找的内容"
              clearable
              @keyup.enter="handleSearch"
            />
            <GButton
              variant="primary"
              block
              :loading="searching"
              :disabled="!searchQuery.trim()"
              @click="handleSearch"
            >
              开始检索
            </GButton>
          </GField>
        </GSurface>

        <GFilterPanel label="筛选" :count="activeFilterCount">
          <template #actions>
            <button type="button" class="mem__reset" :disabled="loadingProjects" @click="loadProjects">
              同步项目
            </button>
          </template>

          <GField label="所属项目">
            <GSelect
              :model-value="projectName"
              :options="projectOptions"
              placeholder="全部项目"
              @update:model-value="onProjectChange"
            />
          </GField>

          <GField label="记忆类型">
            <GSelect v-model="filterKind" :options="MEMORY_KIND_OPTIONS" />
          </GField>

          <GField label="有效状态">
            <GSelect v-model="filterStatus" :options="MEMORY_STATUS_OPTIONS" />
          </GField>

          <GField label="记忆来源">
            <GSelect v-model="filterSource" :options="MEMORY_SOURCE_OPTIONS" />
          </GField>

          <GField label="客户端名称">
            <GInput v-model="filterClientName" mono placeholder="模糊匹配 client_name" />
          </GField>

          <GField label="密钥标签">
            <GInput v-model="filterApiKeyLabel" mono placeholder="模糊匹配 api_key_label" />
          </GField>
        </GFilterPanel>
      </aside>

      <!-- 记忆卡片 -->
      <section class="mem__main">
        <div v-if="searchQuery" class="mem__notice">
          <span class="mem__notice-mark" aria-hidden="true" />
          <span class="mem__notice-text">
            检索「{{ searchQuery }}」命中 <b>{{ searchResults.length }}</b> 条
          </span>
          <button type="button" class="mem__notice-close" @click="clearSearch">清除</button>
        </div>

        <div v-if="loading" class="mem__grid">
          <GSkeleton v-for="i in 4" :key="i" :height="172" />
        </div>

        <GEmpty
          v-else-if="displayMemories.length === 0"
          :icon="searchQuery ? SearchOutline : BulbOutline"
          :title="searchQuery ? '没有匹配的记忆' : '记忆池还是空的'"
          :description="
            searchQuery
              ? '换一种说法，或放宽左侧的筛选条件再试一次。'
              : '通过 MCP 客户端或 API 写入第一条记忆后，这里会出现它的卡片。'
          "
        />

        <div v-else class="mem__grid">
          <article
            v-for="(memory, index) in displayMemories"
            :key="memory.id"
            class="mem__card"
            role="button"
            tabindex="0"
            :style="{ animationDelay: `${Math.min(index, 8) * 26}ms` }"
            @click="openDetail(memory)"
            @keydown.enter.prevent="openDetail(memory)"
            @keydown.space.prevent="openDetail(memory)"
          >
            <div v-if="hasTags(memory)" class="mem__tags">
              <GBadge v-if="memory.project_name" tone="sky">{{ memory.project_name }}</GBadge>
              <GBadge v-if="memory.client_name" tone="violet">{{ memory.client_name }}</GBadge>
              <GBadge v-if="memory.api_key_label" tone="neutral">{{ memory.api_key_label }}</GBadge>
              <GBadge v-if="memory.memory_kind" tone="gold">
                {{ memoryKindLabel(memory.memory_kind) }}
              </GBadge>
            </div>

            <p class="mem__content clamp-3">{{ memory.content }}</p>

            <div class="mem__foot">
              <span class="mem__date">{{ formatDate(memory.created_at) }}</span>

              <GBadge v-if="memory.credibility !== undefined" :tone="scoreTone(memory.credibility)">
                可信 {{ percent(memory.credibility) }}
              </GBadge>

              <span v-if="memory.use_count" class="mem__metric">引用 {{ memory.use_count }}</span>
              <span v-if="memory.score !== undefined" class="mem__metric mem__metric--score">
                相似 {{ percent(memory.score, 1) }}
              </span>

              <button type="button" class="mem__delete" @click.stop="confirmDelete(memory)">
                <RIcon :icon="TrashOutline" :size="12" />
                删除
              </button>
            </div>
          </article>
        </div>

        <GPager
          v-if="!searchQuery && totalPage > 1"
          :page="page"
          :total-page="totalPage"
          :disabled="loading"
          @prev="prev"
          @next="next"
        />
      </section>
    </div>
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
import GSelect from '@/components/ui/GSelect.vue'
import GFilterPanel from '@/components/ui/GFilterPanel.vue'
import GEmpty from '@/components/ui/GEmpty.vue'
import GSkeleton from '@/components/ui/GSkeleton.vue'
import GPager from '@/components/ui/GPager.vue'
import RIcon from '@/components/RIcon.vue'
import { BulbOutline, RefreshOutline, SearchOutline, TrashOutline } from '@vicons/ionicons5'
import { memoriesApi } from '@/api'
import { usePagination } from '@/hooks/useApiControl'
import { useProjects } from '@/composables/useProjects'
import { formatDateShort } from '@/utils/dayjs'
import {
  MEMORY_KIND_OPTIONS,
  MEMORY_SOURCE_OPTIONS,
  MEMORY_STATUS_OPTIONS,
  memoryKindLabel,
  scoreTone,
} from '@/utils/meta'
import type { Memory } from '@/types'

const searchResults = ref<Memory[]>([])
const searching = ref(false)
const searchQuery = ref('')
const projectName = ref('')

const filterKind = ref('')
const filterStatus = ref('')
const filterSource = ref('')
const filterClientName = ref('')
const filterApiKeyLabel = ref('')

const {
  loading: loadingProjects,
  options: projectOptions,
  load: loadProjects,
} = useProjects('全部项目')

const {
  loading,
  run: runMemories,
  page,
  list: memoryList,
  total,
  totalPage,
  next,
  prev,
  reload: reloadMemories,
  reset: resetPagination,
} = usePagination(
  (params: any) => memoriesApi.list(params).then(response => response.data),
  {
    defaultPageSize: 20,
    paramKeys: { page: 'pageNum', pageSize: 'pageSize' },
  },
)

const displayMemories = computed<Memory[]>(() =>
  searchQuery.value ? searchResults.value : (memoryList.value as Memory[]),
)

const hasFilters = computed(
  () =>
    !!filterKind.value ||
    !!filterStatus.value ||
    !!filterSource.value ||
    !!filterClientName.value ||
    !!filterApiKeyLabel.value ||
    !!projectName.value,
)

const activeFilterCount = computed(
  () =>
    [
      filterKind.value,
      filterStatus.value,
      filterSource.value,
      filterClientName.value,
      filterApiKeyLabel.value,
      projectName.value,
    ].filter(Boolean).length,
)

const buildFilterParams = () => ({
  projectName: projectName.value || undefined,
  kinds: filterKind.value || undefined,
  status: filterStatus.value || undefined,
  source: filterSource.value || undefined,
  clientName: filterClientName.value.trim() || undefined,
  apiKeyLabel: filterApiKeyLabel.value.trim() || undefined,
})

const loadMemories = () => {
  runMemories(buildFilterParams())
}

const onProjectChange = (value: string) => {
  projectName.value = value
  clearSearch()
  loadMemories()
}

const handleSearch = async () => {
  const query = searchQuery.value.trim()
  if (!query) return

  searching.value = true
  try {
    const response = await memoriesApi.search(
      query,
      20,
      projectName.value || 'default',
      filterKind.value || undefined,
      filterClientName.value.trim() || undefined,
      filterSource.value || undefined,
      filterApiKeyLabel.value.trim() || undefined,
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

const resetFilters = () => {
  filterKind.value = ''
  filterStatus.value = ''
  filterSource.value = ''
  filterClientName.value = ''
  filterApiKeyLabel.value = ''
  onProjectChange('')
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
    if (searchQuery.value) {
      await handleSearch()
    } else {
      reloadMemories()
    }
  } catch {
    // 用户取消
  }
}

const refresh = () => {
  resetPagination()
  clearSearch()
  loadMemories()
}

const formatDate = (value: string) => (value ? formatDateShort(value) : '')

const percent = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`

const hasTags = (memory: Memory) =>
  !!(memory.project_name || memory.client_name || memory.api_key_label || memory.memory_kind)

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
.mem {
  display: flex;
  flex-direction: column;
}

.mem__body {
  display: grid;
  grid-template-columns: 296px minmax(0, 1fr);
  gap: 22px;
  align-items: start;
  margin-top: 24px;
}

/* ── 索引栏 ── */
.mem__aside {
  position: sticky;
  top: 76px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-height: calc(100vh - 96px);
  overflow-y: auto;
  padding-right: 2px;
}

.mem__panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mem__panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.mem__reset {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--fg-4);
  font-family: inherit;
  font-size: 11px;
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out);
}

.mem__reset:hover:not(:disabled) {
  color: var(--sakura);
}

.mem__reset:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* ── 右侧 ── */
.mem__main {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.mem__notice {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px;
  border: 1px solid rgba(var(--sakura-rgb) / 0.24);
  border-radius: var(--r-md);
  background: rgba(var(--sakura-rgb) / 0.06);
}

.mem__notice-mark {
  width: 5px;
  height: 5px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--sakura);
}

.mem__notice-text {
  flex: 1;
  font-size: 12.5px;
  color: var(--fg-2);
}

.mem__notice-text b {
  font-weight: 600;
  color: var(--sakura);
}

.mem__notice-close {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--fg-3);
  font-family: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.mem__notice-close:hover {
  color: var(--sakura);
}

.mem__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 14px;
}

/* ── 记忆卡 ── */
.mem__card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-height: 172px;
  padding: 17px 18px 13px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-lg);
  background: var(--surface-card);
  cursor: pointer;
  outline: none;
  animation: fade-up 320ms var(--ease-out) both;
  transition:
    border-color var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out),
    transform var(--dur-2) var(--ease-out),
    box-shadow var(--dur-2) var(--ease-out);
}

/* 悬停时左上角亮起一小段樱粉 */
.mem__card::before {
  content: '';
  position: absolute;
  top: -1px;
  left: 16px;
  width: 26px;
  height: 1px;
  background: var(--sakura);
  opacity: 0;
  transition: opacity var(--dur-2) var(--ease-out), width var(--dur-3) var(--ease-out);
}

.mem__card:hover,
.mem__card:focus-visible {
  border-color: rgba(var(--sakura-rgb) / 0.38);
  background: var(--surface-hover);
  transform: translateY(-1px);
  box-shadow: var(--shadow-2);
}

.mem__card:hover::before,
.mem__card:focus-visible::before {
  opacity: 1;
  width: 44px;
}

.mem__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mem__content {
  flex: 1;
  margin: 0;
  font-size: 13px;
  line-height: 1.72;
  color: var(--fg-2);
  word-break: break-word;
}

.mem__foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--line-1);
  font-size: 10.5px;
  color: var(--fg-4);
}

.mem__date {
  font-family: var(--font-mono);
  letter-spacing: 0.02em;
}

.mem__metric {
  font-family: var(--font-mono);
  color: var(--fg-4);
}

.mem__metric--score {
  color: var(--sky);
  opacity: 0.85;
}

.mem__delete {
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

.mem__delete:hover {
  color: var(--alert);
  background: rgba(var(--alert-rgb) / 0.1);
}

/* ── 响应式 ── */
@media (max-width: 1200px) {
  .mem__body {
    grid-template-columns: 260px minmax(0, 1fr);
  }
}

@media (max-width: 980px) {
  .mem__body {
    grid-template-columns: minmax(0, 1fr);
  }

  .mem__aside {
    position: static;
    max-height: none;
    overflow: visible;
  }
}

@media (max-width: 640px) {
  .mem__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

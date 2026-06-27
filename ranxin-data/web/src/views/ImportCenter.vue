<template>
  <div class="p-6 animate-fadeInUp">
    <h2
      class="text-xl cyber-heading-prefix"
      :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
    >导入中心</h2>
    <p class="text-xs mt-2 mb-5" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
      // 4 步流程：配置 → 选文件 → 上传导入 → 完成。SQL 事务保护，失败全量回滚。
    </p>

    <!-- ═══ 4 步流程指示器 ═══ -->
    <div class="cyber-card p-5 mb-5">
      <div class="step-indicator">
        <template v-for="(s, i) in steps" :key="s.n">
          <!-- 节点 -->
          <div
            class="step-node"
            :class="stepState(s.n)"
            @click="onStepClick(s.n)"
          >
            <div class="step-circle">
              <span v-if="stepState(s.n) === 'done'" class="check">✓</span>
              <span v-else-if="stepState(s.n) === 'current' && uploading" class="pulse-dot"></span>
              <span v-else class="num">{{ s.n }}</span>
            </div>
            <div class="step-label">
              <div class="step-title">{{ s.label }}</div>
              <div class="step-desc">{{ s.desc }}</div>
            </div>
          </div>
          <!-- 连接线 -->
          <div
            v-if="i < steps.length - 1"
            class="step-connector"
            :class="{ active: s.n < currentStep }"
          >
            <div class="connector-fill" :style="{ width: s.n < currentStep ? '100%' : '0%' }"></div>
          </div>
        </template>
      </div>

      <!-- 当前步骤标签 -->
      <div class="mt-4 flex items-center justify-between">
        <div class="text-[11px]" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-muted)' }">
          <span :style="{ color: 'var(--accent-cyan)' }">❯</span>
          STEP {{ currentStep }} / 4 · {{ steps[currentStep - 1].label }} — {{ steps[currentStep - 1].desc }}
        </div>
        <div class="text-[10px]" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-muted)' }">
          {{ stepHint }}
        </div>
      </div>
    </div>

    <!-- ═══ 步骤内容区 ═══ -->
    <div class="cyber-card cyber-corners p-5">
      <!-- ─── Step 1 · 配置 ─── -->
      <div v-if="currentStep === 1" class="step-content animate-fadeInUp">
        <h3 class="step-section-title">▌ 01 · 选择目标资产与导入类型</h3>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label class="field-label">TARGET ASSET</label>
            <select v-model="assetId" class="cyber-input">
              <option :value="0" disabled>请选择资产</option>
              <option v-for="a in assets" :key="a.id" :value="a.id">
                {{ a.project_name }} / {{ a.db_schema }} ({{ a.db_host }}:{{ a.db_port }})
              </option>
            </select>
            <p v-if="assetId" class="text-[10px] mt-1" :style="{ color: 'var(--accent-green)', fontFamily: 'var(--font-code)' }">
              ✓ 已选资产 #{{ assetId }}
            </p>
          </div>

          <div>
            <label class="field-label">IMPORT TYPE</label>
            <div class="flex gap-2">
              <button
                @click="importKind = 'sql'"
                :class="['kind-btn', importKind === 'sql' ? 'active' : '']"
              >
                <span class="ki-dot"></span>
                <span>SQL 脚本</span>
              </button>
              <button class="kind-btn disabled" disabled>
                <span class="ki-dot"></span>
                <span>CSV (未实现)</span>
              </button>
            </div>
          </div>
        </div>

        <!-- 事务保护提示 -->
        <div
          class="mt-5 px-4 py-3 rounded text-sm flex items-start gap-2"
          :style="{
            background: 'rgba(0, 240, 255, 0.06)',
            border: '1px solid var(--border-accent)',
            boxShadow: '0 0 12px var(--glow-cyan)',
          }"
        >
          <span :style="{ color: 'var(--accent-cyan)', fontSize: '14px' }">ⓘ</span>
          <div>
            <div :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-heading)', letterSpacing: '1px' }">
              事务保护机制
            </div>
            <div class="text-xs mt-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
              SQL 导入在单事务中执行，1000 行脚本第 999 行报错将全量回滚，不留任何脏数据。
              DROP/TRUNCATE/ALTER 语句会被 SQL Guard 自动拦截。
            </div>
          </div>
        </div>

        <div class="mt-5 flex justify-end">
          <button
            @click="goStep2"
            :disabled="!canGoStep2"
            class="cyber-btn cyber-btn-primary"
          >
            下一步 · 选文件 ❯
          </button>
        </div>
      </div>

      <!-- ─── Step 2 · 拖拽上传 ─── -->
      <div v-else-if="currentStep === 2" class="step-content animate-fadeInUp">
        <h3 class="step-section-title">▌ 02 · 选择文件（最大 500MB）</h3>

        <!-- 拖拽上传区 -->
        <div
          class="dropzone"
          :class="{ active: dragOver, filled: !!file }"
          @dragover="onDragOver"
          @dragleave="onDragLeave"
          @drop="onDrop"
          @click="triggerFilePick"
        >
          <input
            type="file"
            ref="fileInput"
            accept=".sql,.csv,.txt"
            @change="onFileChange"
            class="hidden"
          />
          <template v-if="!file">
            <div class="dz-icon" :style="{ color: dragOver ? 'var(--accent-cyan)' : 'var(--text-muted)' }">⬆</div>
            <div class="dz-title">
              {{ dragOver ? '松开以载入文件' : '拖拽文件到此处，或点击选择' }}
            </div>
            <div class="dz-hint">支持 .sql / .csv / .txt · 最大 500MB</div>
            <div class="dz-corners">
              <span class="dz-corner tl"></span>
              <span class="dz-corner tr"></span>
              <span class="dz-corner bl"></span>
              <span class="dz-corner br"></span>
            </div>
          </template>
          <template v-else>
            <div class="file-card">
              <div class="fc-icon">▌</div>
              <div class="fc-info">
                <div class="fc-name">{{ file.name }}</div>
                <div class="fc-meta">
                  {{ formatSize(file.size) }} · {{ totalChunks }} chunks · {{ uploadId.slice(0, 12) }}...
                </div>
              </div>
              <button
                @click.stop="clearFile"
                class="fc-remove"
                title="移除文件"
              >✕</button>
            </div>
          </template>
        </div>

        <!-- 分片大小（仅当文件已选） -->
        <div v-if="file" class="mt-4 flex items-center gap-3">
          <label class="field-label shrink-0">CHUNK SIZE</label>
          <select v-model="chunkSize" class="cyber-input" style="width: 160px">
            <option :value="256 * 1024">256 KB</option>
            <option :value="1024 * 1024">1 MB</option>
            <option :value="5 * 1024 * 1024">5 MB</option>
          </select>
          <span class="text-[10px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
            // 将分 {{ totalChunks }} 片上传
          </span>
        </div>

        <div class="mt-5 flex justify-between">
          <button @click="currentStep = 1" class="cyber-btn cyber-btn-ghost">
            ❮ 上一步
          </button>
          <button
            @click="goStep3"
            :disabled="!canGoStep3"
            class="cyber-btn cyber-btn-primary"
          >
            ▶ 开始上传 · {{ formatSize(file?.size || 0) }}
          </button>
        </div>
      </div>

      <!-- ─── Step 3 · 上传 + 导入进度 ─── -->
      <div v-else-if="currentStep === 3" class="step-content animate-fadeInUp">
        <h3 class="step-section-title">▌ 03 · 上传分片与导入数据库</h3>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
          <!-- 左：上传进度 -->
          <div class="progress-pane">
            <div class="pp-header">
              <span class="pp-title">UPLOAD</span>
              <span class="pp-status" :class="uploadStatusClass">{{ uploadStatusText }}</span>
            </div>
            <div class="pp-body">
              <!-- 大圆环进度 -->
              <div class="ring-wrap">
                <svg class="ring" viewBox="0 0 120 120">
                  <circle class="ring-bg" cx="60" cy="60" r="52" />
                  <circle
                    class="ring-fg"
                    cx="60" cy="60" r="52"
                    :stroke-dasharray="326.7"
                    :stroke-dashoffset="326.7 * (1 - uploadPercent / 100)"
                  />
                </svg>
                <div class="ring-center">
                  <div class="ring-num">{{ uploadPercent.toFixed(0) }}<span class="ring-unit">%</span></div>
                  <div class="ring-label">{{ uploadedChunks }}/{{ totalChunks }} CHUNKS</div>
                </div>
              </div>

              <!-- 状态提示 -->
              <div
                v-if="paused"
                class="pp-alert warn"
              >
                ⚠ 已暂停 · 可断点续传
              </div>
              <div
                v-else-if="uploading"
                class="pp-alert info"
              >
                <span class="loading-cursor">❯</span> 正在上传分片 {{ uploadedChunks + 1 }} / {{ totalChunks }}
              </div>
              <div
                v-else-if="importing"
                class="pp-alert info"
              >
                <span class="loading-cursor">❯</span> 文件已上传 · 正在导入数据库...
              </div>

              <!-- 控制 -->
              <div class="pp-controls">
                <button
                  v-if="uploading"
                  @click="cancelUpload"
                  class="cyber-btn cyber-btn-danger"
                >■ 取消</button>
                <button
                  v-if="paused && !importing && !result"
                  @click="resumeUpload"
                  class="cyber-btn cyber-btn-primary"
                >▶ 断点续传</button>
                <button
                  v-if="paused && !importing && !result"
                  @click="restart"
                  class="cyber-btn cyber-btn-ghost"
                >放弃</button>
              </div>
            </div>
          </div>

          <!-- 右：导入阶段 -->
          <div class="progress-pane">
            <div class="pp-header">
              <span class="pp-title">IMPORT</span>
              <span class="pp-status" :class="importStatusClass">{{ importStatusText }}</span>
            </div>
            <div class="pp-body">
              <!-- 阶段流水 -->
              <div class="pipeline">
                <div
                  v-for="p in pipelineStages"
                  :key="p.key"
                  class="pipe-stage"
                  :class="p.state"
                >
                  <div class="ps-dot"></div>
                  <div class="ps-info">
                    <div class="ps-name">{{ p.name }}</div>
                    <div class="ps-desc">{{ p.desc }}</div>
                  </div>
                  <div class="ps-mark">
                    <span v-if="p.state === 'done'">✓</span>
                    <span v-else-if="p.state === 'running'" class="loading-cursor">❯</span>
                    <span v-else>·</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ─── Step 4 · 完成 ─── -->
      <div v-else-if="currentStep === 4" class="step-content animate-fadeInUp">
        <h3 class="step-section-title">▌ 04 · 导入结果</h3>

        <div v-if="result" class="mt-4 space-y-3">
          <!-- 状态横幅 -->
          <div
            class="result-banner"
            :class="result.status === 'success' ? 'success' : 'failed'"
          >
            <div class="rb-icon">
              {{ result.status === 'success' ? '✓' : '✗' }}
            </div>
            <div class="rb-body">
              <div class="rb-title">
                {{ result.status === 'success' ? '导入成功' : '导入失败' }}
              </div>
              <div class="rb-meta">
                TASK #{{ result.id }} · 影响行数 {{ result.affected_rows }}
              </div>
            </div>
          </div>

          <!-- 回滚提示 -->
          <div
            v-if="result.status === 'failed'"
            class="px-3 py-2 rounded text-xs"
            :style="{
              background: 'rgba(255, 107, 45, 0.08)',
              border: '1px solid rgba(255, 107, 45, 0.4)',
              color: 'var(--accent-orange)',
              fontFamily: 'var(--font-code)',
            }"
          >
            <div :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '1px', marginBottom: '4px' }">⚠ 事务已回滚</div>
            <div>所有已执行语句已自动回滚，数据库无任何残留变更。</div>
          </div>

          <!-- 错误日志 -->
          <div
            v-if="result.error_log"
            class="p-3 rounded text-xs overflow-x-auto max-h-56 overflow-y-auto"
            :style="{
              background: 'var(--bg-primary)',
              border: '1px solid var(--border)',
              color: 'var(--accent-green)',
              fontFamily: 'var(--font-code)',
            }"
          >
            <div class="text-[10px] mb-1" :style="{ color: 'var(--text-muted)' }">// ERROR LOG</div>
            {{ result.error_log }}
          </div>
        </div>

        <div class="mt-5 flex justify-end gap-2">
          <button @click="restart" class="cyber-btn cyber-btn-primary">
            ↻ 重新导入
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { assetApi, importApi } from '@/api'

interface ImportResult {
  id: number
  status: string
  error_log: string | null
  affected_rows: number
}

const assets = ref<any[]>([])
const assetId = ref(0)
const importKind = ref('sql')
const file = ref<File | null>(null)
const chunkSize = ref(1024 * 1024) // 1MB
const uploadId = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

const uploading = ref(false)
const paused = ref(false)
const importing = ref(false)
const uploadedChunks = ref(0)
const cancelled = ref(false)
const result = ref<ImportResult | null>(null)

// 流程状态
const currentStep = ref(1)
const dragOver = ref(false)

const steps = [
  { n: 1, label: 'CONFIG', desc: '选择资产' },
  { n: 2, label: 'FILE', desc: '选择文件' },
  { n: 3, label: 'UPLOAD', desc: '上传导入' },
  { n: 4, label: 'DONE', desc: '完成' },
]

const totalChunks = computed(() => {
  if (!file.value) return 0
  return Math.ceil(file.value.size / chunkSize.value)
})

const uploadPercent = computed(() => {
  if (totalChunks.value === 0) return 0
  return (uploadedChunks.value / totalChunks.value) * 100
})

const stepHint = computed(() => {
  switch (currentStep.value) {
    case 1: return '请选择目标资产'
    case 2: return '拖拽或点击选择 SQL 文件'
    case 3: return uploading.value ? '上传中，请勿关闭页面' : (paused.value ? '已暂停，可断点续传' : '处理中...')
    case 4: return result.value?.status === 'success' ? '任务完成' : '任务失败'
    default: return ''
  }
})

const uploadStatusText = computed(() => {
  if (uploading.value) return 'RUNNING'
  if (paused.value) return 'PAUSED'
  if (uploadedChunks.value >= totalChunks.value && totalChunks.value > 0) return 'DONE'
  return 'IDLE'
})
const uploadStatusClass = computed(() => {
  if (uploading.value) return 'running'
  if (paused.value) return 'paused'
  if (uploadedChunks.value >= totalChunks.value && totalChunks.value > 0) return 'done'
  return 'idle'
})

const importStatusText = computed(() => {
  if (importing.value) return 'RUNNING'
  if (result.value) return result.value.status === 'success' ? 'SUCCESS' : 'FAILED'
  if (uploading.value || uploadedChunks.value > 0) return 'WAITING'
  return 'IDLE'
})
const importStatusClass = computed(() => {
  if (importing.value) return 'running'
  if (result.value) return result.value.status === 'success' ? 'done' : 'failed'
  if (uploading.value || uploadedChunks.value > 0) return 'waiting'
  return 'idle'
})

// 导入阶段流水
const pipelineStages = computed(() => {
  const uploadDone = uploadedChunks.value >= totalChunks.value && totalChunks.value > 0
  return [
    {
      key: 'upload',
      name: '分片上传',
      desc: `${uploadedChunks.value}/${totalChunks.value} chunks`,
      state: uploading.value ? 'running' : (uploadDone ? 'done' : (cancelled.value || paused.value ? 'pending' : 'pending')),
    },
    {
      key: 'assemble',
      name: '文件组装',
      desc: '服务端合并分片',
      state: uploadDone && !uploading.value ? 'done' : (uploading.value ? 'pending' : 'pending'),
    },
    {
      key: 'guard',
      name: 'SQL Guard 校验',
      desc: '拦截 DROP/TRUNCATE/ALTER',
      state: importing.value || result.value ? 'done' : 'pending',
    },
    {
      key: 'exec',
      name: '事务执行',
      desc: '单事务执行 SQL',
      state: importing.value ? 'running' : (result.value ? 'done' : 'pending'),
    },
    {
      key: 'commit',
      name: '提交 / 回滚',
      desc: result.value?.status === 'success' ? '已 COMMIT' : (result.value?.status === 'failed' ? '已 ROLLBACK' : '等待中'),
      state: result.value ? 'done' : 'pending',
    },
  ]
})

function stepState(n: number): 'done' | 'current' | 'todo' {
  if (n < currentStep.value) return 'done'
  if (n === currentStep.value) return 'current'
  return 'todo'
}

function onStepClick(n: number) {
  // 仅允许往回跳到已完成步骤
  if (n < currentStep.value) {
    currentStep.value = n
  }
}

function canGoStep2(): boolean {
  return assetId.value > 0
}
function canGoStep3(): boolean {
  return file.value !== null
}

function goStep2() {
  if (!canGoStep2()) return
  currentStep.value = 2
}

async function goStep3() {
  if (!canGoStep3()) return
  currentStep.value = 3
  await startUpload()
  if (result.value) {
    currentStep.value = 4
  }
}

function restart() {
  reset()
  currentStep.value = 1
}

async function loadAssets() {
  try {
    const res = await assetApi.list()
    assets.value = res.data
  } catch (e) {
    console.error('load assets failed', e)
  }
}

function triggerFilePick() {
  if (!file.value) fileInput.value?.click()
}

function onFileChange(e: Event) {
  const target = e.target as HTMLInputElement
  if (target.files && target.files.length > 0) {
    setFile(target.files[0])
  }
}

function setFile(f: File) {
  file.value = f
  uploadId.value = generateUploadId()
  uploadedChunks.value = 0
  result.value = null
  paused.value = false
}

function clearFile() {
  file.value = null
  uploadId.value = ''
  uploadedChunks.value = 0
  paused.value = false
  if (fileInput.value) fileInput.value.value = ''
}

function onDragOver(e: DragEvent) {
  e.preventDefault()
  dragOver.value = true
}
function onDragLeave(e: DragEvent) {
  e.preventDefault()
  dragOver.value = false
}
function onDrop(e: DragEvent) {
  e.preventDefault()
  dragOver.value = false
  const files = e.dataTransfer?.files
  if (files && files.length > 0) {
    setFile(files[0])
  }
}

function generateUploadId(): string {
  return 'imp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10)
}

function readChunk(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const buf = reader.result as ArrayBuffer
      const bytes = new Uint8Array(buf)
      let binary = ''
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i])
      }
      resolve(btoa(binary))
    }
    reader.onerror = reject
    reader.readAsArrayBuffer(blob)
  })
}

async function startUpload() {
  if (!file.value || !assetId.value) return
  uploading.value = true
  paused.value = false
  cancelled.value = false
  uploadedChunks.value = 0
  result.value = null

  await uploadLoop()

  if (cancelled.value) {
    uploading.value = false
    paused.value = true
    return
  }

  if (uploadedChunks.value >= totalChunks.value) {
    uploading.value = false
    await triggerImport()
  }
}

async function uploadLoop() {
  while (uploadedChunks.value < totalChunks.value && !cancelled.value) {
    const idx = uploadedChunks.value
    const start = idx * chunkSize.value
    const end = Math.min(start + chunkSize.value, file.value!.size)
    const blob = file.value!.slice(start, end)

    try {
      const data = await readChunk(blob)
      await importApi.uploadChunk({
        upload_id: uploadId.value,
        chunk_index: idx,
        total_chunks: totalChunks.value,
        filename: file.value!.name,
        data,
      })
      uploadedChunks.value++
    } catch (e) {
      console.error('chunk upload failed', e)
      cancelled.value = true
      paused.value = true
      return
    }
  }
}

async function resumeUpload() {
  if (uploadedChunks.value >= totalChunks.value) {
    paused.value = false
    await triggerImport()
    if (result.value) currentStep.value = 4
    return
  }
  uploading.value = true
  paused.value = false
  cancelled.value = false
  await uploadLoop()

  if (cancelled.value) {
    uploading.value = false
    paused.value = true
    return
  }

  if (uploadedChunks.value >= totalChunks.value) {
    uploading.value = false
    await triggerImport()
    if (result.value) currentStep.value = 4
  }
}

function cancelUpload() {
  cancelled.value = true
  uploading.value = false
  paused.value = true
}

async function triggerImport() {
  importing.value = true
  try {
    const res = await importApi.create({
      asset_id: assetId.value,
      upload_id: uploadId.value,
      filename: file.value!.name,
      import_kind: importKind.value,
    })
    result.value = res.data
  } catch (e: any) {
    result.value = {
      id: 0,
      status: 'failed',
      error_log: e?.response?.data?.detail || e?.message || '导入请求失败',
      affected_rows: 0,
    }
  } finally {
    importing.value = false
  }
}

function reset() {
  file.value = null
  uploadId.value = ''
  uploadedChunks.value = 0
  uploading.value = false
  paused.value = false
  importing.value = false
  cancelled.value = false
  result.value = null
  if (fileInput.value) fileInput.value.value = ''
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

onMounted(() => {
  loadAssets()
})
</script>

<style scoped>
/* ═══ 4 步流程指示器 ═══ */
.step-indicator {
  display: flex;
  align-items: center;
  width: 100%;
}
.step-node {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  flex-shrink: 0;
}
.step-node.todo {
  cursor: not-allowed;
  opacity: 0.5;
}
.step-circle {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--border);
  background: var(--bg-elevated);
  font-family: var(--font-heading);
  font-size: 14px;
  color: var(--text-muted);
  transition: all 0.2s ease;
  position: relative;
  flex-shrink: 0;
}
.step-node.done .step-circle {
  border-color: var(--accent-green);
  background: rgba(57, 255, 20, 0.1);
  color: var(--accent-green);
  box-shadow: 0 0 12px var(--glow-green);
}
.step-node.done .step-circle .check {
  font-size: 16px;
  font-weight: 700;
}
.step-node.current .step-circle {
  border-color: var(--accent-cyan);
  background: rgba(0, 240, 255, 0.1);
  color: var(--accent-cyan);
  box-shadow: 0 0 14px var(--glow-cyan), inset 0 0 8px rgba(0, 240, 255, 0.1);
  animation: step-pulse 2s ease-in-out infinite;
}
.step-node.current .step-circle .num {
  font-weight: 700;
}
.pulse-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--accent-cyan);
  box-shadow: 0 0 8px var(--glow-cyan);
  animation: pulse-grow 1s ease-in-out infinite;
}
@keyframes step-pulse {
  0%, 100% { box-shadow: 0 0 14px var(--glow-cyan), inset 0 0 8px rgba(0, 240, 255, 0.1); }
  50% { box-shadow: 0 0 22px var(--glow-cyan), inset 0 0 12px rgba(0, 240, 255, 0.18); }
}
@keyframes pulse-grow {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.3); opacity: 0.6; }
}
.step-label {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}
.step-title {
  font-family: var(--font-heading);
  font-size: 12px;
  letter-spacing: 1.5px;
  color: var(--text-secondary);
}
.step-node.current .step-title {
  color: var(--accent-cyan);
  text-shadow: 0 0 6px var(--glow-cyan);
}
.step-node.done .step-title {
  color: var(--accent-green);
}
.step-desc {
  font-family: var(--font-code);
  font-size: 10px;
  color: var(--text-muted);
  margin-top: 2px;
}
.step-connector {
  flex: 1;
  height: 2px;
  background: var(--border);
  margin: 0 12px;
  position: relative;
  overflow: hidden;
  min-width: 24px;
}
.connector-fill {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, var(--accent-green), var(--accent-cyan));
  box-shadow: 0 0 6px var(--glow-green);
  transition: width 0.5s ease;
}

/* ═══ 字段标签 ═══ */
.field-label {
  display: block;
  font-size: 10px;
  margin-bottom: 4px;
  color: var(--text-muted);
  font-family: var(--font-code);
  letter-spacing: 1.5px;
}

/* ═══ 类型按钮 ═══ */
.kind-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  font-size: 12px;
  font-family: var(--font-code);
  letter-spacing: 0.5px;
  color: var(--text-secondary);
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 3px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.kind-btn .ki-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-muted);
}
.kind-btn:hover:not(.disabled) {
  border-color: var(--border-accent);
  color: var(--text-primary);
}
.kind-btn.active {
  color: var(--accent-cyan);
  border-color: var(--accent-cyan);
  background: rgba(0, 240, 255, 0.08);
  box-shadow: 0 0 10px var(--glow-cyan);
}
.kind-btn.active .ki-dot {
  background: var(--accent-cyan);
  box-shadow: 0 0 6px var(--glow-cyan);
}
.kind-btn.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* ═══ 拖拽上传区 ═══ */
.dropzone {
  position: relative;
  border: 2px dashed var(--border);
  border-radius: 6px;
  padding: 40px 20px;
  text-align: center;
  cursor: pointer;
  transition: all 0.2s ease;
  background: var(--bg-elevated);
  min-height: 200px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.dropzone:hover {
  border-color: var(--border-accent);
  background: var(--bg-hover);
}
.dropzone.active {
  border-color: var(--accent-cyan);
  background: rgba(0, 240, 255, 0.08);
  box-shadow: 0 0 20px var(--glow-cyan), inset 0 0 20px rgba(0, 240, 255, 0.05);
}
.dropzone.filled {
  border-style: solid;
  border-color: var(--accent-green);
  background: rgba(57, 255, 20, 0.04);
  padding: 20px;
  cursor: default;
}
.dz-icon {
  font-size: 40px;
  margin-bottom: 8px;
  transition: color 0.2s ease;
}
.dropzone.active .dz-icon {
  text-shadow: 0 0 12px var(--glow-cyan);
}
.dz-title {
  font-family: var(--font-heading);
  font-size: 14px;
  letter-spacing: 1.5px;
  color: var(--text-primary);
  margin-bottom: 4px;
}
.dz-hint {
  font-family: var(--font-code);
  font-size: 11px;
  color: var(--text-muted);
}
.dz-corners {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.dz-corner {
  position: absolute;
  width: 16px;
  height: 16px;
  border: 2px solid var(--accent-cyan);
  opacity: 0.5;
}
.dz-corner.tl { top: -2px; left: -2px; border-right: none; border-bottom: none; }
.dz-corner.tr { top: -2px; right: -2px; border-left: none; border-bottom: none; }
.dz-corner.bl { bottom: -2px; left: -2px; border-right: none; border-top: none; }
.dz-corner.br { bottom: -2px; right: -2px; border-left: none; border-top: none; }

/* ═══ 文件卡片 ═══ */
.file-card {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 12px 16px;
  background: var(--bg-primary);
  border: 1px solid var(--border-accent);
  border-radius: 4px;
}
.fc-icon {
  font-family: var(--font-heading);
  font-size: 22px;
  color: var(--accent-green);
  text-shadow: 0 0 8px var(--glow-green);
}
.fc-info {
  flex: 1;
  text-align: left;
  min-width: 0;
}
.fc-name {
  font-family: var(--font-code);
  font-size: 13px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fc-meta {
  font-family: var(--font-code);
  font-size: 10px;
  color: var(--text-muted);
  margin-top: 2px;
}
.fc-remove {
  width: 28px;
  height: 28px;
  border-radius: 3px;
  background: transparent;
  border: 1px solid var(--border);
  color: var(--accent-magenta);
  cursor: pointer;
  font-size: 12px;
  transition: all 0.15s ease;
}
.fc-remove:hover {
  background: rgba(255, 45, 123, 0.1);
  border-color: var(--accent-magenta);
  box-shadow: 0 0 8px var(--glow-magenta);
}

/* ═══ 进度面板 ═══ */
.progress-pane {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 4px;
  overflow: hidden;
}
.pp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--bg-surface);
  border-bottom: 1px solid var(--border);
}
.pp-title {
  font-family: var(--font-heading);
  font-size: 11px;
  letter-spacing: 1.5px;
  color: var(--accent-cyan);
}
.pp-status {
  font-family: var(--font-code);
  font-size: 10px;
  letter-spacing: 1px;
  padding: 2px 8px;
  border-radius: 2px;
  border: 1px solid var(--border);
}
.pp-status.running { color: var(--accent-cyan); border-color: var(--accent-cyan); background: rgba(0, 240, 255, 0.08); }
.pp-status.paused { color: var(--accent-orange); border-color: var(--accent-orange); background: rgba(255, 107, 45, 0.08); }
.pp-status.done { color: var(--accent-green); border-color: var(--accent-green); background: rgba(57, 255, 20, 0.08); }
.pp-status.failed { color: var(--accent-magenta); border-color: var(--accent-magenta); background: rgba(255, 45, 123, 0.08); }
.pp-status.waiting { color: var(--text-muted); }
.pp-status.idle { color: var(--text-muted); }
.pp-body {
  padding: 16px;
}

/* 圆环进度 */
.ring-wrap {
  position: relative;
  width: 120px;
  height: 120px;
  margin: 0 auto 16px;
}
.ring {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}
.ring-bg {
  fill: none;
  stroke: var(--bg-primary);
  stroke-width: 6;
}
.ring-fg {
  fill: none;
  stroke: var(--accent-cyan);
  stroke-width: 6;
  stroke-linecap: round;
  filter: drop-shadow(0 0 4px var(--glow-cyan));
  transition: stroke-dashoffset 0.3s ease;
}
.ring-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.ring-num {
  font-family: var(--font-heading);
  font-size: 26px;
  color: var(--accent-cyan);
  text-shadow: 0 0 10px var(--glow-cyan);
  line-height: 1;
}
.ring-unit {
  font-size: 14px;
  opacity: 0.7;
  margin-left: 2px;
}
.ring-label {
  font-family: var(--font-code);
  font-size: 9px;
  color: var(--text-muted);
  margin-top: 4px;
  letter-spacing: 1px;
}

/* 状态提示 */
.pp-alert {
  font-family: var(--font-code);
  font-size: 11px;
  padding: 6px 10px;
  border-radius: 3px;
  margin-bottom: 10px;
  text-align: center;
}
.pp-alert.info {
  color: var(--accent-cyan);
  background: rgba(0, 240, 255, 0.06);
  border: 1px solid var(--border-accent);
}
.pp-alert.warn {
  color: var(--accent-orange);
  background: rgba(255, 107, 45, 0.06);
  border: 1px solid rgba(255, 107, 45, 0.4);
}
.pp-controls {
  display: flex;
  gap: 6px;
  justify-content: center;
}

/* 流水线 */
.pipeline {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pipe-stage {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 3px;
  border: 1px solid transparent;
  background: var(--bg-primary);
  transition: all 0.2s ease;
}
.pipe-stage.done {
  border-color: rgba(57, 255, 20, 0.3);
}
.pipe-stage.running {
  border-color: var(--accent-cyan);
  background: rgba(0, 240, 255, 0.05);
  box-shadow: inset 2px 0 0 var(--accent-cyan);
}
.ps-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--text-muted);
  flex-shrink: 0;
  transition: all 0.2s ease;
}
.pipe-stage.done .ps-dot {
  background: var(--accent-green);
  box-shadow: 0 0 6px var(--glow-green);
}
.pipe-stage.running .ps-dot {
  background: var(--accent-cyan);
  box-shadow: 0 0 8px var(--glow-cyan);
  animation: pulse-grow 1s ease-in-out infinite;
}
.ps-info {
  flex: 1;
}
.ps-name {
  font-family: var(--font-heading);
  font-size: 12px;
  letter-spacing: 1px;
  color: var(--text-primary);
}
.pipe-stage.done .ps-name {
  color: var(--accent-green);
}
.pipe-stage.running .ps-name {
  color: var(--accent-cyan);
}
.ps-desc {
  font-family: var(--font-code);
  font-size: 10px;
  color: var(--text-muted);
  margin-top: 2px;
}
.ps-mark {
  font-family: var(--font-code);
  font-size: 14px;
  color: var(--text-muted);
  width: 16px;
  text-align: center;
}
.pipe-stage.done .ps-mark {
  color: var(--accent-green);
}
.pipe-stage.running .ps-mark {
  color: var(--accent-cyan);
}

/* ═══ 结果横幅 ═══ */
.result-banner {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
  border-radius: 4px;
}
.result-banner.success {
  background: rgba(57, 255, 20, 0.08);
  border: 1px solid rgba(57, 255, 20, 0.4);
  box-shadow: 0 0 12px var(--glow-green);
}
.result-banner.failed {
  background: rgba(255, 45, 123, 0.08);
  border: 1px solid rgba(255, 45, 123, 0.4);
  box-shadow: 0 0 12px var(--glow-magenta);
}
.rb-icon {
  font-family: var(--font-heading);
  font-size: 32px;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.result-banner.success .rb-icon {
  color: var(--accent-green);
  background: rgba(57, 255, 20, 0.15);
  text-shadow: 0 0 12px var(--glow-green);
}
.result-banner.failed .rb-icon {
  color: var(--accent-magenta);
  background: rgba(255, 45, 123, 0.15);
  text-shadow: 0 0 12px var(--glow-magenta);
}
.rb-body {
  flex: 1;
}
.rb-title {
  font-family: var(--font-heading);
  font-size: 16px;
  letter-spacing: 1.5px;
}
.result-banner.success .rb-title { color: var(--accent-green); }
.result-banner.failed .rb-title { color: var(--accent-magenta); }
.rb-meta {
  font-family: var(--font-code);
  font-size: 11px;
  color: var(--text-secondary);
  margin-top: 4px;
}

/* ═══ 通用 ═══ */
.step-section-title {
  font-size: 13px;
  color: var(--accent-cyan);
  font-family: var(--font-heading);
  letter-spacing: 1.5px;
  margin-bottom: 12px;
}
.loading-cursor {
  color: var(--accent-cyan);
  animation: blink 1s steps(2) infinite;
}
@keyframes blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0; }
}
.hidden {
  display: none;
}
</style>

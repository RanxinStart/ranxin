<template>
  <div class="p-6 animate-fadeInUp">
    <h2
      class="text-xl cyber-heading-prefix"
      :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
    >导入中心</h2>
    <p class="text-xs mt-2 mb-4" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
      // 支持分片上传（最大 500MB）。SQL 导入事务保护，失败全量回滚。
    </p>

    <!-- 事务保护提示 -->
    <div
      class="px-4 py-3 rounded mb-4 text-sm flex items-start gap-2"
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

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <!-- 左侧：上传区 -->
      <div class="cyber-card cyber-corners p-4">
        <h3
          class="text-sm mb-3"
          :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }"
        >▌ 01 · 选择文件与资产</h3>

        <!-- 资产选择 -->
        <div class="mb-3">
          <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">目标资产</label>
          <select v-model="assetId" class="cyber-input" :disabled="uploading">
            <option :value="0" disabled>请选择资产</option>
            <option v-for="a in assets" :key="a.id" :value="a.id">
              {{ a.project_name }} / {{ a.db_schema }}
            </option>
          </select>
        </div>

        <!-- 导入类型 -->
        <div class="mb-3">
          <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">导入类型</label>
          <div class="flex gap-4">
            <label class="flex items-center gap-1.5 text-sm" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-secondary)' }">
              <input type="radio" value="sql" v-model="importKind" :disabled="uploading" :style="{ accentColor: 'var(--accent-cyan)' }" />
              <span>SQL 脚本</span>
            </label>
            <label class="flex items-center gap-1.5 text-sm" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-muted)' }">
              <input type="radio" value="csv" v-model="importKind" disabled />
              <span>CSV (未实现)</span>
            </label>
          </div>
        </div>

        <!-- 文件选择 -->
        <div class="mb-3">
          <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">选择文件（最大 500MB）</label>
          <input
            type="file"
            ref="fileInput"
            accept=".sql,.csv,.txt"
            @change="onFileChange"
            class="block w-full text-xs"
            :style="{
              color: 'var(--text-secondary)',
              fontFamily: 'var(--font-code)',
            }"
            :disabled="uploading"
          />
        </div>

        <!-- 分片大小 -->
        <div class="mb-3" v-if="file">
          <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">分片大小</label>
          <select v-model="chunkSize" class="cyber-input" style="width: 160px" :disabled="uploading">
            <option :value="256 * 1024">256 KB</option>
            <option :value="1024 * 1024">1 MB</option>
            <option :value="5 * 1024 * 1024">5 MB</option>
          </select>
          <span class="text-xs ml-2" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
            // 将分 {{ totalChunks }} 片上传
          </span>
        </div>

        <!-- 文件信息 -->
        <div v-if="file" class="rounded p-3 text-sm space-y-1" :style="{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }">
          <div class="flex justify-between">
            <span class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">文件名</span>
            <span class="text-xs" :style="{ fontFamily: 'var(--font-code)', color: 'var(--accent-cyan)' }">{{ file.name }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">大小</span>
            <span class="text-xs" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-primary)' }">{{ formatSize(file.size) }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">upload_id</span>
            <span class="text-xs" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-muted)' }">{{ uploadId.slice(0, 16) }}...</span>
          </div>
        </div>

        <!-- 上传按钮 -->
        <div class="mt-4 flex gap-2">
          <button
            v-if="!uploading && !result"
            @click="startUpload"
            :disabled="!file || !assetId"
            class="cyber-btn cyber-btn-primary flex-1"
          >▶ 开始上传</button>
          <button
            v-if="uploading"
            @click="cancelUpload"
            class="cyber-btn cyber-btn-danger flex-1"
          >■ 取消上传</button>
          <button
            v-if="result"
            @click="reset"
            class="cyber-btn cyber-btn-ghost flex-1"
          >↻ 重新上传</button>
        </div>
      </div>

      <!-- 右侧：进度与结果 -->
      <div class="cyber-card cyber-corners p-4">
        <h3
          class="text-sm mb-3"
          :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }"
        >▌ 02 · 上传进度与导入结果</h3>

        <!-- 空状态 -->
        <div
          v-if="!file && !result"
          class="py-12 text-center text-xs"
          :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
        >
          <div :style="{ color: 'var(--accent-magenta)', fontSize: '28px' }">∅</div>
          <p class="mt-2">// 选择文件后将显示上传进度</p>
        </div>

        <!-- 上传进度 -->
        <div v-else-if="uploading || (uploadedChunks < totalChunks)" class="space-y-3">
          <div>
            <div class="flex justify-between text-xs mb-1" :style="{ fontFamily: 'var(--font-code)' }">
              <span :style="{ color: 'var(--text-secondary)' }">分片上传进度</span>
              <span :style="{ color: 'var(--accent-cyan)' }">{{ uploadedChunks }} / {{ totalChunks }}</span>
            </div>
            <div
              class="w-full h-3 rounded overflow-hidden"
              :style="{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }"
            >
              <div
                class="h-full transition-all duration-200"
                :style="{
                  width: uploadPercent + '%',
                  background: 'linear-gradient(90deg, var(--accent-cyan), var(--accent-green))',
                  boxShadow: '0 0 10px var(--glow-cyan)',
                }"
              ></div>
            </div>
            <div class="text-xs mt-1" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
              {{ uploadPercent.toFixed(1) }}%
            </div>
          </div>

          <div
            class="text-xs px-3 py-2 rounded"
            :style="{ background: 'rgba(0, 240, 255, 0.06)', border: '1px solid var(--border)', fontFamily: 'var(--font-code)' }"
          >
            <span v-if="uploading" :style="{ color: 'var(--accent-cyan)' }">❯ 正在上传分片 {{ uploadedChunks + 1 }}...</span>
            <span v-else-if="paused" :style="{ color: 'var(--accent-orange)' }">⚠ 已暂停，可点击继续完成断点续传</span>
          </div>

          <div v-if="paused && !uploading" class="flex gap-2">
            <button @click="resumeUpload" class="cyber-btn cyber-btn-primary flex-1">
              继续上传（断点续传）
            </button>
            <button @click="reset" class="cyber-btn cyber-btn-ghost">放弃</button>
          </div>
        </div>

        <!-- 导入中 -->
        <div v-else-if="importing" class="space-y-3">
          <div class="flex items-center gap-2 text-sm" :style="{ fontFamily: 'var(--font-code)' }">
            <span
              class="inline-block w-3 h-3 rounded-full border-2 animate-spin"
              :style="{ borderColor: 'var(--accent-cyan)', borderTopColor: 'transparent' }"
            ></span>
            <span :style="{ color: 'var(--accent-cyan)' }">文件已上传，正在导入数据库...</span>
          </div>
          <div
            class="text-xs px-3 py-2 rounded"
            :style="{
              background: 'rgba(255, 107, 45, 0.08)',
              border: '1px solid rgba(255, 107, 45, 0.4)',
              color: 'var(--accent-orange)',
              fontFamily: 'var(--font-code)',
            }"
          >
            ⚠ 事务执行中，请勿关闭页面
          </div>
        </div>

        <!-- 导入结果 -->
        <div v-else-if="result" class="space-y-3">
          <div
            class="px-4 py-3 rounded text-sm"
            :style="result.status === 'success' ? successStyle : failedStyle"
          >
            <div :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '1px' }">
              {{ result.status === 'success' ? '✓ 导入成功' : '✗ 导入失败' }}
            </div>
            <div class="text-xs mt-1" :style="{ fontFamily: 'var(--font-code)' }">
              任务 ID: {{ result.id }} · 影响行数: {{ result.affected_rows }}
            </div>
          </div>

          <!-- 事务回滚提示 -->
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
            class="p-3 rounded text-xs overflow-x-auto max-h-48 overflow-y-auto"
            :style="{
              background: 'var(--bg-primary)',
              border: '1px solid var(--border)',
              color: 'var(--accent-green)',
              fontFamily: 'var(--font-code)',
            }"
          >{{ result.error_log }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { assetApi, importApi } from '@/api'

const successStyle = {
  background: 'rgba(57, 255, 20, 0.08)',
  border: '1px solid rgba(57, 255, 20, 0.4)',
  color: 'var(--accent-green)',
  boxShadow: '0 0 12px var(--glow-green)',
}
const failedStyle = {
  background: 'rgba(255, 45, 123, 0.08)',
  border: '1px solid rgba(255, 45, 123, 0.4)',
  color: 'var(--accent-magenta)',
  boxShadow: '0 0 12px var(--glow-magenta)',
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

interface ImportResult {
  id: number
  status: string
  error_log: string | null
  affected_rows: number
}
const result = ref<ImportResult | null>(null)

const totalChunks = computed(() => {
  if (!file.value) return 0
  return Math.ceil(file.value.size / chunkSize.value)
})

const uploadPercent = computed(() => {
  if (totalChunks.value === 0) return 0
  return (uploadedChunks.value / totalChunks.value) * 100
})

async function loadAssets() {
  try {
    const res = await assetApi.list()
    assets.value = res.data
  } catch (e) {
    console.error('load assets failed', e)
  }
}

function onFileChange(e: Event) {
  const target = e.target as HTMLInputElement
  if (target.files && target.files.length > 0) {
    file.value = target.files[0]
    uploadId.value = generateUploadId()
    uploadedChunks.value = 0
    result.value = null
    paused.value = false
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
      // base64 编码（兼容二进制 SQL 文件）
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
    // 所有分片上传完成，开始导入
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
    // 已全部上传，直接进入导入
    paused.value = false
    await triggerImport()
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

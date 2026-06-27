<template>
  <div class="p-6">
    <h2 class="text-xl font-semibold mb-1">导入中心</h2>
    <p class="text-gray-600 text-sm mb-4">
      支持分片上传（最大 500MB）。SQL 导入事务保护，失败全量回滚。
    </p>

    <!-- 事务保护提示 -->
    <div class="bg-blue-50 border border-blue-200 text-blue-800 px-4 py-3 rounded mb-4 text-sm flex items-start gap-2">
      <svg class="w-4 h-4 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
        <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2h-1V9z" clip-rule="evenodd"/>
      </svg>
      <div>
        <div class="font-medium">事务保护机制</div>
        <div class="text-xs mt-1 text-blue-700">
          SQL 导入在单事务中执行，1000 行脚本第 999 行报错将全量回滚，不留任何脏数据。
          DROP/TRUNCATE/ALTER 语句会被 SQL Guard 自动拦截。
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <!-- 左侧：上传区 -->
      <div class="bg-white rounded-lg shadow p-4">
        <h3 class="font-medium mb-3">1. 选择文件与资产</h3>

        <!-- 资产选择 -->
        <div class="mb-3">
          <label class="block text-sm text-gray-600 mb-1">目标资产</label>
          <select
            v-model="assetId"
            class="w-full px-3 py-2 border rounded text-sm bg-white"
            :disabled="uploading"
          >
            <option :value="0" disabled>请选择资产</option>
            <option v-for="a in assets" :key="a.id" :value="a.id">
              {{ a.project_name }} / {{ a.db_schema }}
            </option>
          </select>
        </div>

        <!-- 导入类型 -->
        <div class="mb-3">
          <label class="block text-sm text-gray-600 mb-1">导入类型</label>
          <div class="flex gap-4">
            <label class="flex items-center gap-1.5 text-sm">
              <input type="radio" value="sql" v-model="importKind" :disabled="uploading" />
              <span>SQL 脚本</span>
            </label>
            <label class="flex items-center gap-1.5 text-sm text-gray-400">
              <input type="radio" value="csv" v-model="importKind" disabled />
              <span>CSV (未实现)</span>
            </label>
          </div>
        </div>

        <!-- 文件选择 -->
        <div class="mb-3">
          <label class="block text-sm text-gray-600 mb-1">选择文件（最大 500MB）</label>
          <input
            type="file"
            ref="fileInput"
            accept=".sql,.csv,.txt"
            @change="onFileChange"
            class="block w-full text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
            :disabled="uploading"
          />
        </div>

        <!-- 分片大小 -->
        <div class="mb-3" v-if="file">
          <label class="block text-sm text-gray-600 mb-1">分片大小</label>
          <select v-model="chunkSize" class="px-3 py-1.5 border rounded text-sm bg-white" :disabled="uploading">
            <option :value="256 * 1024">256 KB</option>
            <option :value="1024 * 1024">1 MB</option>
            <option :value="5 * 1024 * 1024">5 MB</option>
          </select>
          <span class="text-xs text-gray-400 ml-2">
            将分 {{ totalChunks }} 片上传
          </span>
        </div>

        <!-- 文件信息 -->
        <div v-if="file" class="bg-gray-50 rounded p-3 text-sm space-y-1">
          <div class="flex justify-between">
            <span class="text-gray-500">文件名</span>
            <span class="font-mono text-xs">{{ file.name }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-500">大小</span>
            <span>{{ formatSize(file.size) }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-500">upload_id</span>
            <span class="font-mono text-xs text-gray-400">{{ uploadId.slice(0, 16) }}...</span>
          </div>
        </div>

        <!-- 上传按钮 -->
        <div class="mt-4 flex gap-2">
          <button
            v-if="!uploading && !result"
            @click="startUpload"
            :disabled="!file || !assetId"
            class="flex-1 px-4 py-2 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 disabled:opacity-50"
          >
            开始上传
          </button>
          <button
            v-if="uploading"
            @click="cancelUpload"
            class="flex-1 px-4 py-2 bg-red-50 text-red-600 border border-red-200 rounded text-sm hover:bg-red-100"
          >
            取消上传
          </button>
          <button
            v-if="result"
            @click="reset"
            class="flex-1 px-4 py-2 border rounded text-sm hover:bg-gray-50"
          >
            重新上传
          </button>
        </div>
      </div>

      <!-- 右侧：进度与结果 -->
      <div class="bg-white rounded-lg shadow p-4">
        <h3 class="font-medium mb-3">2. 上传进度与导入结果</h3>

        <!-- 空状态 -->
        <div v-if="!file && !result" class="py-12 text-center text-gray-400 text-sm">
          选择文件后将显示上传进度
        </div>

        <!-- 上传进度 -->
        <div v-else-if="uploading || (uploadedChunks < totalChunks)" class="space-y-3">
          <div>
            <div class="flex justify-between text-sm mb-1">
              <span>分片上传进度</span>
              <span class="text-gray-500">{{ uploadedChunks }} / {{ totalChunks }}</span>
            </div>
            <div class="w-full h-3 bg-gray-100 rounded overflow-hidden">
              <div
                class="h-full bg-blue-500 transition-all duration-200"
                :style="{ width: uploadPercent + '%' }"
              ></div>
            </div>
            <div class="text-xs text-gray-400 mt-1">{{ uploadPercent.toFixed(1) }}%</div>
          </div>

          <!-- 当前状态 -->
          <div class="text-sm text-gray-600 bg-blue-50 px-3 py-2 rounded">
            <span v-if="uploading">正在上传分片 {{ uploadedChunks + 1 }}...</span>
            <span v-else-if="paused" class="text-orange-600">已暂停，可点击继续完成断点续传</span>
          </div>

          <!-- 断点续传按钮 -->
          <div v-if="paused && !uploading" class="flex gap-2">
            <button
              @click="resumeUpload"
              class="flex-1 px-3 py-1.5 bg-blue-600 text-white rounded text-sm hover:bg-blue-700"
            >
              继续上传（断点续传）
            </button>
            <button
              @click="reset"
              class="px-3 py-1.5 border rounded text-sm hover:bg-gray-50"
            >
              放弃
            </button>
          </div>
        </div>

        <!-- 导入中 -->
        <div v-else-if="importing" class="space-y-3">
          <div class="flex items-center gap-2 text-sm">
            <span class="inline-block w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></span>
            <span>文件已上传，正在导入数据库...</span>
          </div>
          <div class="text-xs text-gray-500 bg-yellow-50 px-3 py-2 rounded">
            事务执行中，请勿关闭页面
          </div>
        </div>

        <!-- 导入结果 -->
        <div v-else-if="result" class="space-y-3">
          <div
            :class="[
              'px-4 py-3 rounded text-sm',
              result.status === 'success'
                ? 'bg-green-50 text-green-700 border border-green-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            ]"
          >
            <div class="font-medium">
              {{ result.status === 'success' ? '导入成功' : '导入失败' }}
            </div>
            <div class="text-xs mt-1">
              任务 ID: {{ result.id }} · 影响行数: {{ result.affected_rows }}
            </div>
          </div>

          <!-- 事务回滚提示 -->
          <div v-if="result.status === 'failed'" class="bg-orange-50 border border-orange-200 px-3 py-2 rounded text-xs text-orange-700">
            <div class="font-medium mb-1">事务已回滚</div>
            <div>所有已执行语句已自动回滚，数据库无任何残留变更。</div>
          </div>

          <!-- 错误日志 -->
          <div v-if="result.error_log" class="bg-gray-900 text-gray-100 p-3 rounded text-xs font-mono overflow-x-auto max-h-48 overflow-y-auto">
            {{ result.error_log }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { assetApi, importApi } from '@/api'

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

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { X, Plus, Layers, Check } from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'
import { apiClient } from '@/composables/useApi'

const props = defineProps<{
  item?: any | null
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()

const formData = ref({
  name: props.item?.name || '',
  description: props.item?.description || '',
  current_prompt: props.item?.current_prompt || '',
  pre_prompt_id: props.item?.pre_prompt_id || null as string | null,
})

const prePrompts = ref<any[]>([])
const showAddPrePrompt = ref(false)
const addPrePromptForm = ref({ title: '', content: '' })
const addingPrePrompt = ref(false)

onMounted(async () => {
  try {
    prePrompts.value = await apiClient.get('/pre-prompts') as any[] || []
  } catch (e) {
    console.error('Failed to load pre-prompts', e)
  }
})

async function addPrePrompt() {
  if (!addPrePromptForm.value.title.trim()) return
  addingPrePrompt.value = true
  try {
    const item: any = await apiClient.post('/pre-prompts', {
      title: addPrePromptForm.value.title,
      content: addPrePromptForm.value.content
    })
    prePrompts.value.push(item)
    formData.value.pre_prompt_id = item.id
    addPrePromptForm.value = { title: '', content: '' }
    showAddPrePrompt.value = false
  } catch (e) {
    console.error('Failed to create pre-prompt', e)
    alert('创建前置 Prompt 失败，请重试')
  } finally {
    addingPrePrompt.value = false
  }
}

function clearPrePrompt() {
  formData.value.pre_prompt_id = null
}

function save() {
  if (!formData.value.name.trim()) return
  confirm({
    name: formData.value.name,
    description: formData.value.description,
    current_prompt: formData.value.current_prompt,
    pre_prompt_id: formData.value.pre_prompt_id,
  })
}
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-fade-in">
    <div class="w-full max-w-2xl relative animate-slide-up flex flex-col max-h-[90vh] bg-white/85 dark:bg-[#1c1c1e]/85 backdrop-blur-2xl rounded-3xl shadow-2xl border border-white/20 dark:border-white/10 overflow-hidden">
      <!-- 头部 -->
      <div class="flex items-center justify-between px-6 py-5 border-b border-gray-200/50 dark:border-white/10">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white tracking-wide">
          {{ item ? '编辑 Prompt Item' : '新建 Prompt Item' }}
        </h3>
        <button @click="close" class="p-1.5 bg-gray-200/50 dark:bg-gray-700/50 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-500 dark:text-gray-300 rounded-full transition-colors focus:outline-none">
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- 表单主体 -->
      <div class="p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1">
        <div>
          <label class="block text-sm font-medium text-gray-600 dark:text-gray-300 mb-2">名称 <span class="text-red-500">*</span></label>
          <input
            v-model="formData.name"
            type="text"
            class="w-full bg-gray-100/50 dark:bg-black/30 border border-transparent rounded-xl px-4 py-3 text-gray-900 dark:text-white focus:bg-white dark:focus:bg-[#2c2c2e]/80 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all placeholder:text-gray-400"
            placeholder="例如：日系校园角色扮演"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-600 dark:text-gray-300 mb-2">描述</label>
          <textarea
            v-model="formData.description"
            rows="2"
            class="w-full bg-gray-100/50 dark:bg-black/30 border border-transparent rounded-xl px-4 py-3 text-gray-900 dark:text-white focus:bg-white dark:focus:bg-[#2c2c2e]/80 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all placeholder:text-gray-400 resize-none"
            placeholder="简单描述这个 Prompt Item 的用途..."
          ></textarea>
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-600 dark:text-gray-300 mb-2">当前 Prompt</label>
          <textarea
            v-model="formData.current_prompt"
            rows="8"
            class="w-full bg-gray-100/50 dark:bg-black/30 border border-transparent rounded-xl px-4 py-3 text-gray-900 dark:text-white focus:bg-white dark:focus:bg-[#2c2c2e]/80 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all font-mono text-sm placeholder:text-gray-400"
            placeholder="输入当前使用的 Prompt..."
          ></textarea>
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-600 dark:text-gray-300 mb-2">前置 Prompt</label>
          <div class="flex items-center gap-2">
            <select
              v-model="formData.pre_prompt_id"
              class="flex-1 bg-gray-100/50 dark:bg-black/30 border border-transparent rounded-xl px-4 py-3 text-gray-900 dark:text-white focus:bg-white dark:focus:bg-[#2c2c2e]/80 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all text-sm"
            >
              <option :value="null">不使用前置 Prompt</option>
              <option v-for="p in prePrompts" :key="p.id" :value="p.id">{{ p.title }}</option>
            </select>
            <button
              v-if="formData.pre_prompt_id"
              @click="clearPrePrompt"
              class="px-3 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:bg-gray-200/50 dark:hover:bg-gray-700/50 rounded-xl transition-colors"
            >
              清除
            </button>
          </div>

          <div v-if="!showAddPrePrompt" class="mt-2">
            <button
              @click="showAddPrePrompt = true"
              class="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
            >
              <Plus class="w-3.5 h-3.5" />
              新增前置 Prompt
            </button>
          </div>

          <div v-else class="mt-3 p-4 bg-blue-50 dark:bg-blue-500/10 border border-blue-200/50 dark:border-blue-500/30 rounded-xl">
            <div class="flex items-center justify-between mb-3">
              <span class="text-sm font-bold text-gray-700 dark:text-gray-200 flex items-center gap-1.5">
                <Layers class="w-4 h-4" />
                新增前置 Prompt
              </span>
              <button @click="showAddPrePrompt = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                <X class="w-4 h-4" />
              </button>
            </div>
            <div class="space-y-3">
              <input
                v-model="addPrePromptForm.title"
                type="text"
                placeholder="标题"
                class="w-full bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white focus:border-blue-500 focus:outline-none"
              />
              <textarea
                v-model="addPrePromptForm.content"
                rows="3"
                placeholder="前置 Prompt 内容..."
                class="w-full bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white focus:border-blue-500 focus:outline-none resize-y font-mono"
              ></textarea>
              <div class="flex justify-end gap-2">
                <button @click="showAddPrePrompt = false" class="px-3 py-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">取消</button>
                <button
                  @click="addPrePrompt"
                  :disabled="!addPrePromptForm.title.trim() || addingPrePrompt"
                  class="px-4 py-1.5 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  <div v-if="addingPrePrompt" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
                  <Check v-else class="w-3.5 h-3.5" />
                  添加
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 底部按钮 -->
      <div class="px-6 py-5 bg-gray-50/50 dark:bg-black/20 flex justify-end gap-3 border-t border-gray-200/50 dark:border-white/10 rounded-b-3xl">
        <button
          @click="close"
          class="px-6 py-2.5 text-blue-500 dark:text-blue-400 font-semibold hover:bg-blue-50 dark:hover:bg-blue-500/10 rounded-xl transition-colors focus:outline-none"
        >
          取消
        </button>
        <button
          @click="save"
          class="px-6 py-2.5 bg-blue-500 hover:bg-blue-600 text-white font-semibold rounded-xl transition-all shadow-sm focus:outline-none"
        >
          {{ item ? '保存修改' : '立即创建' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(156, 163, 175, 0.4);
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(107, 114, 128, 0.6);
}
</style>

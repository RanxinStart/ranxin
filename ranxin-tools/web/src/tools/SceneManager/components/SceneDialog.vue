<script setup lang="ts">
import { ref } from 'vue'
import { X } from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'

const props = defineProps<{
  scene?: any | null
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()

const formData = ref({
  name: props.scene?.name || '',
  description: props.scene?.description || '',
  prompt_template: props.scene?.prompt_template || ''
})

function save() {
  if (!formData.value.name.trim()) return
  confirm(formData.value)
}
</script>

<template>
  <!-- 背景遮罩：深色半透明 + 模糊 -->
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-fade-in">
    <!-- 弹窗容器：毛玻璃、大圆角、细腻阴影 -->
    <div class="w-full max-w-2xl relative animate-slide-up flex flex-col max-h-[90vh] bg-white/85 dark:bg-[#1c1c1e]/85 backdrop-blur-2xl rounded-3xl shadow-2xl border border-white/20 dark:border-white/10 overflow-hidden">
      
      <!-- 头部 -->
      <div class="flex items-center justify-between px-6 py-5 border-b border-gray-200/50 dark:border-white/10">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white tracking-wide">
          {{ scene ? '编辑场景' : '新建场景' }}
        </h3>
        <!-- iOS 风格的圆形关闭按钮 -->
        <button @click="close" class="p-1.5 bg-gray-200/50 dark:bg-gray-700/50 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-500 dark:text-gray-300 rounded-full transition-colors focus:outline-none">
          <X class="w-5 h-5" />
        </button>
      </div>
      
      <!-- 表单主体 -->
      <div class="p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1">
        <div>
          <label class="block text-sm font-medium text-gray-600 dark:text-gray-300 mb-2">场景名称 <span class="text-red-500">*</span></label>
          <input 
            v-model="formData.name" 
            type="text" 
            class="w-full bg-gray-100/50 dark:bg-black/30 border border-transparent rounded-xl px-4 py-3 text-gray-900 dark:text-white focus:bg-white dark:focus:bg-[#2c2c2e]/80 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all placeholder:text-gray-400"
            placeholder="例如：日系校园角色扮演"
          />
        </div>
        
        <div>
          <label class="block text-sm font-medium text-gray-600 dark:text-gray-300 mb-2">场景描述</label>
          <textarea 
            v-model="formData.description" 
            rows="2"
            class="w-full bg-gray-100/50 dark:bg-black/30 border border-transparent rounded-xl px-4 py-3 text-gray-900 dark:text-white focus:bg-white dark:focus:bg-[#2c2c2e]/80 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all placeholder:text-gray-400 resize-none"
            placeholder="简单描述这个场景的作用..."
          ></textarea>
        </div>
        
        <div>
          <label class="block text-sm font-medium text-gray-600 dark:text-gray-300 mb-2">Prompt 模板</label>
          <textarea 
            v-model="formData.prompt_template" 
            rows="8"
            class="w-full bg-gray-100/50 dark:bg-black/30 border border-transparent rounded-xl px-4 py-3 text-gray-900 dark:text-white focus:bg-white dark:focus:bg-[#2c2c2e]/80 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all font-mono text-sm placeholder:text-gray-400"
            placeholder="输入 Agent 的 System Prompt 模板..."
          ></textarea>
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
          {{ scene ? '保存修改' : '立即创建' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 细腻的 iOS 滚动条 */
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(156, 163, 175, 0.4); /* gray-400 with opacity */
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(107, 114, 128, 0.6); /* gray-500 with opacity */
}
</style>

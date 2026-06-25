<script setup lang="ts">
import { ref, watch } from 'vue'
import { X } from 'lucide-vue-next'

const props = defineProps<{
  show: boolean
  scene: any | null
}>()

const emit = defineEmits(['close', 'save'])

const formData = ref({
  name: '',
  description: '',
  prompt_template: ''
})

watch(() => props.show, (newVal) => {
  if (newVal) {
    if (props.scene) {
      formData.value = {
        name: props.scene.name,
        description: props.scene.description || '',
        prompt_template: props.scene.prompt_template || ''
      }
    } else {
      formData.value = {
        name: '',
        description: '',
        prompt_template: ''
      }
    }
  }
})

function save() {
  if (!formData.value.name.trim()) return
  emit('save', formData.value)
}
</script>

<template>
  <div v-if="show" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
    <div class="moon-dialog w-full max-w-2xl relative animate-slide-up flex flex-col max-h-[90vh]">
      <!-- 头部 -->
      <div class="flex items-center justify-between p-6 border-b border-white/10">
        <h3 class="font-serif text-xl font-bold text-moon flex items-center gap-3">
          <span class="text-gold">◇</span>
          {{ scene ? '编辑场景' : '新建场景' }}
        </h3>
        <button @click="$emit('close')" class="text-moon-mute hover:text-gold transition-colors">
          <X class="w-6 h-6" />
        </button>
      </div>
      
      <!-- 表单主体 -->
      <div class="p-6 space-y-5 overflow-y-auto custom-scrollbar">
        <div>
          <label class="block text-sm font-bold text-moon mb-2">场景名称 <span class="text-red-400">*</span></label>
          <input 
            v-model="formData.name" 
            type="text" 
            class="w-full bg-ink-deep border border-white/20 rounded-md px-4 py-2 text-moon focus:border-gold focus:outline-none transition-colors"
            placeholder="例如：日系校园角色扮演"
          />
        </div>
        
        <div>
          <label class="block text-sm font-bold text-moon mb-2">场景描述</label>
          <textarea 
            v-model="formData.description" 
            rows="2"
            class="w-full bg-ink-deep border border-white/20 rounded-md px-4 py-2 text-moon focus:border-gold focus:outline-none transition-colors resize-none"
            placeholder="简单描述这个场景的作用..."
          ></textarea>
        </div>
        
        <div>
          <label class="block text-sm font-bold text-moon mb-2">Prompt 模板</label>
          <textarea 
            v-model="formData.prompt_template" 
            rows="8"
            class="w-full bg-ink-deep border border-white/20 rounded-md px-4 py-2 text-moon focus:border-gold focus:outline-none transition-colors font-mono text-sm"
            placeholder="输入 Agent 的 System Prompt 模板..."
          ></textarea>
        </div>
      </div>
      
      <!-- 底部按钮 -->
      <div class="p-6 border-t border-white/10 flex justify-end gap-4">
        <button 
          @click="$emit('close')"
          class="px-6 py-2 text-moon-mute hover:text-moon transition-colors font-serif"
        >
          取消
        </button>
        <button 
          @click="save"
          class="px-6 py-2 bg-gold text-ink-deep font-serif font-bold cursor-pointer hover:shadow-gold-glow hover:bg-gold-bright transition-all"
        >
          {{ scene ? '保存修改' : '立即创建' }}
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
  background: rgba(255, 255, 255, 0.05);
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(212, 175, 55, 0.3);
  border-radius: 3px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(212, 175, 55, 0.6);
}
</style>

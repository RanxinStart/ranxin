import { computed, ref } from 'vue'
import { projectApi } from '@/api'
import type { ProjectItem, SelectOption } from '@/types'

/**
 * 项目下拉列表：记忆池与项目知识库共用。
 * 各页面对"全部"的措辞不同，因此 allLabel 由调用方给出。
 */
export function useProjects(allLabel: string) {
  const projects = ref<ProjectItem[]>([])
  const loading = ref(false)

  const options = computed<SelectOption[]>(() => [
    { value: '', label: allLabel },
    ...projects.value.map(item => ({ value: item.name, label: item.name })),
  ])

  const load = async () => {
    loading.value = true
    try {
      const response = await projectApi.listProjects()
      projects.value = response.data.list || []
    } catch (error) {
      console.error('Failed to load projects:', error)
    } finally {
      loading.value = false
    }
  }

  return { projects, loading, options, load }
}

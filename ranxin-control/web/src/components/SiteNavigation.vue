<script setup lang="ts">
import { computed, ref } from 'vue'
import { onClickOutside, onKeyStroke } from '@vueuse/core'
import { ChevronDown, ExternalLink, Grid2X2 } from 'lucide-vue-next'
import { getNavigationProjects } from '../api'

const builtInSites = [
  { name: '燃芯主站', domain: 'ranxin.cc' },
  { name: '博客', domain: 'blog.ranxin.cc' },
  { name: '记忆中枢', domain: 'memory.ranxin.cc' },
  { name: '工具箱', domain: 'tools.ranxin.cc' },
  { name: '数据管理', domain: 'data.ranxin.cc' },
  { name: '控制台', domain: 'control.ranxin.cc' },
]

const container = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const open = ref(false)
const loading = ref(false)
const error = ref(false)
const projects = ref<Awaited<ReturnType<typeof getNavigationProjects>>>([])

// Registered domains are hostnames, never arbitrary URLs or executable schemes.
function validDomain(domain: string) {
  return domain.length <= 253 && domain.split('.').every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
}

const sites = computed(() => {
  const result = new Map(builtInSites.map(site => [site.domain, site]))
  for (const project of projects.value) {
    if (project.status === 'draft' || project.status === 'deprecated') continue
    for (const value of [project.domain, ...(project.extra_domains ?? [])]) {
      const domain = value.trim().toLowerCase()
      if (validDomain(domain) && !result.has(domain)) {
        result.set(domain, { name: project.display_name, domain })
      }
    }
  }
  return [...result.values()]
})

async function toggle() {
  open.value = !open.value
  if (!open.value || loading.value) return
  loading.value = true
  error.value = false
  try {
    projects.value = await getNavigationProjects()
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

onClickOutside(container, () => { open.value = false })
onKeyStroke('Escape', () => {
  if (!open.value) return
  open.value = false
  trigger.value?.focus()
})
</script>

<template>
  <div ref="container" class="relative shrink-0">
    <button
      ref="trigger"
      class="button"
      :aria-expanded="open"
      aria-controls="site-navigation"
      @click="toggle"
    >
      <Grid2X2 :size="16" aria-hidden="true" />
      全站导航
      <ChevronDown :size="14" aria-hidden="true" :class="{ 'rotate-180': open }" />
    </button>
    <nav
      v-if="open"
      id="site-navigation"
      aria-label="全站导航"
      class="site-navigation panel absolute right-0 top-full z-30 mt-3 w-80 max-w-[calc(100vw-40px)] p-3 shadow-2xl"
    >
      <div class="px-3 py-2 text-xs text-rx-muted">Ranxin 站点 · 在新标签页打开</div>
      <div class="max-h-[60dvh] overflow-y-auto">
        <a
          v-for="site in sites"
          :key="site.domain"
          :href="`https://${site.domain}/`"
          target="_blank"
          rel="noopener noreferrer"
          class="flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-rx-panel-elevated"
          @click="open = false"
        >
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-medium">{{ site.name }}</span>
            <span class="block break-all font-mono text-xs text-rx-muted">{{ site.domain }}</span>
          </span>
          <span v-if="site.domain === 'control.ranxin.cc'" class="badge shrink-0">当前站点</span>
          <ExternalLink v-else :size="14" class="shrink-0 text-rx-muted" aria-hidden="true" />
        </a>
      </div>
      <p v-if="loading" role="status" class="px-3 py-2 text-xs text-rx-muted">正在加载已注册站点…</p>
      <p v-else-if="error" role="status" class="px-3 py-2 text-xs text-rx-muted">已注册站点加载失败，重新打开可重试。常用站点仍可访问。</p>
    </nav>
  </div>
</template>

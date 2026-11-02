<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Plus, RefreshCw, Search, X, Pencil, Info } from 'lucide-vue-next'
import { createMcpService, getMcpProjects, getMcpServices, updateMcpService, unregisterMcpService } from '../../api'
import ConfirmDialog from '../ConfirmDialog.vue'
import { currentUser } from '../../auth'
import type { McpService, McpServiceRequest } from '../../types/mcp'
const services = ref<McpService[]>([])
const projects = ref<Array<{ id: number; name: string; display_name: string; domain: string }>>([])
const loading = ref(false), saving = ref(false), error = ref(''), formError = ref(''), search = ref('')
const editing = ref<McpService | null>(null), selected = ref<McpService | null>(null)
const formDialog = ref<HTMLDialogElement | null>(null), detailDialog = ref<HTMLDialogElement | null>(null)
const canManage = computed(() => currentUser.value?.role === 'super_admin')
const blank = (): McpServiceRequest => ({ project_id: 0, name: '', server_name: '', endpoint: '', target: '', resource: '', enabled: true, description: null })
const form = reactive<McpServiceRequest>(blank())
const confirmUnregister = ref(false), removing = ref(false)
const filtered = computed(() => services.value.filter(s => `${s.name} ${s.project_name} ${s.endpoint} ${s.target}`.toLowerCase().includes(search.value.toLowerCase())))
const health = (status: string) => ({ unknown: '未检测', ok: '通过', error: '失败', never: '未同步', stale: '旧快照待复核' })[status] ?? status
async function load() {
  loading.value = true; error.value = ''
  try { const [s, p] = await Promise.all([getMcpServices(), getMcpProjects()]); services.value = s.data; projects.value = p.data }
  catch (e: unknown) { error.value = e instanceof Error ? e.message : '读取注册表失败' }
  finally { loading.value = false }
}
function openForm(service?: McpService) {
  if (!canManage.value) return
  editing.value = service ?? null; formError.value = ''
  Object.assign(form, service ? { project_id: service.project_id, name: service.name, server_name: service.server_name, endpoint: service.endpoint, target: service.target, resource: service.resource, enabled: service.enabled, description: service.description } : blank())
  if (!service && projects.value[0]) { form.project_id = projects.value[0].id; fillProjectUrl() }
  formDialog.value?.showModal()
}
function fillProjectUrl() {
  const project = projects.value.find(p => p.id === form.project_id)
  if (project) { form.endpoint = `https://${project.domain}/mcp/`; form.resource = form.endpoint }
}
async function save() {
  if (saving.value) return
  saving.value = true; formError.value = ''
  try {
    const response = editing.value ? await updateMcpService(editing.value.id, { ...form }) : await createMcpService({ ...form })
    services.value = [...services.value.filter(s => s.id !== response.data.id), response.data].sort((a, b) => a.name.localeCompare(b.name))
    formDialog.value?.close()
  } catch (e: unknown) { formError.value = e instanceof Error ? e.message : '保存注册信息失败' }
  finally { saving.value = false }
}
function showDetail(service: McpService) { selected.value = service; detailDialog.value?.showModal() }
function editSelected() { const service = selected.value; detailDialog.value?.close(); if (service) openForm(service) }
function askUnregister() { detailDialog.value?.close(); confirmUnregister.value = true }
async function unregister() {
  if (!selected.value || removing.value) return
  removing.value = true
  try { await unregisterMcpService(selected.value.id); services.value = services.value.filter(s => s.id !== selected.value!.id); confirmUnregister.value = false; selected.value = null }
  catch (e: unknown) { error.value = e instanceof Error ? e.message : '注销登记失败'; confirmUnregister.value = false }
  finally { removing.value = false }
}
onMounted(load)
</script>
<template>
  <section class="mcp-registry">
    <div class="section-heading"><div><h3 class="panel-title">服务注册表</h3><p class="page-description !mt-1">登记项目归属、公开入口与资源身份，保留原有 MCP 地址。</p></div><div class="flex gap-2"><button class="button" :disabled="loading" @click="load"><RefreshCw :size="15" :class="{ 'animate-spin': loading }" />刷新</button><button v-if="canManage" class="button button-primary" :disabled="loading || !projects.length" @click="openForm()"><Plus :size="15" />注册服务</button></div></div>
    <div v-if="error" role="alert" class="notice">{{ error }}</div>
    <label class="mcp-search mb-4"><Search :size="16" /><input v-model="search" aria-label="搜索 MCP 服务" placeholder="搜索服务、项目、入口或 target…"></label>
    <div class="panel overflow-x-auto" :aria-busy="loading"><table class="w-full text-left"><thead class="bg-rx-panel-elevated/50"><tr><th>服务 / 项目</th><th>入口 / target</th><th>工具快照</th><th>目录状态</th><th class="text-right">操作</th></tr></thead><tbody><tr v-for="service in filtered" :key="service.id" class="border-t border-rx-border"><td><button class="text-rx-primary font-medium" @click="showDetail(service)">{{ service.name }}</button><p class="text-[11px] text-rx-muted mt-1">{{ service.project_name }}</p></td><td><p class="font-mono text-[11px] break-all">{{ service.endpoint }}</p><p class="text-xs text-rx-muted mt-1">target: {{ service.target || '缺省' }}</p></td><td><p>{{ service.tool_count }} 项</p><p class="text-[11px] text-rx-muted mt-1">{{ health(service.sync_status) }}</p></td><td><span class="badge" :class="service.enabled ? 'text-rx-success' : 'text-rx-muted'">{{ service.enabled ? '目录启用' : '目录停用' }}</span></td><td class="text-right"><button class="button" @click="showDetail(service)">详情</button></td></tr><tr v-if="!filtered.length"><td colspan="5" class="empty-state">{{ loading ? '正在读取注册表…' : services.length ? '没有匹配的服务。' : '暂无登记的 MCP 服务。请先在项目管理中登记归属项目，再注册服务。' }}</td></tr></tbody></table></div>
    <div class="mcp-info"><Info :size="17" /><p>注册只维护控制面元数据，不创建容器、不修改 Entry 路由、不授予 OAuth 权限。在“目录同步”中引用服务凭证并同步工具；状态仅反映最近一次真实采集结果。</p></div>
    <dialog ref="formDialog" class="mcp-dialog" aria-labelledby="service-form-title" @cancel="saving && $event.preventDefault()"><form @submit.prevent="save"><header><div><p class="eyebrow">MCP REGISTRY</p><h3 id="service-form-title">{{ editing ? '编辑服务' : '注册 MCP 服务' }}</h3></div><button class="icon-button" type="button" :disabled="saving" aria-label="关闭服务表单" @click="formDialog?.close()"><X :size="18" /></button></header><div class="mcp-dialog-body"><p class="text-xs text-rx-muted mb-5">服务归属已有项目；请勿在说明或 URL 中填写凭证。</p><fieldset :disabled="saving" class="mcp-form-grid"><label>服务名称<input v-model="form.name" maxlength="128" required></label><label>客户端标识<input v-model="form.server_name" pattern="[a-z][a-z0-9_-]{0,63}" maxlength="64" placeholder="ranxin-blog-doc" required><small>用于客户端配置，须唯一。</small></label><label class="mcp-full">归属项目<select v-model="form.project_id" required @change="fillProjectUrl"><option v-for="project in projects" :key="project.id" :value="project.id">{{ project.display_name }} · {{ project.domain }}</option></select></label><label class="mcp-full">公开 Endpoint<input v-model="form.endpoint" type="url" maxlength="2048" required><small>所属项目域名下的 HTTPS /mcp 地址。</small></label><label>target Header<input v-model="form.target" maxlength="64" placeholder="不需要时留空"></label><label class="flex items-center !flex-row !gap-2 self-center"><input v-model="form.enabled" type="checkbox" class="!w-auto">在接入目录中启用</label><label class="mcp-full">Canonical OAuth resource<input v-model="form.resource" type="url" maxlength="2048" required><small>可与其他工具集共享；保持服务已定义的资源 URI，不自动拼接 target。</small></label><label class="mcp-full">说明<textarea v-model="form.description" maxlength="2000" rows="3" /></label></fieldset><div v-if="formError" class="notice" role="alert">{{ formError }}</div><p class="text-xs text-rx-muted mt-4">关闭目录启用只会从接入配置候选中移除该项，不会停止容器、撤销凭证或阻止原地址访问。</p></div><footer><button type="button" class="button" :disabled="saving" @click="formDialog?.close()">取消</button><button type="submit" class="button button-primary" :disabled="saving">{{ saving ? '保存中…' : '保存注册信息' }}</button></footer></form></dialog>
    <dialog ref="detailDialog" class="mcp-dialog" aria-labelledby="service-detail-title"><template v-if="selected"><header><div><p class="eyebrow">SERVICE DETAIL</p><h3 id="service-detail-title">{{ selected.name }}</h3></div><button class="icon-button" aria-label="关闭服务详情" @click="detailDialog?.close()"><X :size="18" /></button></header><div class="mcp-dialog-body"><div class="grid grid-cols-3 gap-3 mb-5"><div v-for="item in [{ label: '协议可达', value: selected.protocol_status }, { label: '授权检查', value: selected.authorization_status }, { label: '工具同步', value: selected.sync_status }]" :key="item.label" class="relation-node"><p class="text-xs text-rx-muted">{{ item.label }}</p><p class="text-sm mt-2">{{ health(item.value) }}</p></div></div><dl class="mcp-definition"><dt>归属项目</dt><dd>{{ selected.project_name }}</dd><dt>客户端标识</dt><dd>{{ selected.server_name }}</dd><dt>Endpoint</dt><dd>{{ selected.endpoint }}</dd><dt>target</dt><dd>{{ selected.target || '缺省' }}</dd><dt>resource</dt><dd>{{ selected.resource }}</dd><dt>最近成功同步</dt><dd>{{ selected.last_synced_at ? new Date(selected.last_synced_at).toLocaleString('zh-CN') : '尚未同步' }}</dd><dt>说明</dt><dd>{{ selected.description || '—' }}</dd></dl></div><footer><button class="button" @click="detailDialog?.close()">关闭</button><button v-if="canManage" class="button text-rx-danger" @click="askUnregister">注销登记</button><button v-if="canManage" class="button button-primary" @click="editSelected"><Pencil :size="15" />编辑注册信息</button></footer></template></dialog>
    <ConfirmDialog v-model="confirmUnregister" title="注销 MCP 服务登记" :message="`将删除「${selected?.name ?? ''}」的注册信息和工具快照，保留审计记录。不会停止容器、修改 Entry 路由或撤销既有令牌；若 OAuth 配置仍包含该资源，接入配置仍可能显示它。`" confirm-text="注销登记" danger :loading="removing" @confirm="unregister" />
  </section>
</template>

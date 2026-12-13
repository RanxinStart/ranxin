<script setup lang="ts">
// Actors Tab - 三栏角色编辑器
// 左：角色列表 / 中：属性详情 / 右：编辑面板
// 编辑草稿独立保存，应用前不丢失（keep-alive 保留组件状态）
import { invoke } from '@tauri-apps/api/core'
import { onActivated } from 'vue'
import { useMessage } from 'naive-ui'
import { useCirnoData } from '../../composables/useCirnoData'
import type {
  ActorInfo,
  SkillInfo,
  EquipSlot,
  StateInfo,
  DataWeapon,
  DataArmor,
  DataSkill,
} from '../../types'

const { pushLog, selectedObjectId, connectionStatus } = useCirnoData()
const isConnected = computed(() => connectionStatus.value === 'connected')
const message = useMessage()

// ─── 角色列表与选中状态 ──────────────────────────────────────────────────────
const actors = ref<ActorInfo[]>([])
const selectedActorId = ref<number | null>(null)
const loadingActors = ref(false)

// 当前角色详情
const skills = ref<SkillInfo[]>([])
const equips = ref<EquipSlot[]>([])
const states = ref<StateInfo[]>([])

// 数据库目录（用于选择对话框，懒加载）
const dataWeapons = ref<DataWeapon[]>([])
const dataArmors = ref<DataArmor[]>([])
const dataSkills = ref<DataSkill[]>([])

// ─── 编辑草稿（独立于 actors 数据） ──────────────────────────────────────────
interface ActorDraft {
  name: string
  nickname: string
  level: number
  exp: number
  hp: number
  mp: number
  tp: number
  paramPlus: {
    mhp: number
    mmp: number
    atk: number
    def: number
    mat: number
    mdf: number
    agi: number
    luk: number
  }
}

const draft = ref<ActorDraft | null>(null)
// 脏字段集合（驱动橙色边框 + patch 构造）
const dirtyFields = ref<Set<string>>(new Set())
const applying = ref(false)
const actionLoading = ref(false)

// ─── 对话框状态 ──────────────────────────────────────────────────────────────
const equipModalVisible = ref(false)
const equipModalSlot = ref<EquipSlot['slot'] | null>(null)
const skillModalVisible = ref(false)
const newStateId = ref<number | null>(null)

// ─── 静态配置 ────────────────────────────────────────────────────────────────
const PARAM_DEFS = [
  { key: 'mhp', label: '最大HP' },
  { key: 'mmp', label: '最大MP' },
  { key: 'atk', label: '攻击力' },
  { key: 'def', label: '防御力' },
  { key: 'mat', label: '魔法攻击' },
  { key: 'mdf', label: '魔法防御' },
  { key: 'agi', label: '敏捷' },
  { key: 'luk', label: '幸运' },
] as const

const SLOT_DEFS: { slot: EquipSlot['slot']; label: string; kind: 'weapon' | 'armor' }[] = [
  { slot: 'weapon', label: '武器', kind: 'weapon' },
  { slot: 'shield', label: '盾', kind: 'armor' },
  { slot: 'head', label: '头', kind: 'armor' },
  { slot: 'body', label: '身', kind: 'armor' },
  { slot: 'accessory', label: '装饰', kind: 'armor' },
]

// ─── 计算属性 ────────────────────────────────────────────────────────────────
const selectedActor = computed<ActorInfo | null>(() =>
  actors.value.find((a) => a.id === selectedActorId.value) ?? null,
)

const isDirty = computed(() => dirtyFields.value.size > 0)

// 对话框中装备候选列表（首项为「卸下」id=0）
interface ModalListItem {
  id: number
  name: string
  description: string
  mpCost?: number
  tpCost?: number
}

const equipModalList = computed<ModalListItem[]>(() => {
  if (!equipModalSlot.value) return []
  const def = SLOT_DEFS.find((s) => s.slot === equipModalSlot.value)
  if (!def) return []
  const items = def.kind === 'weapon' ? dataWeapons.value : dataArmors.value
  return [
    { id: 0, name: '（卸下）', description: '' },
    ...items.map((i) => ({ id: i.id, name: i.name, description: i.description })),
  ]
})

// ─── 数据加载 ────────────────────────────────────────────────────────────────
async function loadActors() {
  if (!isConnected.value) return
  loadingActors.value = true
  try {
    const list = await invoke<ActorInfo[]>('cirno_get_actors')
    actors.value = Array.isArray(list) ? list : []
    // 选中角色已不存在时清空选中与草稿
    if (
      selectedActorId.value !== null &&
      !actors.value.find((a) => a.id === selectedActorId.value)
    ) {
      selectedActorId.value = null
      draft.value = null
      dirtyFields.value = new Set()
      selectedObjectId.value = null
    }
    pushLog('INFO', '加载角色', `共 ${actors.value.length} 名`, 'success')
  } catch (e) {
    pushLog('ERROR', '加载角色', String(e), 'fail')
  } finally {
    loadingActors.value = false
  }
}

async function loadActorDetails(id: number) {
  if (!isConnected.value) return
  try {
    const [sk, eq, st] = await Promise.all([
      invoke<SkillInfo[]>('cirno_get_actor_skills', { id }),
      invoke<EquipSlot[]>('cirno_get_actor_equips', { id }),
      invoke<StateInfo[]>('cirno_get_actor_states', { id }),
    ])
    skills.value = Array.isArray(sk) ? sk : []
    equips.value = Array.isArray(eq) ? eq : []
    states.value = Array.isArray(st) ? st : []
  } catch (e) {
    pushLog('ERROR', '加载角色详情', `id=${id} ${String(e)}`, 'fail')
  }
}

async function loadDataCatalogs() {
  if (!isConnected.value) return
  try {
    const [w, a, s] = await Promise.all([
      invoke<DataWeapon[]>('cirno_get_data_weapons'),
      invoke<DataArmor[]>('cirno_get_data_armors'),
      invoke<DataSkill[]>('cirno_get_data_skills'),
    ])
    dataWeapons.value = Array.isArray(w) ? w : []
    dataArmors.value = Array.isArray(a) ? a : []
    dataSkills.value = Array.isArray(s) ? s : []
  } catch (e) {
    pushLog('WARN', '加载数据库目录', String(e), 'fail')
  }
}

// ─── 选中角色 ────────────────────────────────────────────────────────────────
async function selectActor(id: number) {
  if (selectedActorId.value === id) return
  selectedActorId.value = id
  selectedObjectId.value = `actor:${id}`
  resetDraft()
  await loadActorDetails(id)
}

function resetDraft() {
  const a = selectedActor.value
  if (!a) {
    draft.value = null
    dirtyFields.value = new Set()
    return
  }
  draft.value = {
    name: a.name,
    nickname: a.nickname,
    level: a.level,
    exp: a.exp,
    hp: a.hp,
    mp: a.mp,
    tp: a.tp,
    paramPlus: {
      mhp: a.paramPlus?.mhp ?? 0,
      mmp: a.paramPlus?.mmp ?? 0,
      atk: a.paramPlus?.atk ?? 0,
      def: a.paramPlus?.def ?? 0,
      mat: a.paramPlus?.mat ?? 0,
      mdf: a.paramPlus?.mdf ?? 0,
      agi: a.paramPlus?.agi ?? 0,
      luk: a.paramPlus?.luk ?? 0,
    },
  }
  dirtyFields.value = new Set()
}

// ─── 草稿编辑辅助 ────────────────────────────────────────────────────────────
function markDirty(field: string) {
  if (!dirtyFields.value.has(field)) {
    dirtyFields.value.add(field)
    // 替换 Set 触发响应式更新
    dirtyFields.value = new Set(dirtyFields.value)
  }
}

function isFieldDirty(field: string): boolean {
  return dirtyFields.value.has(field)
}

// 数字输入统一处理，避免 NaN
function numFromEvent(e: Event): number {
  const raw = (e.target as HTMLInputElement).value
  const v = Number(raw)
  return Number.isFinite(v) ? Math.floor(v) : 0
}

// 文本字段编辑（在函数内做 null 收窄，规避模板内联箭头无法收窄的问题）
function updateName(e: Event) {
  if (!draft.value) return
  draft.value.name = (e.target as HTMLInputElement).value
  markDirty('name')
}

function updateNickname(e: Event) {
  if (!draft.value) return
  draft.value.nickname = (e.target as HTMLInputElement).value
  markDirty('nickname')
}

function updateTopField(field: 'level' | 'exp' | 'hp' | 'mp' | 'tp', e: Event) {
  if (!draft.value) return
  ;(draft.value as ActorDraft)[field] = numFromEvent(e)
  markDirty(field)
}

function updateParamField(key: keyof ActorDraft['paramPlus'], e: Event) {
  if (!draft.value) return
  draft.value.paramPlus[key] = numFromEvent(e)
  markDirty(`paramPlus.${key}`)
}

// ─── 应用修改 ────────────────────────────────────────────────────────────────
async function applyPatch() {
  if (!draft.value || selectedActorId.value === null || !isDirty.value || applying.value) return
  applying.value = true
  const actorId = selectedActorId.value
  const dirty = dirtyFields.value
  const d = draft.value

  // 构造 patch：仅包含脏字段
  const patch: Record<string, unknown> = {}
  if (dirty.has('name')) patch.name = d.name
  if (dirty.has('nickname')) patch.nickname = d.nickname
  if (dirty.has('level')) patch.level = d.level
  if (dirty.has('exp')) patch.exp = d.exp
  if (dirty.has('hp')) patch.hp = d.hp
  if (dirty.has('mp')) patch.mp = d.mp
  if (dirty.has('tp')) patch.tp = d.tp
  // 任一 paramPlus 字段脏则整体发送
  if (PARAM_DEFS.some((p) => dirty.has(`paramPlus.${p.key}`))) {
    patch.paramPlus = { ...d.paramPlus }
  }

  try {
    await invoke('cirno_patch_actor', { id: actorId, patch })
    pushLog('INFO', '修改角色', `#${actorId} [${Object.keys(patch).join(',')}]`, 'success')
    message.success('应用成功')
    await loadActors()
    // 若选中仍为该角色，刷新详情并重置草稿
    if (selectedActorId.value === actorId) {
      await loadActorDetails(actorId)
      resetDraft()
    }
  } catch (e) {
    pushLog('ERROR', '修改角色', `#${actorId} ${String(e)}`, 'fail')
    message.error('应用失败: ' + String(e))
  } finally {
    applying.value = false
  }
}

// ─── 快捷操作 ────────────────────────────────────────────────────────────────
function fullHp() {
  if (!draft.value || !selectedActor.value) return
  draft.value.hp = selectedActor.value.mhp
  markDirty('hp')
  message.success('已恢复满血')
}

function fullMp() {
  if (!draft.value || !selectedActor.value) return
  draft.value.mp = selectedActor.value.mmp
  markDirty('mp')
  message.success('已恢复满魔')
}

function levelUp() {
  if (!draft.value) return
  draft.value.level += 1
  markDirty('level')
  message.success('已升级')
}

// ─── 装备操作 ────────────────────────────────────────────────────────────────
function openEquipModal(slot: EquipSlot['slot']) {
  equipModalSlot.value = slot
  equipModalVisible.value = true
  if (dataWeapons.value.length === 0 || dataArmors.value.length === 0) {
    loadDataCatalogs()
  }
}

async function applyEquip(itemId: number) {
  if (selectedActorId.value === null || !equipModalSlot.value || actionLoading.value) return
  actionLoading.value = true
  const actorId = selectedActorId.value
  const slot = equipModalSlot.value
  try {
    await invoke('cirno_set_actor_equip', { actorId, slot, itemId })
    pushLog('INFO', '更换装备', `#${actorId} ${slot}=${itemId}`, 'success')
    message.success('装备已更换')
    equipModalVisible.value = false
    await loadActorDetails(actorId)
  } catch (e) {
    pushLog('ERROR', '更换装备', `#${actorId} ${slot} ${String(e)}`, 'fail')
    message.error('更换装备失败: ' + String(e))
  } finally {
    actionLoading.value = false
  }
}

function getEquipName(slot: EquipSlot['slot']): string {
  const e = equips.value.find((eq) => eq.slot === slot)
  return e?.name || '（空）'
}

// ─── 技能操作 ────────────────────────────────────────────────────────────────
function openSkillModal() {
  skillModalVisible.value = true
  if (dataSkills.value.length === 0) {
    loadDataCatalogs()
  }
}

async function addSkill(skillId: number) {
  if (selectedActorId.value === null || actionLoading.value) return
  actionLoading.value = true
  const actorId = selectedActorId.value
  try {
    await invoke('cirno_set_actor_skill', { actorId, skillId, action: 'add' })
    pushLog('INFO', '添加技能', `#${actorId} +${skillId}`, 'success')
    message.success('技能已添加')
    skillModalVisible.value = false
    await loadActorDetails(actorId)
  } catch (e) {
    pushLog('ERROR', '添加技能', `#${actorId} ${String(e)}`, 'fail')
    message.error('添加技能失败: ' + String(e))
  } finally {
    actionLoading.value = false
  }
}

async function removeSkill(skillId: number) {
  if (selectedActorId.value === null || actionLoading.value) return
  actionLoading.value = true
  const actorId = selectedActorId.value
  try {
    await invoke('cirno_set_actor_skill', { actorId, skillId, action: 'remove' })
    pushLog('INFO', '移除技能', `#${actorId} -${skillId}`, 'success')
    message.success('技能已移除')
    await loadActorDetails(actorId)
  } catch (e) {
    pushLog('ERROR', '移除技能', `#${actorId} ${String(e)}`, 'fail')
    message.error('移除技能失败: ' + String(e))
  } finally {
    actionLoading.value = false
  }
}

// ─── 状态操作 ────────────────────────────────────────────────────────────────
async function addState() {
  if (selectedActorId.value === null || newStateId.value == null || actionLoading.value) return
  actionLoading.value = true
  const actorId = selectedActorId.value
  const stateId = newStateId.value
  try {
    await invoke('cirno_set_actor_state', { actorId, stateId, action: 'add' })
    pushLog('INFO', '添加状态', `#${actorId} +${stateId}`, 'success')
    message.success('状态已添加')
    newStateId.value = null
    await loadActorDetails(actorId)
  } catch (e) {
    pushLog('ERROR', '添加状态', `#${actorId} ${String(e)}`, 'fail')
    message.error('添加状态失败: ' + String(e))
  } finally {
    actionLoading.value = false
  }
}

async function removeState(stateId: number) {
  if (selectedActorId.value === null || actionLoading.value) return
  actionLoading.value = true
  const actorId = selectedActorId.value
  try {
    await invoke('cirno_set_actor_state', { actorId, stateId, action: 'remove' })
    pushLog('INFO', '移除状态', `#${actorId} -${stateId}`, 'success')
    message.success('状态已移除')
    await loadActorDetails(actorId)
  } catch (e) {
    pushLog('ERROR', '移除状态', `#${actorId} ${String(e)}`, 'fail')
    message.error('移除状态失败: ' + String(e))
  } finally {
    actionLoading.value = false
  }
}

// ─── 显示工具函数 ────────────────────────────────────────────────────────────
function pct(cur: number, max: number): number {
  if (max <= 0) return 0
  return Math.min(100, Math.max(0, (cur / max) * 100))
}

function paramPct(v: number): number {
  // 8 项属性按 999 满值算
  return Math.min(100, Math.max(0, (v / 999) * 100))
}

function paramTotal(a: ActorInfo | null, key: keyof ActorInfo['params']): number {
  if (!a) return 0
  const base = a.params[key] ?? 0
  const plus = a.paramPlus?.[key] ?? 0
  return base + plus
}

function firstChar(name: string): string {
  return (name || '?').charAt(0).toUpperCase() || '?'
}

// ─── 初始化 ──────────────────────────────────────────────────────────────────
onMounted(() => {
  loadActors()
})

onActivated(() => {
  if (isConnected.value) {
    loadActors()
  }
})
</script>

<template>
  <div class="actors-tab h-full flex">
    <!-- 左侧：角色列表 -->
    <aside class="actor-list-panel">
      <div class="panel-header">
        <span class="panel-title">角色列表</span>
        <button
          class="icon-btn"
          :disabled="loadingActors"
          title="刷新角色列表"
          @click="loadActors"
        >
          <span :class="['refresh-icon', { spinning: loadingActors }]">↻</span>
        </button>
      </div>
      <div class="actor-list-scroll">
        <div v-if="loadingActors && actors.length === 0" class="empty-hint">加载中...</div>
        <div v-else-if="!isConnected" class="empty-hint">未连接到游戏</div>
        <div v-else-if="actors.length === 0" class="empty-hint">暂无角色数据</div>
        <div
          v-for="actor in actors"
          :key="actor.id"
          :class="['actor-card', { active: actor.id === selectedActorId }]"
          @click="selectActor(actor.id)"
        >
          <div class="actor-avatar">{{ firstChar(actor.name) }}</div>
          <div class="actor-info">
            <div class="actor-name-row">
              <span class="actor-name">{{ actor.name || '未命名' }}</span>
              <span class="actor-level">Lv.{{ actor.level }}</span>
            </div>
            <div class="actor-class">{{ actor.className || '—' }}</div>
            <div class="actor-bars">
              <div class="mini-bar hp-bar">
                <div
                  class="mini-bar-fill"
                  :style="{ width: pct(actor.hp, actor.mhp) + '%' }"
                ></div>
              </div>
              <div class="mini-bar mp-bar">
                <div
                  class="mini-bar-fill"
                  :style="{ width: pct(actor.mp, actor.mmp) + '%' }"
                ></div>
              </div>
            </div>
            <div class="actor-hp-text">
              {{ actor.hp }}/{{ actor.mhp }} · {{ actor.mp }}/{{ actor.mmp }}
            </div>
          </div>
        </div>
      </div>
    </aside>

    <!-- 中间：属性详情 -->
    <section class="actor-detail-panel">
      <div v-if="!selectedActor" class="detail-empty">
        <div class="empty-icon">▲</div>
        <div class="empty-text">从左侧选择一名角色查看详情</div>
      </div>
      <div v-else class="detail-scroll">
        <!-- 基础信息 -->
        <div class="detail-card">
          <div class="card-header">
            <span class="card-icon">◆</span>
            <span class="card-title">基础信息</span>
          </div>
          <div class="info-row">
            <span class="info-label">名字</span>
            <span class="info-value">{{ selectedActor.name || '—' }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">昵称</span>
            <span class="info-value">{{ selectedActor.nickname || '—' }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">职业</span>
            <span class="info-value">{{ selectedActor.className || '—' }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">等级</span>
            <span class="info-value mono">{{ selectedActor.level }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">经验</span>
            <span class="info-value mono">{{ selectedActor.exp }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">简介</span>
            <span class="info-value profile-text">{{ selectedActor.profile || '—' }}</span>
          </div>
        </div>

        <!-- HP/MP/TP -->
        <div class="detail-card">
          <div class="card-header">
            <span class="card-icon">◆</span>
            <span class="card-title">HP / MP / TP</span>
          </div>
          <div class="resource-row">
            <span class="res-label">HP</span>
            <div class="res-bar hp">
              <div
                class="res-bar-fill"
                :style="{ width: pct(selectedActor.hp, selectedActor.mhp) + '%' }"
              ></div>
            </div>
            <span class="res-value mono">{{ selectedActor.hp }} / {{ selectedActor.mhp }}</span>
          </div>
          <div class="resource-row">
            <span class="res-label">MP</span>
            <div class="res-bar mp">
              <div
                class="res-bar-fill"
                :style="{ width: pct(selectedActor.mp, selectedActor.mmp) + '%' }"
              ></div>
            </div>
            <span class="res-value mono">{{ selectedActor.mp }} / {{ selectedActor.mmp }}</span>
          </div>
          <div class="resource-row">
            <span class="res-label">TP</span>
            <div class="res-bar tp">
              <div
                class="res-bar-fill"
                :style="{ width: pct(selectedActor.tp, selectedActor.mtp) + '%' }"
              ></div>
            </div>
            <span class="res-value mono">{{ selectedActor.tp }} / {{ selectedActor.mtp }}</span>
          </div>
        </div>

        <!-- 8 项属性条形图 -->
        <div class="detail-card">
          <div class="card-header">
            <span class="card-icon">◆</span>
            <span class="card-title">属性</span>
          </div>
          <div v-for="p in PARAM_DEFS" :key="p.key" class="param-row">
            <span class="param-label">{{ p.label }}</span>
            <div class="param-bar">
              <div
                class="param-bar-fill"
                :style="{ width: paramPct(paramTotal(selectedActor, p.key)) + '%' }"
              ></div>
            </div>
            <span class="param-value mono">{{ paramTotal(selectedActor, p.key) }}</span>
          </div>
        </div>

        <!-- 装备 -->
        <div class="detail-card">
          <div class="card-header">
            <span class="card-icon">◆</span>
            <span class="card-title">装备</span>
          </div>
          <div v-for="s in SLOT_DEFS" :key="s.slot" class="equip-row">
            <span class="equip-slot-label">{{ s.label }}</span>
            <span class="equip-name">{{ getEquipName(s.slot) }}</span>
            <button class="mini-btn" :disabled="!isConnected" @click="openEquipModal(s.slot)">更换</button>
          </div>
        </div>

        <!-- 技能 -->
        <div class="detail-card">
          <div class="card-header">
            <span class="card-icon">◆</span>
            <span class="card-title">技能</span>
            <button class="mini-btn add-btn" :disabled="!isConnected" @click="openSkillModal">+ 添加</button>
          </div>
          <div v-if="skills.length === 0" class="empty-hint small">暂无技能</div>
          <div v-for="sk in skills" :key="sk.id" class="skill-row">
            <span class="skill-icon">◈</span>
            <span class="skill-name">{{ sk.name }}</span>
            <span class="skill-cost mono">MP {{ sk.mpCost }} / TP {{ sk.tpCost }}</span>
            <button class="mini-btn danger" :disabled="!isConnected" @click="removeSkill(sk.id)">删除</button>
          </div>
        </div>

        <!-- 状态 -->
        <div class="detail-card">
          <div class="card-header">
            <span class="card-icon">◆</span>
            <span class="card-title">状态</span>
          </div>
          <div class="state-add-row">
            <input
              v-model.number="newStateId"
              type="number"
              class="state-input"
              placeholder="状态 ID"
              min="1"
              @keyup.enter="addState"
            />
            <button class="mini-btn" :disabled="newStateId == null || !isConnected" @click="addState">添加</button>
          </div>
          <div v-if="states.length === 0" class="empty-hint small">暂无附加状态</div>
          <div v-for="st in states" :key="st.id" class="state-row">
            <span class="state-icon">◉</span>
            <span class="state-name">{{ st.name }}</span>
            <span class="state-turns mono">剩余 {{ st.turns }} 回合</span>
            <button class="mini-btn danger" :disabled="!isConnected" @click="removeState(st.id)">移除</button>
          </div>
        </div>
      </div>
    </section>

    <!-- 右侧：编辑面板 -->
    <aside class="actor-edit-panel">
      <div v-if="!selectedActor || !draft" class="detail-empty">
        <div class="empty-text">选择角色后可编辑</div>
      </div>
      <template v-else>
        <div class="panel-header">
          <span class="panel-title">编辑</span>
          <span v-if="isDirty" class="dirty-badge">未保存</span>
        </div>
        <div class="edit-scroll">
          <!-- 基础字段 -->
          <div class="edit-group">
            <div class="edit-group-title">基础</div>
            <label class="edit-field" :class="{ dirty: isFieldDirty('name') }">
              <span class="edit-label">名字</span>
              <input
                :value="draft.name"
                class="edit-input"
                @input="updateName"
              />
            </label>
            <label class="edit-field" :class="{ dirty: isFieldDirty('nickname') }">
              <span class="edit-label">昵称</span>
              <input
                :value="draft.nickname"
                class="edit-input"
                @input="updateNickname"
              />
            </label>
          </div>

          <!-- 数值字段 -->
          <div class="edit-group">
            <div class="edit-group-title">数值</div>
            <label class="edit-field" :class="{ dirty: isFieldDirty('level') }">
              <span class="edit-label">等级</span>
              <input
                :value="draft.level"
                type="number"
                class="edit-input mono"
                @input="(e) => updateTopField('level', e)"
              />
            </label>
            <label class="edit-field" :class="{ dirty: isFieldDirty('exp') }">
              <span class="edit-label">经验</span>
              <input
                :value="draft.exp"
                type="number"
                class="edit-input mono"
                @input="(e) => updateTopField('exp', e)"
              />
            </label>
            <label class="edit-field" :class="{ dirty: isFieldDirty('hp') }">
              <span class="edit-label">HP</span>
              <input
                :value="draft.hp"
                type="number"
                class="edit-input mono"
                @input="(e) => updateTopField('hp', e)"
              />
            </label>
            <label class="edit-field" :class="{ dirty: isFieldDirty('mp') }">
              <span class="edit-label">MP</span>
              <input
                :value="draft.mp"
                type="number"
                class="edit-input mono"
                @input="(e) => updateTopField('mp', e)"
              />
            </label>
            <label class="edit-field" :class="{ dirty: isFieldDirty('tp') }">
              <span class="edit-label">TP</span>
              <input
                :value="draft.tp"
                type="number"
                class="edit-input mono"
                @input="(e) => updateTopField('tp', e)"
              />
            </label>
          </div>

          <!-- 8 项属性加成（paramPlus） -->
          <div class="edit-group">
            <div class="edit-group-title">属性加成</div>
            <label
              v-for="p in PARAM_DEFS"
              :key="p.key"
              class="edit-field"
              :class="{ dirty: isFieldDirty(`paramPlus.${p.key}`) }"
            >
              <span class="edit-label">{{ p.label }}</span>
              <input
                :value="draft.paramPlus[p.key]"
                type="number"
                class="edit-input mono"
                @input="(e) => updateParamField(p.key, e)"
              />
            </label>
          </div>
        </div>

        <!-- 底部按钮组 -->
        <div class="edit-actions">
          <div class="action-row">
            <button
              class="action-btn primary"
              :disabled="!isDirty || applying || !isConnected"
              @click="applyPatch"
            >
              {{ applying ? '应用中' : '应用' }}
            </button>
            <button
              class="action-btn"
              :disabled="!isDirty || applying || !isConnected"
              @click="resetDraft"
            >
              重置
            </button>
          </div>
          <div class="action-row">
            <button class="action-btn" :disabled="!isConnected" @click="fullHp">满血</button>
            <button class="action-btn" :disabled="!isConnected" @click="fullMp">满魔</button>
            <button class="action-btn" :disabled="!isConnected" @click="levelUp">升级</button>
          </div>
        </div>
      </template>
    </aside>

    <!-- 装备选择对话框 -->
    <n-modal
      v-model:show="equipModalVisible"
      preset="card"
      :title="`选择装备 - ${equipModalSlot ?? ''}`"
      style="width: 480px; max-width: 90vw;"
      :bordered="false"
    >
      <div class="modal-list">
        <div v-if="equipModalList.length === 0" class="empty-hint">加载中...</div>
        <div
          v-for="item in equipModalList"
          :key="item.id"
          class="modal-item"
          @click="applyEquip(item.id)"
        >
          <span class="modal-item-name">{{ item.name }}</span>
          <span class="modal-item-id mono">#{{ item.id }}</span>
        </div>
      </div>
    </n-modal>

    <!-- 技能选择对话框 -->
    <n-modal
      v-model:show="skillModalVisible"
      preset="card"
      title="添加技能"
      style="width: 480px; max-width: 90vw;"
      :bordered="false"
    >
      <div class="modal-list">
        <div v-if="dataSkills.length === 0" class="empty-hint">加载中...</div>
        <div
          v-for="sk in dataSkills"
          :key="sk.id"
          class="modal-item"
          @click="addSkill(sk.id)"
        >
          <span class="modal-item-name">{{ sk.name }}</span>
          <span class="modal-item-id mono">MP {{ sk.mpCost }} · #{{ sk.id }}</span>
        </div>
      </div>
    </n-modal>
  </div>
</template>

<style lang="scss" scoped>
.actors-tab {
  width: 100%;
  background: var(--bg-color);
  font-size: 13px;
  color: var(--text-color);
}

// ─── 通用面板样式 ────────────────────────────────────────────────────────────
.actor-list-panel,
.actor-edit-panel {
  flex-shrink: 0;
  background: var(--color-bg-deep);
  display: flex;
  flex-direction: column;
}

.actor-list-panel {
  width: 220px;
  border-right: 1px solid var(--color-border-purple-2);
}

.actor-edit-panel {
  width: 280px;
  border-left: 1px solid var(--color-border-purple-2);
}

.actor-detail-panel {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 36px;
  padding: 0 12px;
  border-bottom: 1px solid var(--color-border-purple-2);
  background: linear-gradient(180deg, var(--color-bg-deep), var(--color-bg-dark));
  flex-shrink: 0;
}

.panel-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-primary-light);
  letter-spacing: 0.5px;
}

// ─── 左侧角色卡片 ────────────────────────────────────────────────────────────
.actor-list-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.actor-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px;
  margin-bottom: 6px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: rgba(42, 42, 88, 0.3);
  cursor: pointer;
  transition: all 0.18s ease;

  &:hover {
    background: var(--color-bg-pink-subtle);
    border-color: var(--color-border-purple-3);
  }

  &.active {
    background: var(--color-bg-pink-active);
    border-color: var(--color-border-pink);
    box-shadow: 0 0 12px rgba(255, 143, 163, 0.15);
  }
}

.actor-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  flex-shrink: 0;
  background: linear-gradient(135deg, var(--color-secondary), var(--color-primary-deep));
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  font-weight: 700;
  box-shadow: 0 0 8px rgba(147, 112, 219, 0.3);
}

.actor-info {
  flex: 1;
  min-width: 0;
}

.actor-name-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
}

.actor-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.actor-level {
  font-size: 11px;
  color: var(--color-primary-light);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  flex-shrink: 0;
}

.actor-class {
  font-size: 11px;
  color: var(--text-color-3);
  margin-top: 2px;
}

.actor-bars {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 6px;
}

.mini-bar {
  height: 3px;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 2px;
  overflow: hidden;
}

.mini-bar-fill {
  height: 100%;
  transition: width 0.3s ease;
}

.hp-bar .mini-bar-fill {
  background: linear-gradient(90deg, #ef4444, #ff8fa3);
}

.mp-bar .mini-bar-fill {
  background: linear-gradient(90deg, #3b82f6, #8be9fd);
}

.actor-hp-text {
  font-size: 10px;
  color: var(--text-color-3);
  margin-top: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

// ─── 中间详情空态 ────────────────────────────────────────────────────────────
.detail-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--text-color-3);
}

.empty-icon {
  font-size: 32px;
  color: var(--color-border-purple-4);
}

.empty-text {
  font-size: 12px;
  letter-spacing: 0.5px;
}

// ─── 详情卡片 ────────────────────────────────────────────────────────────────
.detail-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.detail-card {
  background: linear-gradient(135deg, rgba(52, 52, 104, 0.6), rgba(42, 42, 88, 0.6));
  border: 1px solid var(--color-border-purple-2);
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 12px;
  backdrop-filter: blur(8px);
}

.card-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--color-border-purple-2);
}

.card-icon {
  color: var(--color-primary);
  font-size: 11px;
}

.card-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-primary-light);
  letter-spacing: 0.5px;
  flex: 1;
}

.info-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding: 5px 0;
  font-size: 12px;
  gap: 12px;
}

.info-label {
  color: var(--text-color-3);
  font-size: 11px;
  flex-shrink: 0;
}

.info-value {
  color: var(--color-text-primary);
  text-align: right;
  word-break: break-all;
}

.profile-text {
  font-size: 11px;
  color: var(--text-color-2);
  line-height: 1.5;
  max-width: 320px;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

// ─── 资源条 HP/MP/TP ──────────────────────────────────────────────────────────
.resource-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}

.res-label {
  width: 24px;
  font-size: 11px;
  color: var(--text-color-2);
  font-weight: 600;
  flex-shrink: 0;
}

.res-bar {
  flex: 1;
  height: 8px;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 4px;
  overflow: hidden;
}

.res-bar-fill {
  height: 100%;
  transition: width 0.3s ease;
}

.res-bar.hp .res-bar-fill {
  background: linear-gradient(90deg, #ef4444, #ff8fa3);
  box-shadow: 0 0 6px rgba(239, 68, 68, 0.4);
}

.res-bar.mp .res-bar-fill {
  background: linear-gradient(90deg, #3b82f6, #8be9fd);
  box-shadow: 0 0 6px rgba(59, 130, 246, 0.4);
}

.res-bar.tp .res-bar-fill {
  background: linear-gradient(90deg, #facc15, #fde68a);
  box-shadow: 0 0 6px rgba(250, 204, 21, 0.4);
}

.res-value {
  font-size: 11px;
  color: var(--color-text-primary);
  min-width: 90px;
  text-align: right;
}

// ─── 属性条形图 ──────────────────────────────────────────────────────────────
.param-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}

.param-label {
  width: 60px;
  font-size: 11px;
  color: var(--text-color-2);
  flex-shrink: 0;
}

.param-bar {
  flex: 1;
  height: 6px;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 3px;
  overflow: hidden;
}

.param-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--color-secondary), var(--color-primary));
  transition: width 0.3s ease;
  box-shadow: 0 0 4px rgba(255, 143, 163, 0.3);
}

.param-value {
  font-size: 11px;
  color: var(--color-text-primary);
  font-weight: 600;
  min-width: 40px;
  text-align: right;
}

// ─── 装备/技能/状态 行 ────────────────────────────────────────────────────────
.equip-row,
.skill-row,
.state-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid var(--color-border-purple);
  font-size: 12px;

  &:last-child {
    border-bottom: none;
  }
}

.equip-slot-label {
  width: 40px;
  font-size: 11px;
  color: var(--text-color-2);
  flex-shrink: 0;
}

.equip-name {
  flex: 1;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.skill-icon,
.state-icon {
  width: 16px;
  text-align: center;
  color: var(--color-secondary-light);
  font-size: 12px;
  flex-shrink: 0;
}

.skill-name,
.state-name {
  flex: 1;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.skill-cost,
.state-turns {
  font-size: 10px;
  color: var(--text-color-3);
}

.state-add-row {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
}

.state-input {
  flex: 1;
  height: 26px;
  padding: 0 8px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  outline: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;

  &:focus {
    border-color: var(--color-primary);
  }

  &::placeholder {
    color: var(--text-color-3);
  }
}

// ─── 按钮通用样式 ────────────────────────────────────────────────────────────
.icon-btn {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 4px;
  color: var(--text-color-2);
  cursor: pointer;
  transition: all 0.18s ease;

  &:hover:not(:disabled) {
    background: var(--color-bg-pink-subtle);
    border-color: var(--color-border-pink-hover);
    color: var(--color-primary-light);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.refresh-icon {
  display: inline-block;
  font-size: 14px;

  &.spinning {
    animation: spin 0.8s linear infinite;
  }
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.mini-btn {
  height: 22px;
  padding: 0 10px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.18s ease;
  white-space: nowrap;
  letter-spacing: 0.3px;

  &:hover:not(:disabled) {
    background: var(--color-bg-pink-subtle);
    border-color: var(--color-border-pink-hover);
    color: var(--color-primary-light);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  &.danger {
    color: #fca5a5;
    border-color: rgba(239, 68, 68, 0.3);

    &:hover:not(:disabled) {
      background: rgba(239, 68, 68, 0.15);
      border-color: rgba(239, 68, 68, 0.6);
      color: #fecaca;
    }
  }

  &.add-btn {
    margin-left: auto;
  }
}

// ─── 右侧编辑面板 ────────────────────────────────────────────────────────────
.edit-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
}

.edit-group {
  margin-bottom: 14px;
}

.edit-group-title {
  font-size: 11px;
  color: var(--color-secondary-light);
  letter-spacing: 0.5px;
  margin-bottom: 6px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--color-border-purple);
}

.edit-field {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.edit-label {
  width: 56px;
  font-size: 11px;
  color: var(--text-color-3);
  flex-shrink: 0;
}

.edit-input {
  flex: 1;
  min-width: 0;
  height: 26px;
  padding: 0 8px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  outline: none;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;

  &:focus {
    border-color: var(--color-primary);
  }

  &::placeholder {
    color: var(--text-color-3);
  }
}

// 脏字段橙色边框（未保存状态）
.edit-field.dirty .edit-input {
  border-color: #f59e0b;
  box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.15);
}

.dirty-badge {
  font-size: 10px;
  padding: 2px 6px;
  background: rgba(245, 158, 11, 0.15);
  border: 1px solid rgba(245, 158, 11, 0.4);
  border-radius: 3px;
  color: #fbbf24;
  letter-spacing: 0.5px;
}

// ─── 底部按钮组 ──────────────────────────────────────────────────────────────
.edit-actions {
  flex-shrink: 0;
  padding: 10px;
  border-top: 1px solid var(--color-border-purple-2);
  background: var(--color-bg-deep);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.action-row {
  display: flex;
  gap: 6px;
}

.action-btn {
  flex: 1;
  height: 28px;
  padding: 0 10px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.18s ease;
  letter-spacing: 0.3px;

  &:hover:not(:disabled) {
    background: var(--color-bg-pink-subtle);
    border-color: var(--color-border-pink-hover);
    color: var(--color-primary-light);
  }

  &:active:not(:disabled) {
    transform: translateY(1px);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  &.primary {
    background: linear-gradient(135deg, rgba(255, 143, 163, 0.25), rgba(147, 112, 219, 0.25));
    border-color: var(--color-border-pink);
    color: var(--color-primary-light);

    &:hover:not(:disabled) {
      background: linear-gradient(135deg, rgba(255, 143, 163, 0.4), rgba(147, 112, 219, 0.4));
      border-color: var(--color-border-pink-hover);
    }
  }
}

// ─── 对话框列表 ──────────────────────────────────────────────────────────────
.modal-list {
  max-height: 400px;
  overflow-y: auto;
}

.modal-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 4px;
  cursor: pointer;
  transition: background 0.15s ease;
  font-size: 12px;

  &:hover {
    background: var(--color-bg-pink-subtle);
  }
}

.modal-item-name {
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.modal-item-id {
  color: var(--text-color-3);
  font-size: 10px;
  flex-shrink: 0;
  margin-left: 8px;
}

// ─── 空提示 ──────────────────────────────────────────────────────────────────
.empty-hint {
  text-align: center;
  padding: 20px;
  color: var(--text-color-3);
  font-size: 12px;
  font-style: italic;

  &.small {
    padding: 8px;
    font-size: 11px;
  }
}

// ─── 滚动条统一样式 ──────────────────────────────────────────────────────────
.actor-list-scroll,
.detail-scroll,
.edit-scroll,
.modal-list {
  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: rgba(34, 34, 74, 0.35);
  }

  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 3px;

    &:hover {
      background: var(--color-border-pink-hover);
    }
  }
}
</style>

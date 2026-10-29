<template>
  <div class="gd">
    <GSectionHeading
      eyebrow="Volume IV"
      title="接入指南"
      description="从端点、鉴权到 MCP / SKILL 两种接法，最后是 memoryName 命名规则与常见问题。左侧填入 API Key，本页所有示例会同步替换。"
    />

    <div class="gd__body">
      <!-- 目录 -->
      <aside class="gd__aside">
        <GSurface padding="md" class="gd__nav-card">
          <span class="label-caps">目录</span>
          <nav class="gd__nav">
            <button
              v-for="(section, index) in sections"
              :key="section.id"
              type="button"
              class="gd__nav-item"
              :class="{ 'is-active': activeSection === section.id }"
              @click="scrollToSection(section.id)"
            >
              <span class="gd__nav-num">{{ String(index + 1).padStart(2, '0') }}</span>
              <span class="gd__nav-label">{{ section.title }}</span>
            </button>
          </nav>
        </GSurface>

        <GSurface padding="md" class="gd__key-card">
          <span class="label-caps">配置选择器</span>
          <GField label="API Key" hint="由 ranxin-control 统一签发，明文仅签发时展示一次。">
            <GInput v-model="apiKeyValue" mono placeholder="粘贴 API Key" clearable />
          </GField>
          <a
            href="https://control.ranxin.cc/"
            target="_blank"
            rel="noopener noreferrer"
            class="gd__key-link"
          >
            <RIcon :icon="OpenOutline" :size="12" />
            前往 control.ranxin.cc 获取
          </a>
        </GSurface>
      </aside>

      <!-- 正文 -->
      <div class="gd__main">
        <section id="endpoint" class="gd__sec">
          <GSurface tone="paper" padding="lg">
            <div class="gsec-head">
              <span class="gsec-num">01</span>
              <h3 class="gsec-title">服务端点</h3>
            </div>
            <p class="gsec-text">
              记忆 MCP 服务采用 Streamable HTTP 传输，只有一个端点。无需携带项目或客户端参数，仅凭 API Key 鉴权。
            </p>
            <GCodeBlock code="https://memory.ranxin.cc/mcp" label="MCP Endpoint" copyable />
          </GSurface>
        </section>

        <section id="auth" class="gd__sec">
          <GSurface tone="paper" padding="lg">
            <div class="gsec-head">
              <span class="gsec-num">02</span>
              <h3 class="gsec-title">鉴权方式</h3>
            </div>
            <p class="gsec-text">
              服务使用统一 API Key 鉴权。请到 ranxin-control 的「API Key 管理」创建或获取，
              每次请求在头部携带 <code>X-API-Key</code>。记忆留痕的操作者即是你为该 Key 设置的客户端名，
              无需额外配置 Client Name / User ID。
            </p>
            <GCodeBlock :code="`X-API-Key: ${effectiveApiKey}`" label="Header" copyable />
          </GSurface>
        </section>

        <section id="mcp-setup" class="gd__sec">
          <GSurface tone="paper" padding="lg">
            <div class="gsec-head">
              <span class="gsec-num">03</span>
              <h3 class="gsec-title">接入方式 A · 常驻 mcpServers</h3>
            </div>
            <p class="gsec-text">
              若希望 MCP 始终可用（AI 可直接命中工具），在支持 MCP 的客户端中注册该服务：
            </p>
            <GCodeBlock :code="mcpConfigJson" label="mcpServers · JSON" copyable />
          </GSurface>
        </section>

        <section id="skill-setup" class="gd__sec">
          <GSurface tone="paper" padding="lg">
            <div class="gsec-head">
              <span class="gsec-num">04</span>
              <h3 class="gsec-title">接入方式 B · 按需 SKILL</h3>
            </div>
            <p class="gsec-text">
              若希望 MCP 只在需要记忆操作时才被调用，而不是常驻命中，把下面的
              <code>SKILL.md</code> 复制到你的 skill 库。它声明了何时激活、如何接入、可用工具清单，
              以及 <b>memoryName 项目命名规则</b>（AI 会在本地缓存项目名，不污染项目代码）。
            </p>
            <GCodeBlock
              :code="SKILL_TEMPLATE"
              label="SKILL.md"
              copyable
              max-height="420px"
            />
          </GSurface>
        </section>

        <section id="name-rules" class="gd__sec">
          <GSurface tone="paper" padding="lg">
            <div class="gsec-head">
              <span class="gsec-num">05</span>
              <h3 class="gsec-title">memoryName 命名规则</h3>
            </div>
            <p class="gsec-text">
              所有项目级记忆（项目知识 / 设计哲学 / 架构决策）通过 <code>project_name</code> 隔离，
              命名遵循三条强制规则：
            </p>

            <div class="grule">
              <h4 class="grule-title">规则 1 · 没有 git 地址不记录</h4>
              <p class="gsec-text">
                当前目录执行 <code>git remote get-url origin</code> 失败或为空时，
                <b>跳过所有项目级记录</b>（个人记忆不受影响）。
              </p>
            </div>

            <div class="grule">
              <h4 class="grule-title">规则 2 · name = git 最后名称 + "-" + 第一个 commit id</h4>
              <p class="gsec-text">
                取自 git 地址的最后一段（去掉 <code>.git</code>），加上 <code>-</code>，
                加上首个 commit 的短 hash：
              </p>
              <GCodeBlock
                :code="nameRuleExample"
                label="naming"
              />
            </div>

            <div class="grule">
              <h4 class="grule-title">规则 3 · AI 本地缓存，不进项目代码</h4>
              <p class="gsec-text">
                生成后缓存到 AI 自己的本地持久存储（如 Trae 的 memory 目录、用户级配置），
                <b>严禁写入项目仓库任何文件</b>。下次优先查缓存，未命中再按规则 2 生成并缓存。
              </p>
            </div>

            <div class="gcheck">
              <div class="gcheck-row">
                <span class="gcheck-mark is-yes">✓</span>
                <span>在某个项目中编写/修改代码 → <b>必须传入</b> memoryName</span>
              </div>
              <div class="gcheck-row">
                <span class="gcheck-mark is-yes">✓</span>
                <span>上传项目知识文档 → <b>强制要求</b> memoryName，否则拒绝</span>
              </div>
              <div class="gcheck-row">
                <span class="gcheck-mark is-no">✗</span>
                <span>日常闲聊、个人偏好、生活话题 → <b>不传</b> memoryName</span>
              </div>
            </div>
          </GSurface>
        </section>

        <section id="api-usage" class="gd__sec">
          <GSurface tone="paper" padding="lg">
            <div class="gsec-head">
              <span class="gsec-num">06</span>
              <h3 class="gsec-title">API 使用</h3>
            </div>

            <div v-for="api in apiExamples" :key="api.path" class="gapi">
              <div class="gapi-head">
                <span class="gapi-method" :class="`is-${api.method.toLowerCase()}`">{{ api.method }}</span>
                <code class="gapi-path">{{ api.path }}</code>
              </div>
              <p class="gsec-text">{{ api.description }}</p>
              <GCodeBlock :code="api.curl" label="curl" copyable />
            </div>
          </GSurface>
        </section>

        <section id="mcp-tools" class="gd__sec">
          <GSurface tone="paper" padding="lg">
            <div class="gsec-head">
              <span class="gsec-num">07</span>
              <h3 class="gsec-title">可用工具</h3>
            </div>

            <div v-for="group in toolGroups" :key="group.layer" class="gtools">
              <span class="gtools-layer">{{ group.layer }}</span>
              <div class="gtools-list">
                <div v-for="tool in group.tools" :key="tool.name" class="gtools-row">
                  <code class="gtools-name">{{ tool.name }}</code>
                  <span class="gtools-desc">{{ tool.description }}</span>
                </div>
              </div>
            </div>
          </GSurface>
        </section>

        <section id="faq" class="gd__sec">
          <GSurface tone="paper" padding="lg">
            <div class="gsec-head">
              <span class="gsec-num">08</span>
              <h3 class="gsec-title">注意事项与常见问题</h3>
            </div>

            <div v-for="item in faqs" :key="item.question" class="gfaq">
              <h4 class="gfaq-q">{{ item.question }}</h4>
              <p class="gsec-text">{{ item.answer }}</p>
            </div>
          </GSurface>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import GSectionHeading from '@/components/ui/GSectionHeading.vue'
import GSurface from '@/components/ui/GSurface.vue'
import GField from '@/components/ui/GField.vue'
import GInput from '@/components/ui/GInput.vue'
import GCodeBlock from '@/components/ui/GCodeBlock.vue'
import RIcon from '@/components/RIcon.vue'
import { OpenOutline } from '@vicons/ionicons5'

const sections = [
  { id: 'endpoint', title: '服务端点' },
  { id: 'auth', title: '鉴权方式' },
  { id: 'mcp-setup', title: '接入 A · 常驻配置' },
  { id: 'skill-setup', title: '接入 B · 按需 SKILL' },
  { id: 'name-rules', title: 'memoryName 规则' },
  { id: 'api-usage', title: 'API 使用' },
  { id: 'mcp-tools', title: '可用工具' },
  { id: 'faq', title: '常见问题' },
]

const apiKeyValue = ref('')
const activeSection = ref('endpoint')

const effectiveApiKey = computed(() => apiKeyValue.value || 'YOUR_API_KEY')

const mcpConfigJson = computed(() => `{
  "mcpServers": {
    "ranxin-memory": {
      "type": "http",
      "transport": "streamable",
      "url": "https://memory.ranxin.cc/mcp",
      "headers": {
        "X-API-Key": "${effectiveApiKey.value}"
      }
    }
  }
}`)

const nameRuleExample = computed(() => `repo  = git remote get-url origin 最后一段，去掉 .git
first = git rev-list --max-parents=0 HEAD 的前 7 位

memoryName = repo + "-" + first
示例: my-app-a1b2c3d`)

const apiExamples = computed(() => [
  {
    method: 'GET',
    path: '/api/memories?limit=20&offset=0',
    description: '获取记忆列表。',
    curl: `curl -H "X-API-Key: ${effectiveApiKey.value}" \\
  https://memory.ranxin.cc/api/memories?limit=20&offset=0`,
  },
  {
    method: 'POST',
    path: '/api/memories',
    description: '添加一条新记忆。',
    curl: `curl -X POST -H "X-API-Key: ${effectiveApiKey.value}" \\
  -H "Content-Type: application/json" \\
  -d '{"content": "今天完成了记忆宫殿的界面重构"}' \\
  https://memory.ranxin.cc/api/memories`,
  },
  {
    method: 'GET',
    path: '/api/memories/search?q=关键词',
    description: '语义搜索记忆。',
    curl: `curl -H "X-API-Key: ${effectiveApiKey.value}" \\
  "https://memory.ranxin.cc/api/memories/search?q=界面重构&limit=5"`,
  },
])

const toolGroups = [
  {
    layer: 'PersonalMemory',
    tools: [
      { name: 'remember_user_fact', description: '存储用户偏好、习惯、身份' },
      { name: 'search_user_memory', description: '搜索用户记忆' },
    ],
  },
  {
    layer: 'Knowledge',
    tools: [
      { name: 'store_project_knowledge', description: '存储项目文档（必须 memoryName）' },
      { name: 'search_project_knowledge', description: '搜索项目知识' },
    ],
  },
  {
    layer: 'Philosophy · 宪法级',
    tools: [
      { name: 'remember_design_philosophy', description: '存储设计理念' },
      { name: 'load_design_philosophy', description: '加载设计哲学（架构规划时必须调用）' },
    ],
  },
  {
    layer: 'Decision',
    tools: [
      { name: 'record_architecture_decision', description: '记录架构决策（ADR）' },
      { name: 'search_architecture_decision', description: '搜索架构决策' },
    ],
  },
  {
    layer: 'Episodic · 自动衰减',
    tools: [{ name: 'remember_episodic', description: '存储短期工作上下文（7 天自动衰减）' }],
  },
  {
    layer: '通用',
    tools: [
      { name: 'list_memories', description: '列出记忆，返回可用于删除/反馈的 ID' },
      { name: 'delete_memories', description: '按 ID 批量删除' },
      { name: 'feedback_memory', description: '信任度反馈（1 有用 / -1 错误）' },
    ],
  },
]

const faqs = [
  {
    question: 'API 请求返回 401 Unauthorized？',
    answer: '检查 API Key 是否正确，以及请求头是否携带了 X-API-Key: YOUR_KEY。',
  },
  {
    question: '记忆搜索结果不准确？',
    answer: '系统走语义匹配，用自然语言描述需求通常比堆关键词更准。',
  },
  {
    question: 'MCP 连接失败？',
    answer: '使用 https://memory.ranxin.cc/mcp（Streamable HTTP），并确认 X-API-Key 请求头已正确设置。',
  },
  {
    question: '为什么项目记忆没有记录？',
    answer:
      '项目级记忆遵循「没有 git 地址不记录」。当前目录无法通过 git remote get-url origin 获取远程地址时，AI 会跳过项目级记录，个人记忆不受影响。',
  },
]

// 可复制的按需 SKILL（对齐 blog 的 ranxin-blog-doc 形态）
const SKILL_TEMPLATE = `---
name: ranxin-memory
description: 按需调用 ranxin-agent-memory 记忆 MCP。仅在用户要求记忆/回忆/管理个人事实、项目知识、设计哲学、架构决策时激活，平时不加载、不命中。触发词如"记住这个""记到 memory""搜一下记忆""这个项目的设计哲学是什么""记录架构决策""存项目文档"。
---

# ranxin-memory

## When to Activate

当用户要求操作记忆系统时激活，典型表达：
- 记住："记住这个""下次记得我要用 xx"
- 回忆："搜一下记忆""我之前说过什么"
- 项目知识："存到项目文档""这个项目的架构是什么"
- 设计哲学："记住这条设计理念""加载设计哲学"
- 架构决策："记录这个架构决策""为什么选 xx"
- 管理："删掉那条记忆""列出所有记忆"

非这些场景不要加载本 MCP，避免常驻命中。

## 接入信息

- 端点：https://memory.ranxin.cc/mcp
- 传输：Streamable HTTP
- 鉴权：请求头 X-API-Key，值为用户的记忆 MCP API Key（从 ranxin-control 统一鉴权中心获取）

## memoryName 项目命名规则（强制）

所有项目级记忆（store_project_knowledge / 设计哲学 / 架构决策 / 项目搜索）必须传 project_name，命名规则：

1. **没有 git 地址不记录**：当前项目目录执行 git remote get-url origin 失败或为空时，
   跳过所有项目级记录（不调用项目级工具），个人记忆（remember_user_fact 等）不受影响。
2. **memoryName 生成**：取 git 地址的最后名称（URL path 最后一节，去掉 .git 后缀），
   加 "-"，加 git 第一个 commit 的短 hash（git rev-list --max-parents=0 HEAD 的前 7 位）。
   示例：remote 为 git@github.com:foo/my-app.git 且首个 commit 为 a1b2c3d4e5f6...，
   则 memoryName = my-app-a1b2c3d。
3. **AI 本地缓存（不进项目代码）**：生成 memoryName 后，将其缓存到你自己的本地持久存储
   （如 Trae 的 memory 目录 / 用户级配置 / 私有笔记，凡是不属于项目代码库的存储均可），
   严禁写入项目仓库的任何文件（不写 AGENTS.md、README、.env 等）。
   每次需要 project_name 时：
   - 先查本地缓存，命中则直接使用缓存的 memoryName
   - 未命中则按规则 2 生成，并写入缓存供下次使用

## 使用方式

以 Streamable HTTP + 自定义请求头方式连接该端点，然后按需调用以下工具：

- remember_user_fact：存储用户个人事实/偏好（无需 project_name）
- search_user_memory：搜索个人记忆（无需 project_name）
- store_project_knowledge：存储项目文档，分块后支持语义搜索（必须 memoryName）
- search_project_knowledge：搜索项目知识（必须 memoryName）
- remember_design_philosophy / load_design_philosophy：存储/加载设计哲学（宪法级，项目级）
- record_architecture_decision / search_architecture_decision：记录/搜索架构决策（ADR）
- remember_episodic：存储短期工作上下文（7 天自动衰减）
- list_memories：列出记忆或项目文档（返回可用于删除/反馈的 ID）
- delete_memories：按 ID 批量删除
- feedback_memory：信任度反馈（1 有用 / -1 错误）

## 注意事项

- 个人记忆与项目记忆是两个隔离层：闲聊/偏好不传 project_name，项目内容必须传。
- memoryName 全小写，同一项目所有调用保持一致（以本地缓存为准）。
- 删除是不可恢复操作，执行前向用户确认。`

const scrollToSection = (id: string) => {
  activeSection.value = id
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

let observer: IntersectionObserver | null = null

onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible.length > 0) {
        activeSection.value = visible[0].target.id
      }
    },
    { rootMargin: '-90px 0px -62% 0px', threshold: 0 },
  )

  sections.forEach(section => {
    const el = document.getElementById(section.id)
    if (el) observer?.observe(el)
  })
})

onUnmounted(() => {
  observer?.disconnect()
  observer = null
})
</script>

<style scoped>
.gd {
  display: flex;
  flex-direction: column;
}

.gd__body {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 24px;
  align-items: start;
  margin-top: 24px;
}

/* ── 左栏 ── */
.gd__aside {
  position: sticky;
  top: 76px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.gd__nav-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.gd__nav {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.gd__nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--fg-3);
  font-family: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: color var(--dur-2) var(--ease-out), background-color var(--dur-2) var(--ease-out);
}

.gd__nav-item:hover {
  color: var(--fg-1);
  background: rgba(237, 234, 244, 0.035);
}

.gd__nav-item.is-active {
  color: var(--sakura);
  background: rgba(var(--sakura-rgb) / 0.07);
}

.gd__nav-num {
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.06em;
  color: var(--fg-4);
}

.gd__nav-item.is-active .gd__nav-num {
  color: var(--sakura);
}

.gd__nav-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gd__key-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.gd__key-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--sakura);
  text-decoration: none;
}

.gd__key-link:hover {
  text-decoration: underline;
}

/* ── 正文 ── */
.gd__main {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.gd__sec {
  scroll-margin-top: 76px;
}

/* 纸页内的章节头 */
.gsec-head {
  display: flex;
  align-items: baseline;
  gap: 14px;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line-1);
}

.gsec-num {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.16em;
  color: #a4812a;
}

.gsec-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--paper-fg-1);
}

.gsec-text {
  margin: 0 0 12px;
  font-size: 13.5px;
  line-height: 1.9;
  color: var(--paper-fg-2);
}

.gsec-text:last-child {
  margin-bottom: 0;
}

.gsec-text code,
.grule code {
  padding: 1px 5px;
  border-radius: var(--r-xs);
  background: rgba(34, 28, 46, 0.07);
  font-family: var(--font-mono);
  font-size: 12px;
  color: #7a4b62;
}

.gsec-text b {
  font-weight: 600;
  color: var(--paper-fg-1);
}

/* 规则块 */
.grule {
  margin-bottom: 12px;
  padding: 14px 16px;
  border-left: 2px solid rgba(164, 129, 42, 0.5);
  border-radius: 0 var(--r-sm) var(--r-sm) 0;
  background: rgba(34, 28, 46, 0.035);
}

.grule-title {
  margin: 0 0 7px;
  font-size: 13px;
  font-weight: 600;
  color: var(--paper-fg-1);
}

.grule .gsec-text {
  margin-bottom: 10px;
  font-size: 12.5px;
}

.grule .gsec-text:last-child {
  margin-bottom: 0;
}

/* 适用场景清单 */
.gcheck {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 14px;
  padding: 13px 15px;
  border: 1px solid var(--line-1);
  border-radius: var(--r-sm);
}

.gcheck-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--paper-fg-2);
}

.gcheck-mark {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-xs);
  font-size: 10px;
}

.gcheck-mark.is-yes {
  color: #3f7a58;
  background: rgba(63, 122, 88, 0.12);
}

.gcheck-mark.is-no {
  color: #a44a4a;
  background: rgba(164, 74, 74, 0.12);
}

/* API 示例 */
.gapi {
  margin-bottom: 18px;
}

.gapi:last-child {
  margin-bottom: 0;
}

.gapi-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}

.gapi-method {
  padding: 2px 7px;
  border-radius: var(--r-xs);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.gapi-method.is-get {
  color: #3f7a58;
  background: rgba(63, 122, 88, 0.12);
}

.gapi-method.is-post {
  color: #8a5a2b;
  background: rgba(138, 90, 43, 0.12);
}

.gapi-path {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--paper-fg-1);
  word-break: break-all;
}

.gapi .gsec-text {
  font-size: 12.5px;
  margin-bottom: 8px;
}

/* 工具表 */
.gtools {
  margin-bottom: 16px;
}

.gtools:last-child {
  margin-bottom: 0;
}

.gtools-layer {
  display: block;
  margin-bottom: 8px;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #a4812a;
}

.gtools-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.gtools-row {
  display: grid;
  grid-template-columns: 236px minmax(0, 1fr);
  gap: 14px;
  align-items: baseline;
  padding: 5px 0;
  border-bottom: 1px solid var(--line-1);
}

.gtools-row:last-child {
  border-bottom: 0;
}

.gtools-name {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: #7a4b62;
  word-break: break-all;
}

.gtools-desc {
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--paper-fg-2);
}

/* FAQ */
.gfaq {
  padding: 12px 0;
  border-bottom: 1px solid var(--line-1);
}

.gfaq:last-child {
  border-bottom: 0;
  padding-bottom: 0;
}

.gfaq-q {
  margin: 0 0 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--paper-fg-1);
}

.gfaq .gsec-text {
  font-size: 12.5px;
}

@media (max-width: 1000px) {
  .gd__body {
    grid-template-columns: minmax(0, 1fr);
  }

  .gd__aside {
    position: static;
  }

  .gd__nav {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 4px;
  }

  .gd__nav-item {
    border: 1px solid var(--line-2);
  }
}

@media (max-width: 640px) {
  .gtools-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
}
</style>

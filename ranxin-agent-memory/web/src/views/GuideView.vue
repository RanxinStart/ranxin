<template>
  <div class="flex flex-col lg:flex-row gap-6 items-start w-full">
    <!-- 左侧：导航与配置面板 -->
    <div class="w-full lg:w-80 shrink-0 lg:sticky lg:top-4 flex flex-col gap-5">
      <!-- 标题 -->
      <div class="flex items-center gap-2 px-1">
        <h2 :class="tailwindStyle.sectionTitle" class="flex items-center gap-2 m-0">
          <RIcon :icon="BookOutline" :size="20" /> 使用指南
        </h2>
      </div>

      <!-- 导航菜单 -->
      <div class="flex flex-col gap-2">
        <button
          v-for="section in sections"
          :key="section.id"
          :class="[
            'w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-sm cursor-pointer transition-all duration-300',
            activeSection === section.id
              ? 'bg-[var(--color-bg-pink-subtle)] border-[var(--color-primary)] text-[var(--color-primary)] font-medium shadow-[0_0_10px_rgba(255,143,163,0.15)]'
              : 'bg-[var(--color-bg-input)] border-[var(--color-bg-pink)] text-[var(--color-text-muted)] hover:border-[var(--color-border-pink-hover)] hover:text-[var(--color-text-primary)]'
          ]"
          @click="scrollToSection(section.id)"
        >
          <RIcon :icon="section.icon" :size="16" />
          <span>{{ section.title }}</span>
        </button>
      </div>

      <!-- 配置选择器 -->
      <div class="p-5 bg-[var(--color-bg-card)] border border-[rgba(80,200,120,0.25)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)]">
        <div class="flex items-center gap-3 mb-4">
          <RIcon :icon="SettingsOutline" :size="18" class="text-emerald-400" />
          <div>
            <h4 class="text-sm font-medium text-[var(--color-text-primary)] m-0">配置选择器</h4>
            <span class="text-[11px] text-[var(--color-text-muted)]">选择后右侧代码自动填充</span>
          </div>
        </div>
        <div class="flex flex-col gap-4">
          <!-- API Key 选择 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">API Key 凭证</label>
            <SelectOptions :model-value="selectedKeyId" @update:model-value="(val: string) => selectedKeyId = val" :options="keyOptions" />
          </div>
          <!-- 客户端类型选择 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">客户端名称 (Client Name)</label>
            <SelectOptions :model-value="clientName" @update:model-value="(val: string) => clientName = val" :options="clientOptions" />
            <input
              v-if="clientName === '__custom__'"
              type="text"
              v-model="customClientName"
              placeholder="输入自定义客户端名称"
              :class="tailwindStyle.configInput"
              class="mt-1"
            />
          </div>
          <!-- User ID 输入 -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">用户唯一标识 (User ID)</label>
            <input
              type="text"
              v-model="userId"
              placeholder="输入你的用户唯一标识"
              :class="tailwindStyle.configInput"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- 右侧：详细接入指南内容 -->
    <div class="flex-1 min-w-0 space-y-6">
      <!-- 快速开始 -->
      <section id="quick-start" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="RocketOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">快速开始</h3>
        </div>
        <div :class="tailwindStyle.card">
          <div class="mb-5">
            <p class="text-sm leading-[1.7] text-[var(--color-text-muted)] m-0">
              ranxin-agent-memory 是一个基于 MCP (Model Context Protocol) 的长期记忆系统，为 AI Agent 提供持久化记忆存储和语义检索能力。
            </p>
          </div>
          <div class="flex flex-col gap-4">
            <div class="flex gap-4 items-start">
              <div :class="tailwindStyle.stepNum">1</div>
              <div>
                <h4 class="text-sm text-[var(--color-text-primary)] m-0 mb-1">获取 API Key</h4>
                <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-2">在「设置」页面创建 API 密钥</p>
                <code class="inline-block bg-[rgba(0,0,0,0.3)] px-3 py-1 rounded text-xs text-[var(--color-primary)]">设置 → API 密钥管理 → 新建密钥</code>
              </div>
            </div>
            <div class="flex gap-4 items-start">
              <div :class="tailwindStyle.stepNum">2</div>
              <div>
                <h4 class="text-sm text-[var(--color-text-primary)] m-0 mb-1">调用 API 存储记忆</h4>
                <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-2">使用 REST API 或 MCP 协议存储记忆</p>
              </div>
            </div>
            <div class="flex gap-4 items-start">
              <div :class="tailwindStyle.stepNum">3</div>
              <div>
                <h4 class="text-sm text-[var(--color-text-primary)] m-0 mb-1">通过自然语言检索</h4>
                <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-2">使用语义搜索快速找到相关记忆</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- API 使用 -->
      <section id="api-usage" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="CodeSlashOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">API 使用</h3>
        </div>
        <div :class="tailwindStyle.card">
          <div class="mb-5 last:mb-0">
            <div class="flex items-center gap-3 mb-2">
              <span class="px-2.5 py-1 rounded text-[11px] font-semibold bg-[rgba(80,200,120,0.15)] text-[#50c878]">GET</span>
              <code class="text-[13px] text-[var(--color-text-primary)]">/api/memories?limit=20&offset=0</code>
            </div>
            <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-3">获取记忆列表</p>
            <div :class="tailwindStyle.codeBlock">
              <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">curl -H "X-API-Key: {{ effectiveApiKey }}" \
  https://ranxin.cc:23598/api/memories?limit=20&offset=0</pre>
            </div>
          </div>

          <div class="mb-5 last:mb-0">
            <div class="flex items-center gap-3 mb-2">
              <span class="px-2.5 py-1 rounded text-[11px] font-semibold bg-[var(--color-bg-pink)] text-[var(--color-primary)]">POST</span>
              <code class="text-[13px] text-[var(--color-text-primary)]">/api/memories</code>
            </div>
            <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-3">添加新记忆</p>
            <div :class="tailwindStyle.codeBlock">
              <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">curl -X POST -H "X-API-Key: {{ effectiveApiKey }}" \
  -H "Content-Type: application/json" \
  -d '{"content": "今天完成了 Galgame UI 的重构"}' \
  https://ranxin.cc:23598/api/memories</pre>
            </div>
          </div>

          <div class="mb-5 last:mb-0">
            <div class="flex items-center gap-3 mb-2">
              <span class="px-2.5 py-1 rounded text-[11px] font-semibold bg-[rgba(80,200,120,0.15)] text-[#50c878]">GET</span>
              <code class="text-[13px] text-[var(--color-text-primary)]">/api/memories/search?q=关键词</code>
            </div>
            <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-3">语义搜索记忆</p>
            <div :class="tailwindStyle.codeBlock">
              <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">curl -H "X-API-Key: {{ effectiveApiKey }}" \
  "https://ranxin.cc:23598/api/memories/search?q=Galgame+UI&limit=5"</pre>
            </div>
          </div>
        </div>
      </section>

      <!-- MCP 接入指南 -->
      <section id="mcp-setup" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="CloudOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">MCP 接入指南</h3>
        </div>
        <div :class="tailwindStyle.card">
          <div class="mb-5">
            <p class="text-sm text-[var(--color-text-muted)] m-0">
              MCP (Model Context Protocol) 是一种让 AI 模型与外部工具/数据源交互的标准化协议。本系统通过 MCP Server 提供记忆存储和检索能力。
            </p>
            <p class="mt-3 px-3.5 py-2.5 bg-[rgba(255,193,7,0.08)] border-l-[3px] border-l-[#ffc107] rounded text-[#ffc107] text-[13px]">
              ⚠️ 重要变更：<code>project_name</code> 不再通过 URL 路径或 Header 传递，改为由 AI 在每次工具调用时主动传入。日常聊天可不传 project_name，仅在处理项目相关内容时传入。
            </p>
          </div>

          <div class="flex flex-col gap-6">
            <div class="p-4 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <div class="inline-block px-2.5 py-0.5 bg-[rgba(147,112,219,0.2)] text-[var(--color-secondary)] rounded text-[11px] mb-3">Step 1</div>
              <h4 class="text-sm text-[var(--color-text-primary)] m-0 mb-2">配置 MCP Server URL</h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-3">在支持 MCP 的 AI 客户端中配置本系统的 MCP 端点（Streamable HTTP 传输），URL 无需包含 project_name：</p>
              <div :class="tailwindStyle.codeBlock">
                <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">https://ranxin.cc:23598/mcp</pre>
              </div>
              <p class="text-[#ffc107] mt-2 text-xs">符合 MCP 2025-11-25 规范。旧版客户端可选用 Legacy 端点：<code>https://ranxin.cc:23598/mcp/sse</code>。</p>
            </div>

            <div class="p-4 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <div class="inline-block px-2.5 py-0.5 bg-[rgba(147,112,219,0.2)] text-[var(--color-secondary)] rounded text-[11px] mb-3">Step 2</div>
              <h4 class="text-sm text-[var(--color-text-primary)] m-0 mb-2">配置请求头（Headers）</h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-3">通过 HTTP 请求头传递认证信息和客户端标识：</p>
              <div :class="tailwindStyle.codeBlock">
                <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">X-API-Key: YOUR_MCP_API_KEY
X-Client-Name: your-client-name
X-User-ID: your-user-id</pre>
              </div>
              <div class="mt-3 border border-[var(--color-bg-pink-subtle)] rounded-md overflow-hidden">
                <div class="flex items-center gap-3 px-3.5 py-2 bg-[var(--color-bg-input-dark)]">
                  <span class="text-xs text-[var(--color-text-primary)] min-w-[130px]">请求头</span>
                  <span class="text-[11px] text-[var(--color-text-muted)] min-w-[40px] text-center">必需</span>
                  <span class="text-xs text-[var(--color-text-muted)] flex-1">说明</span>
                </div>
                <div class="flex items-center gap-3 px-3.5 py-2 border-b border-b-[rgba(255,143,163,0.06)]">
                  <span class="text-xs font-mono text-[var(--color-primary)] min-w-[130px]">X-API-Key</span>
                  <span class="text-[11px] text-[#ff6b6b] font-semibold min-w-[40px] text-center">是</span>
                  <span class="text-xs text-[var(--color-text-muted)] flex-1">在「设置」中创建的 API 密钥</span>
                </div>
                <div class="flex items-center gap-3 px-3.5 py-2 border-b border-b-[rgba(255,143,163,0.06)]">
                  <span class="text-xs font-mono text-[var(--color-primary)] min-w-[130px]">X-Client-Name</span>
                  <span class="text-[11px] text-[var(--color-text-muted)] min-w-[40px] text-center">推荐</span>
                  <span class="text-xs text-[var(--color-text-muted)] flex-1">客户端标识，如 Trae、Cursor、Claude 等</span>
                </div>
                <div class="flex items-center gap-3 px-3.5 py-2">
                  <span class="text-xs font-mono text-[var(--color-primary)] min-w-[130px]">X-User-ID</span>
                  <span class="text-[11px] text-[var(--color-text-muted)] min-w-[40px] text-center">推荐</span>
                  <span class="text-xs text-[var(--color-text-muted)] flex-1">用户唯一标识，用于隔离不同用户的记忆</span>
                </div>
              </div>
            </div>

            <div class="p-4 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <div class="inline-block px-2.5 py-0.5 bg-[rgba(147,112,219,0.2)] text-[var(--color-secondary)] rounded text-[11px] mb-3">Step 3</div>
              <h4 class="text-sm text-[var(--color-text-primary)] m-0 mb-2">project_name 传递规则</h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-3">project_name 不再通过连接配置传递，而是由 AI 在调用每个工具函数时根据当前上下文决定是否传入：</p>
              <div class="mt-3 p-3.5 px-4 bg-[rgba(20,20,40,0.4)] border border-[var(--color-bg-pink-subtle)] rounded-lg flex flex-col gap-2">
                <div class="flex items-center gap-2.5 py-1">
                  <span class="w-5 h-5 flex items-center justify-center rounded text-[11px] shrink-0 text-[#4ade80] bg-[rgba(74,222,128,0.1)]">✓</span>
                  <span class="text-[13px] text-[#c0c0d0]">正在某个项目中编写/修改代码 → <b class="text-[var(--color-text-primary)]">必须传入</b> project_name（使用项目根目录名）</span>
                </div>
                <div class="flex items-center gap-2.5 py-1">
                  <span class="w-5 h-5 flex items-center justify-center rounded text-[11px] shrink-0 text-[#4ade80] bg-[rgba(74,222,128,0.1)]">✓</span>
                  <span class="text-[13px] text-[#c0c0d0]">正在阅读/参考项目文档 → <b class="text-[var(--color-text-primary)]">必须传入</b> project_name</span>
                </div>
                <div class="flex items-center gap-2.5 py-1">
                  <span class="w-5 h-5 flex items-center justify-center rounded text-[11px] shrink-0 text-[#4ade80] bg-[rgba(74,222,128,0.1)]">✓</span>
                  <span class="text-[13px] text-[#c0c0d0]">上传项目知识文档 → <b class="text-[var(--color-text-primary)]">强制要求</b> project_name，否则拒绝</span>
                </div>
                <div class="flex items-center gap-2.5 py-1">
                  <span class="w-5 h-5 flex items-center justify-center rounded text-[11px] shrink-0 text-[#f87171] bg-[rgba(248,113,113,0.1)]">✗</span>
                  <span class="text-[13px] text-[#c0c0d0]">日常闲聊、个人偏好、生活话题 → <b class="text-[var(--color-text-primary)]">不传</b> project_name</span>
                </div>
                <div class="flex items-center gap-2.5 py-1">
                  <span class="w-5 h-5 flex items-center justify-center rounded text-[11px] shrink-0 text-[#f87171] bg-[rgba(248,113,113,0.1)]">✗</span>
                  <span class="text-[13px] text-[#c0c0d0]">通用问题、笑话、无关话题 → <b class="text-[var(--color-text-primary)]">不传</b> project_name</span>
                </div>
              </div>
              <p class="text-[#ffc107] mt-2 text-xs">命名标准：使用项目根目录名或仓库名，小写+连字符格式（如 <code>ranxin-agent-memory</code>、<code>my-web-app</code>），同一项目必须保持一致。</p>
            </div>

            <div class="p-4 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <div class="inline-block px-2.5 py-0.5 bg-[rgba(147,112,219,0.2)] text-[var(--color-secondary)] rounded text-[11px] mb-3">Step 4</div>
              <h4 class="text-sm text-[var(--color-text-primary)] m-0 mb-2">支持的 MCP 工具</h4>
              <div class="grid gap-3">
                <div class="px-3 py-2 bg-[rgba(147,112,219,0.08)] rounded-md">
                  <div class="text-[11px] text-[var(--color-secondary)] font-medium mb-1.5">PersonalMemory 层</div>
                  <div class="flex flex-col gap-1.5">
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">remember_user_fact</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">存储用户偏好/习惯/身份</span>
                    </div>
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">search_user_memory</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">搜索用户记忆</span>
                    </div>
                  </div>
                </div>
                <div class="px-3 py-2 bg-[rgba(147,112,219,0.08)] rounded-md">
                  <div class="text-[11px] text-[var(--color-secondary)] font-medium mb-1.5">Knowledge 层</div>
                  <div class="flex flex-col gap-1.5">
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">store_project_knowledge</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">存储项目文档（必须 project_name）</span>
                    </div>
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">search_project_knowledge</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">搜索项目知识</span>
                    </div>
                  </div>
                </div>
                <div class="px-3 py-2 bg-[rgba(147,112,219,0.08)] rounded-md">
                  <div class="text-[11px] text-[var(--color-secondary)] font-medium mb-1.5">Philosophy 层（宪法级）</div>
                  <div class="flex flex-col gap-1.5">
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">remember_design_philosophy</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">存储设计理念</span>
                    </div>
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">load_design_philosophy</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">加载设计哲学（架构规划时必须调用）</span>
                    </div>
                  </div>
                </div>
                <div class="px-3 py-2 bg-[rgba(147,112,219,0.08)] rounded-md">
                  <div class="text-[11px] text-[var(--color-secondary)] font-medium mb-1.5">Decision 层</div>
                  <div class="flex flex-col gap-1.5">
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">record_architecture_decision</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">记录架构决策（ADR）</span>
                    </div>
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">search_architecture_decision</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">搜索架构决策</span>
                    </div>
                  </div>
                </div>
                <div class="px-3 py-2 bg-[rgba(147,112,219,0.08)] rounded-md">
                  <div class="text-[11px] text-[var(--color-secondary)] font-medium mb-1.5">Episodic 层（自动衰减）</div>
                  <div class="flex flex-col gap-1.5">
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">remember_episodic</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">存储短期工作上下文（7天自动衰减）</span>
                    </div>
                  </div>
                </div>
                <div class="px-3 py-2 bg-[rgba(147,112,219,0.08)] rounded-md">
                  <div class="text-[11px] text-[var(--color-secondary)] font-medium mb-1.5">通用工具</div>
                  <div class="flex flex-col gap-1.5">
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">list_memories</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">列出记忆</span>
                    </div>
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">delete_memories</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">删除记忆</span>
                    </div>
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] px-2 py-0.5 rounded">feedback_memory</span>
                      <span class="text-[13px] text-[var(--color-text-muted)]">反馈记忆准确性</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="flex gap-4 p-4 bg-[rgba(147,112,219,0.08)] border border-[rgba(147,112,219,0.2)] rounded-lg">
              <RIcon :icon="CodeSlashOutline" :size="18" class="text-[var(--color-secondary)] shrink-0" />
              <div>
                <h4 class="text-sm text-[var(--color-text-primary)] m-0 mb-2">MCP 客户端配置示例（JSON）</h4>
                <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-3">将以下 <code>ranxin-memory</code> 对象添加到你的 MCP 客户端配置中（直接复制，无需外层嵌套）：</p>
                <div :class="[tailwindStyle.codeBlock, 'relative']">
                  <button
                    class="absolute top-2 right-2 px-3 py-1 bg-[var(--color-bg-pink)] border border-[var(--color-border-pink)] rounded text-[var(--color-primary)] text-[11px] cursor-pointer transition-all duration-200 z-[1] hover:bg-[rgba(255,143,163,0.25)] hover:border-[var(--color-primary)]"
                    :class="mcpCopied ? '!bg-[rgba(80,200,120,0.2)] !border-[#50c878] !text-[#50c878]' : ''"
                    @click="copyToClipboard(mcpConfigJson)"
                  >
                    <RIcon v-if="mcpCopied" :icon="CheckmarkOutline" :size="12" />
                    <RIcon v-else :icon="CopyOutline" :size="12" />
                    {{ mcpCopied ? '已复制' : '复制' }}
                  </button>
                  <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">{{ mcpConfigJson }}</pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 常见问题 -->
      <section id="faq" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="HelpBuoyOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">常见问题</h3>
        </div>
        <div :class="tailwindStyle.card">
          <div class="flex flex-col gap-5">
            <div class="p-3.5 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <h4 class="text-[13px] text-[var(--color-primary)] m-0 mb-2 flex items-start gap-1.5">
                <RIcon :icon="HelpCircleOutline" :size="14" class="shrink-0 mt-0.5" /> API 请求返回 401 Unauthorized？
              </h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0">
                A: 请检查 API Key 是否正确，以及是否在请求头中正确携带了 <code class="bg-[rgba(0,0,0,0.3)] px-1.5 py-0.5 rounded text-xs">X-API-Key: YOUR_KEY</code>
              </p>
            </div>
            <div class="p-3.5 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <h4 class="text-[13px] text-[var(--color-primary)] m-0 mb-2 flex items-start gap-1.5">
                <RIcon :icon="HelpCircleOutline" :size="14" class="shrink-0 mt-0.5" /> 记忆搜索结果不准确？
              </h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0">
                A: 系统使用语义搜索，尝试用自然语言描述你的需求，效果会更好。
              </p>
            </div>
            <div class="p-3.5 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <h4 class="text-[13px] text-[var(--color-primary)] m-0 mb-2 flex items-start gap-1.5">
                <RIcon :icon="HelpCircleOutline" :size="14" class="shrink-0 mt-0.5" /> MCP 连接失败？
              </h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0">
                A: 新客户端使用 <code class="bg-[rgba(0,0,0,0.3)] px-1.5 py-0.5 rounded text-xs">https://ranxin.cc:23598/mcp</code>（Streamable HTTP）。旧版客户端可尝试 <code class="bg-[rgba(0,0,0,0.3)] px-1.5 py-0.5 rounded text-xs">https://ranxin.cc:23598/mcp/sse</code>（Legacy SSE）。确保 API Key 有 MCP 权限，且三个请求头已正确设置。
              </p>
            </div>
            <div class="p-3.5 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <h4 class="text-[13px] text-[var(--color-primary)] m-0 mb-2 flex items-start gap-1.5">
                <RIcon :icon="HelpCircleOutline" :size="14" class="shrink-0 mt-0.5" /> 如何查看系统状态？
              </h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0">
                A: 访问「系统状态」页面查看 API、MCP 和数据库的连接状态。
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { authApi } from '@/api'
import RIcon from '@/components/RIcon.vue'
import SelectOptions from '@/components/SelectOptions.vue'
import { BookOutline, RocketOutline, CodeSlashOutline, CloudOutline, HelpBuoyOutline, SettingsOutline, CheckmarkOutline, CopyOutline, HelpCircleOutline } from '@vicons/ionicons5'

interface ApiKeyItem {
  id: string
  key_prefix: string
  label: string
  last_used_at: string | null
  created_at: string
}

const tailwindStyle = {
  card: 'p-5 min-[1920px]:p-6 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-lg',
  sectionTitle: 'text-xl font-medium text-[var(--color-text-primary)]',
  codeBlock: 'bg-[rgba(0,0,0,0.4)] rounded-lg p-3.5 overflow-x-auto',
  stepNum: 'w-8 h-8 rounded-full bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-secondary)] text-white text-sm font-semibold flex items-center justify-center shrink-0',
  configInput: 'px-3 py-2 bg-[rgba(0,0,0,0.4)] border border-[var(--color-bg-pink)] rounded-md text-[var(--color-text-primary)] text-[13px] font-mono outline-none transition-colors duration-200 focus:border-[var(--color-primary)] placeholder:text-[#555570]',
}

const sections = [
  { id: 'quick-start', title: '快速开始', icon: RocketOutline },
  { id: 'api-usage', title: 'API 使用', icon: CodeSlashOutline },
  { id: 'mcp-setup', title: 'MCP 接入', icon: CloudOutline },
  { id: 'faq', title: '常见问题', icon: HelpBuoyOutline },
]

const activeSection = ref('quick-start')

// 客户端预设，使用 PascalCase（大驼峰）
const clientPresets = ['Trae', 'Cursor', 'Claude', 'OpenClaw', 'Windsurf', 'Continue', 'Cline', 'Copilot']

const keys = ref<ApiKeyItem[]>([])
const selectedKeyId = ref('')
const apiKeyValue = ref('')

watch(selectedKeyId, (newId) => {
  if (newId) {
    try {
      const savedKeys = JSON.parse(localStorage.getItem('saved_api_keys') || '{}')
      if (savedKeys[newId]) {
        apiKeyValue.value = savedKeys[newId]
      } else {
        const keyItem = keys.value.find(k => k.id === newId)
        apiKeyValue.value = keyItem ? `${keyItem.key_prefix}••••••••` : ''
      }
    } catch {
      apiKeyValue.value = ''
    }
  } else {
    apiKeyValue.value = ''
  }
})

const clientName = ref('')
const customClientName = ref('')
const userId = ref('')
const mcpCopied = ref(false)

const keyOptions = computed(() => [
  { value: '', label: '-- 选择已有密钥 --' },
  ...keys.value.map(k => ({ value: k.id, label: k.label || k.key_prefix })),
])

const clientOptions = computed(() => [
  { value: '', label: '-- 选择客户端 --' },
  ...clientPresets.map(c => ({ value: c, label: c })),
  { value: '__custom__', label: '自定义...' },
])

const effectiveClientName = computed(() => {
  if (clientName.value === '__custom__') {
    return customClientName.value || 'your-client-name'
  }
  return clientName.value || 'your-client-name'
})

const effectiveApiKey = computed(() => {
  return apiKeyValue.value || 'YOUR_API_KEY'
})

const effectiveUserId = computed(() => {
  return userId.value || 'your-user-id'
})

const mcpConfigJson = computed(() => `{
  "ranxin-memory": {
    "url": "https://ranxin.cc:23598/mcp",
    "transport": "sse",
    "headers": {
      "X-API-Key": "${effectiveApiKey.value}",
      "X-Client-Name": "${effectiveClientName.value}",
      "X-User-ID": "${effectiveUserId.value}"
    }
  }
}`)

const loadKeys = async () => {
  try {
    const res = await authApi.listKeys()
    keys.value = res.data as ApiKeyItem[]
  } catch {
    keys.value = []
  }
}

const copyToClipboard = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    mcpCopied.value = true
    setTimeout(() => { mcpCopied.value = false }, 2000)
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = text
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    document.body.removeChild(textarea)
    mcpCopied.value = true
    setTimeout(() => { mcpCopied.value = false }, 2000)
  }
}

const scrollToSection = (id: string) => {
  activeSection.value = id
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

onMounted(() => {
  loadKeys()
})
</script>

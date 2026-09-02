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
            <span class="text-[11px] text-[var(--color-text-muted)]">粘贴后右侧配置自动填充</span>
          </div>
        </div>
        <div class="flex flex-col gap-4">
          <!-- API Key 输入（唯一必需配置） -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[var(--color-text-muted)] font-medium">API Key 凭证</label>
            <input
              type="text"
              v-model="apiKeyValue"
              placeholder="粘贴 control 签发的 API Key"
              :class="tailwindStyle.configInput"
            />
            <span class="text-[11px] text-[var(--color-text-muted)]">密钥由 ranxin-control 统一签发：control.ranxin.cc → API Key 管理</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 右侧：详细接入指南内容 -->
    <div class="flex-1 min-w-0 space-y-6">
      <!-- 服务端点 -->
      <section id="endpoint" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="RocketOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">1 · 服务端点</h3>
        </div>
        <div :class="tailwindStyle.card">
          <p class="text-sm leading-[1.7] text-[var(--color-text-muted)] m-0 mb-3">
            记忆 MCP 服务采用 Streamable HTTP 传输，端点如下（无需任何项目/客户端参数，只凭 API Key 鉴权）：
          </p>
          <div :class="tailwindStyle.codeBlock">
            <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">https://memory.ranxin.cc/mcp</pre>
          </div>
        </div>
      </section>

      <!-- 鉴权方式 -->
      <section id="auth" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="CloudOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">2 · 鉴权方式</h3>
        </div>
        <div :class="tailwindStyle.card">
          <p class="text-sm leading-[1.7] text-[var(--color-text-muted)] m-0 mb-3">
            服务使用统一 API Key 鉴权。请到 ranxin-control 统一鉴权中心的「API Key 管理」创建/获取你的 API Key，
            在每次请求头携带 <code>X-API-Key</code>。记忆留痕的操作者即是你为该 Key 设置的客户端名，
            无需额外配置 Client Name / User ID。
          </p>
          <a
            href="https://control.ranxin.cc/"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1.5 mb-3 text-[13px] text-[var(--color-primary)] hover:underline"
          >
            <RIcon :icon="OpenOutline" :size="13" /> 前往 control.ranxin.cc 获取 API Key
          </a>
          <div :class="tailwindStyle.codeBlock">
            <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">X-API-Key: {{ effectiveApiKey }}</pre>
          </div>
        </div>
      </section>

      <!-- 接入方式 A：常驻 -->
      <section id="mcp-setup" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="CodeSlashOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">3 · 接入方式 A：常驻 mcpServers 配置</h3>
        </div>
        <div :class="tailwindStyle.card">
          <p class="text-sm leading-[1.7] text-[var(--color-text-muted)] m-0 mb-3">
            若你希望 MCP 始终可用（AI 可直接命中工具），在支持 MCP 的客户端中注册该服务：
          </p>
          <div :class="[tailwindStyle.codeBlock, 'relative']">
            <button
              class="absolute top-2 right-2 px-3 py-1 bg-[var(--color-bg-pink)] border border-[var(--color-border-pink)] rounded text-[var(--color-primary)] text-[11px] cursor-pointer transition-all duration-200 z-[1] hover:bg-[rgba(255,143,163,0.25)] hover:border-[var(--color-primary)]"
              :class="mcpCopied ? '!bg-[rgba(80,200,120,0.2)] !border-[#50c878] !text-[#50c878]' : ''"
              @click="copyToClipboard(mcpConfigJson, 'mcpCopied')"
            >
              <RIcon v-if="mcpCopied" :icon="CheckmarkOutline" :size="12" />
              <RIcon v-else :icon="CopyOutline" :size="12" />
              {{ mcpCopied ? '已复制' : '复制' }}
            </button>
            <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">{{ mcpConfigJson }}</pre>
          </div>
        </div>
      </section>

      <!-- 接入方式 B：按需 SKILL -->
      <section id="skill-setup" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="BulbOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">4 · 接入方式 B：按需 SKILL（推荐）</h3>
        </div>
        <div :class="tailwindStyle.card">
          <p class="text-sm leading-[1.7] text-[var(--color-text-muted)] m-0 mb-3">
            若你希望 MCP 只在需要记忆操作时才被调用，而不是常驻命中，请将下面的 <code>SKILL.md</code> 复制到你的 skill 库。
            该 SKILL 声明了何时激活、如何接入、可用工具清单，以及 <b class="text-[var(--color-text-primary)]">memoryName 项目命名规则</b>（AI 会在本地缓存项目名，不污染项目代码）。
          </p>
          <div :class="[tailwindStyle.codeBlock, 'relative']">
            <button
              class="absolute top-2 right-2 px-3 py-1 bg-[var(--color-bg-pink)] border border-[var(--color-border-pink)] rounded text-[var(--color-primary)] text-[11px] cursor-pointer transition-all duration-200 z-[1] hover:bg-[rgba(255,143,163,0.25)] hover:border-[var(--color-primary)]"
              :class="skillCopied ? '!bg-[rgba(80,200,120,0.2)] !border-[#50c878] !text-[#50c878]' : ''"
              @click="copyToClipboard(SKILL_TEMPLATE, 'skillCopied')"
            >
              <RIcon v-if="skillCopied" :icon="CheckmarkOutline" :size="12" />
              <RIcon v-else :icon="CopyOutline" :size="12" />
              {{ skillCopied ? '已复制' : '复制' }}
            </button>
            <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">{{ SKILL_TEMPLATE }}</pre>
          </div>
        </div>
      </section>

      <!-- memoryName 命名规则 -->
      <section id="name-rules" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="GitBranchOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">5 · memoryName 项目命名规则</h3>
        </div>
        <div :class="tailwindStyle.card">
          <p class="text-sm leading-[1.7] text-[var(--color-text-muted)] m-0 mb-4">
            所有项目级记忆（项目知识 / 设计哲学 / 架构决策）通过 <code>project_name</code> 隔离，命名遵循以下三条强制规则：
          </p>
          <div class="flex flex-col gap-3">
            <div class="p-3.5 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <h4 class="text-[13px] text-[var(--color-primary)] m-0 mb-1.5">规则 1 · 没有 git 地址不记录</h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0">
                当前目录执行 <code class="bg-[rgba(0,0,0,0.3)] px-1.5 py-0.5 rounded text-xs">git remote get-url origin</code> 失败或为空时，<b class="text-[var(--color-text-primary)]">跳过所有项目级记录</b>（个人记忆不受影响）。
              </p>
            </div>
            <div class="p-3.5 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <h4 class="text-[13px] text-[var(--color-primary)] m-0 mb-1.5">规则 2 · name = git 最后名称 + "-" + 第一个 commit id</h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0 mb-2">
                memoryName 取自 git 地址的最后名称（URL path 最后一节，去掉 <code>.git</code> 后缀），加上 <code>-</code>，加上 git 第一个 commit 的短 hash：
              </p>
              <div :class="tailwindStyle.codeBlock">
                <pre class="m-0 text-xs text-[var(--color-text-primary)] font-mono whitespace-pre-wrap break-all">repo  = git remote get-url origin 最后一段，去掉 .git
first = git rev-list --max-parents=0 HEAD 的前 7 位

memoryName = repo + "-" + first
示例: my-app-a1b2c3d</pre>
              </div>
            </div>
            <div class="p-3.5 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <h4 class="text-[13px] text-[var(--color-primary)] m-0 mb-1.5">规则 3 · AI 本地缓存，不进项目代码</h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0">
                生成后 AI 将 memoryName 缓存到<b class="text-[var(--color-text-primary)]">自己的本地持久存储</b>（如 Trae 的 memory 目录、用户级配置等），<b class="text-[var(--color-text-primary)]">严禁写入项目仓库任何文件</b>。
                下次优先查缓存，命中直接使用；未命中按规则 2 重新生成并缓存。
              </p>
            </div>
          </div>
          <div class="mt-4 p-3.5 px-4 bg-[rgba(20,20,40,0.4)] border border-[var(--color-bg-pink-subtle)] rounded-lg flex flex-col gap-2">
            <div class="flex items-center gap-2.5 py-1">
              <span class="w-5 h-5 flex items-center justify-center rounded text-[11px] shrink-0 text-[#4ade80] bg-[rgba(74,222,128,0.1)]">✓</span>
              <span class="text-[13px] text-[#c0c0d0]">正在某个项目中编写/修改代码 → <b class="text-[var(--color-text-primary)]">必须传入</b> memoryName（按上述规则生成/读取缓存）</span>
            </div>
            <div class="flex items-center gap-2.5 py-1">
              <span class="w-5 h-5 flex items-center justify-center rounded text-[11px] shrink-0 text-[#4ade80] bg-[rgba(74,222,128,0.1)]">✓</span>
              <span class="text-[13px] text-[#c0c0d0]">上传项目知识文档 → <b class="text-[var(--color-text-primary)]">强制要求</b> memoryName，否则拒绝</span>
            </div>
            <div class="flex items-center gap-2.5 py-1">
              <span class="w-5 h-5 flex items-center justify-center rounded text-[11px] shrink-0 text-[#f87171] bg-[rgba(248,113,113,0.1)]">✗</span>
              <span class="text-[13px] text-[#c0c0d0]">日常闲聊、个人偏好、生活话题 → <b class="text-[var(--color-text-primary)]">不传</b> memoryName（个人记忆无需项目隔离）</span>
            </div>
          </div>
        </div>
      </section>

      <!-- API 使用 -->
      <section id="api-usage" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="CodeSlashOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">6 · API 使用</h3>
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
  https://memory.ranxin.cc/api/memories?limit=20&offset=0</pre>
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
  https://memory.ranxin.cc/api/memories</pre>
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
  "https://memory.ranxin.cc/api/memories/search?q=Galgame+UI&limit=5"</pre>
            </div>
          </div>
        </div>
      </section>

      <!-- 支持的 MCP 工具 -->
      <section id="mcp-tools" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="PulseOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">7 · 可用工具</h3>
        </div>
        <div :class="tailwindStyle.card">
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
                  <span class="text-[13px] text-[var(--color-text-muted)]">存储项目文档（必须 memoryName）</span>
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
      </section>

      <!-- 常见问题 -->
      <section id="faq" class="scroll-mt-6">
        <div class="flex items-center gap-3 mb-3">
          <RIcon :icon="HelpBuoyOutline" :size="18" class="text-[var(--color-primary)]" />
          <h3 class="text-lg font-medium text-[var(--color-text-primary)] m-0">8 · 注意事项与常见问题</h3>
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
                A: 使用 <code class="bg-[rgba(0,0,0,0.3)] px-1.5 py-0.5 rounded text-xs">https://memory.ranxin.cc/mcp</code>（Streamable HTTP），确保 <code class="bg-[rgba(0,0,0,0.3)] px-1.5 py-0.5 rounded text-xs">X-API-Key</code> 请求头已正确设置。
              </p>
            </div>
            <div class="p-3.5 bg-[rgba(0,0,0,0.2)] rounded-lg">
              <h4 class="text-[13px] text-[var(--color-primary)] m-0 mb-2 flex items-start gap-1.5">
                <RIcon :icon="HelpCircleOutline" :size="14" class="shrink-0 mt-0.5" /> 为什么项目记忆没有记录？
              </h4>
              <p class="text-[13px] text-[var(--color-text-muted)] m-0">
                A: 项目级记忆遵循「没有 git 地址不记录」规则。当前目录无法通过 <code class="bg-[rgba(0,0,0,0.3)] px-1.5 py-0.5 rounded text-xs">git remote get-url origin</code> 获取远程地址时，AI 会跳过项目级记录，个人记忆不受影响。
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import RIcon from '@/components/RIcon.vue'
import { BookOutline, RocketOutline, CodeSlashOutline, CloudOutline, HelpBuoyOutline, SettingsOutline, CheckmarkOutline, CopyOutline, HelpCircleOutline, BulbOutline, GitBranchOutline, PulseOutline, OpenOutline } from '@vicons/ionicons5'

const tailwindStyle = {
  card: 'p-5 min-[1920px]:p-6 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-lg',
  sectionTitle: 'text-xl font-medium text-[var(--color-text-primary)]',
  codeBlock: 'bg-[rgba(0,0,0,0.4)] rounded-lg p-3.5 overflow-x-auto',
  configInput: 'px-3 py-2 bg-[rgba(0,0,0,0.4)] border border-[var(--color-bg-pink)] rounded-md text-[var(--color-text-primary)] text-[13px] font-mono outline-none transition-colors duration-200 focus:border-[var(--color-primary)] placeholder:text-[#555570]',
}

const sections = [
  { id: 'endpoint', title: '服务端点', icon: RocketOutline },
  { id: 'auth', title: '鉴权方式', icon: CloudOutline },
  { id: 'mcp-setup', title: '接入 A：常驻配置', icon: CodeSlashOutline },
  { id: 'skill-setup', title: '接入 B：按需 SKILL', icon: BulbOutline },
  { id: 'name-rules', title: 'memoryName 规则', icon: GitBranchOutline },
  { id: 'api-usage', title: 'API 使用', icon: CodeSlashOutline },
  { id: 'mcp-tools', title: '可用工具', icon: PulseOutline },
  { id: 'faq', title: '常见问题', icon: HelpBuoyOutline },
]

const activeSection = ref('endpoint')

// control 签发的 API Key，由用户手动粘贴（明文仅签发时展示一次）——唯一必需配置
const apiKeyValue = ref('')

const mcpCopied = ref(false)
const skillCopied = ref(false)

const effectiveApiKey = computed(() => {
  return apiKeyValue.value || 'YOUR_API_KEY'
})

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

// 可复制的按需 SKILL（用户可粘贴到自己 skill 库使用，对齐 blog 的 ranxin-blog-doc 形态）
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

const copyToClipboard = async (text: string, copiedFlag: 'mcpCopied' | 'skillCopied') => {
  try {
    await navigator.clipboard.writeText(text)
    const flag = copiedFlag === 'mcpCopied' ? mcpCopied : skillCopied
    flag.value = true
    setTimeout(() => { flag.value = false }, 2000)
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = text
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    document.body.removeChild(textarea)
    const flag = copiedFlag === 'mcpCopied' ? mcpCopied : skillCopied
    flag.value = true
    setTimeout(() => { flag.value = false }, 2000)
  }
}

const scrollToSection = (id: string) => {
  activeSection.value = id
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}
</script>

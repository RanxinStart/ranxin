import styles from './Guide.module.css';

/**
 * MCP 接入指南页。
 * 说明如何让 AI 客户端接入博客文档 MCP 服务（ranxin-view-mcp-doc）。
 * 提供两种接入方式：常驻 mcpServers 配置 / 按需 SKILL（推荐）。
 * 仅登录后通过导航「GUIDE」入口进入。
 */

// 可复制的按需 SKILL（用户可粘贴到自己 skill 库使用）
const SKILL_TEMPLATE = `---
name: ranxin-blog-doc
description: 按需调用 ranxin-view 博客文档 MCP。仅在用户要求创建/读取/更新/删除/还原/回滚/搜索博客文档时激活，平时不加载、不命中。触发词如"写一篇博客""更新某篇文档""删除那篇文档""还原文档""回滚版本"。
---

# ranxin-blog-doc

## When to Activate

当用户要求操作 ranxin-view 博客文档时激活，典型表达：
- 创建："写一篇博客"、"新增一篇文档"
- 读取："读一下某篇文档"、"那篇文档内容是什么"
- 更新："更新某篇文档"、"改一下标题/正文"
- 删除："删掉那篇文档"、"把某篇移到回收站"
- 还原："把回收站里的某篇还原"
- 回滚："把某篇回滚到版本 N"
- 搜索/列出："找一下讲 X 的文档"、"列出某分类的文档"

非这些场景不要加载本 MCP，避免常驻命中。

## 接入信息

- 端点：https://ranxin.cc/mcp/
- 传输：Streamable HTTP
- 鉴权：请求头 X-API-Key，值为用户的博客 MCP API Key（从 ranxin-control 统一鉴权中心获取）

## 使用方式

以 Streamable HTTP + 自定义请求头方式连接该端点，然后按需调用以下工具：

- create_document：创建文档（标题/分类/正文，slug 自动生成）。分类必须从工具参数描述列出的 8 个预设分类中选择（web/system/tools/language/debug/article/ai-docs/life），禁止自创；分类以工具描述为准
- list_documents：列出文档摘要，可按分类/状态/关键词过滤
- search_documents：关键词搜索文档
- read_document：读取单篇文档完整正文
- update_document：更新文档字段，自动保存旧版本快照并 version 自增
- delete_document：软删除（进入回收站，可还原）
- restore_document：从回收站还原
- rollback_document：回滚到指定历史版本
- list_document_versions：列出历史版本，供回滚选择目标版本

## 注意事项

- slug 形如「分类/标题」，例如 ai-docs/my-doc，多次操作需保持一致。
- 删除是软删除，可用 restore_document 还原。
- 回滚前先 list_document_versions 获取合法的 target_version。
- 每次更新/回滚自动保存内容快照并生成审计日志，全程留痕。`;

export default function Guide() {
  const tools: { name: string; desc: string }[] = [
    { name: 'create_document', desc: '创建一篇新博客文档（标题/分类/正文，slug 自动生成）。分类须从 8 个预设分类中选择，见下方分类参考' },
    { name: 'list_documents', desc: '列出文档摘要列表，可按分类/状态过滤或关键词搜索' },
    { name: 'search_documents', desc: '按关键词模糊搜索文档，返回标题与 slug' },
    { name: 'read_document', desc: '读取单篇文档的完整 Markdown 正文' },
    { name: 'update_document', desc: '更新文档字段，自动保存旧版本快照并 version 自增' },
    { name: 'delete_document', desc: '软删除文档（进入回收站，可还原）' },
    { name: 'restore_document', desc: '从回收站还原已软删除的文档' },
    { name: 'rollback_document', desc: '将文档回滚到指定历史版本' },
    { name: 'list_document_versions', desc: '列出文档历史版本列表，供回滚选择目标版本' },
  ];

  // 预设文档分类（SSOT 为 mcp-doc 服务 create_document 工具参数描述，此处为展示副本）
  const categories: { slug: string; desc: string; examples: string }[] = [
    { slug: 'web', desc: '前端具体技术/框架/库', examples: 'Vue3、React、Webpack、Vite、CSS、Axios' },
    { slug: 'system', desc: '后端/系统级', examples: 'NodeJs、KoaJs、Rust/Axum、Log4js' },
    { slug: 'tools', desc: '开发工具', examples: 'Git、Yarn、NPM、SSH-Keygen' },
    { slug: 'language', desc: '编程语言基础', examples: 'Rust 基础、TypeScript 语法' },
    { slug: 'debug', desc: '调试踩坑', examples: 'Live2D Widget 踩坑、Bug 复盘' },
    { slug: 'article', desc: '通用技术文章/方法论/实践指南', examples: 'VSCode 插件开发、RPC 方案、HTTP→HTTPS' },
    { slug: 'ai-docs', desc: 'AI 使用相关', examples: 'Skill 优化、提示词、AI 辅助设计' },
    { slug: 'life', desc: '生活记录', examples: '日常随想、生活日常、兴趣' },
  ];

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <div className={styles.header}>
          <span className={styles.kicker}>DOCUMENTATION</span>
          <h1 className={styles.title}>博客文档 MCP 接入指南</h1>
          <p className={styles.subtitle}>
            通过 MCP 协议让 AI 助理对博客文档进行增删改查、还原与回滚操作，全程留痕。
            提供<b>常驻配置</b>与<b>按需 SKILL</b>两种接入方式。
          </p>
        </div>

        {/* 端点 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>1 · 服务端点</h2>
          <p className={styles.blockText}>
            博客文档 MCP 服务采用 Streamable HTTP 传输，暴露于当前站点 <code>/mcp/</code> 路径：
          </p>
          <pre className={styles.code}>{`MCP_ENDPOINT = https://ranxin.cc/mcp/`}</pre>
        </section>

        {/* 鉴权 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>2 · 鉴权方式</h2>
          <p className={styles.blockText}>
            服务使用统一 API Key 鉴权。请到 ranxin-control 统一鉴权中心的「API Key 管理」
            创建/获取你的 API Key，并在每次请求头携带 <code>X-API-Key</code>。
            留痕的操作者即是你为该 Key 设置的客户端名。
          </p>
          <pre className={styles.code}>{`X-API-Key: <你的 API Key>`}</pre>
        </section>

        {/* 接入方式 A：常驻 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>3 · 接入方式 A：常驻 mcpServers 配置</h2>
          <p className={styles.blockText}>
            若你希望 MCP 始终可用（AI 可直接命中工具），在支持 MCP 的客户端中注册该服务：
          </p>
          <pre className={styles.code}>
{`{
  "mcpServers": {
    "ranxin-blog-doc": {
      "type": "http",
      "transport": "streamable",
      "url": "https://ranxin.cc/mcp/",
      "headers": {
        "X-API-Key": "<你的 API Key>"
      }
    }
  }
}`}
          </pre>
        </section>

        {/* 接入方式 B：按需 SKILL */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>4 · 接入方式 B：按需 SKILL（推荐）</h2>
          <p className={styles.blockText}>
            若你希望 MCP 只在需要操作博客文档时才被调用，而不是常驻命中，
            请将下面的 <code>SKILL.md</code> 复制到你的 skill 库。
            该 SKILL 声明了何时激活、如何接入，以及可用工具清单。
          </p>
          <pre className={styles.code}>{SKILL_TEMPLATE}</pre>
        </section>

        {/* 工具列表 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>5 · 可用工具</h2>
          <div className={styles.toolTable}>
            {tools.map((t) => (
              <div className={styles.toolRow} key={t.name}>
                <code className={styles.toolName}>{t.name}</code>
                <span className={styles.toolDesc}>{t.desc}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 分类参考 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>6 · 文档分类参考</h2>
          <p className={styles.blockText}>
            创建文档时 <code>category</code> 必须从以下 8 个预设分类中选择，禁止自创分类名。
            分类的唯一事实来源是 <code>create_document</code> 工具参数描述（分类调整后自动对所有客户端生效），本表为展示副本。
            不确定归属时优先选 <code>article</code> 作为兜底。
          </p>
          <div className={styles.toolTable}>
            {categories.map((c) => (
              <div className={styles.toolRow} key={c.slug}>
                <code className={styles.toolName}>{c.slug}</code>
                <span className={styles.toolDesc}>
                  {c.desc}（如 {c.examples}）
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* 注意事项 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>7 · 注意事项</h2>
          <ul className={styles.notes}>
            <li>文档 <code>slug</code> 形如「分类/标题」，例如 <code>ai-docs/my-doc</code>，多个操作间需保持一致。</li>
            <li>创建文档只需提供标题、分类与正文，slug 由后端自动生成；分类必须从 8 个预设分类中选择。</li>
            <li>删除是软删除，文档会进入回收站，可通过 <code>restore_document</code> 还原。</li>
            <li>回滚前请先用 <code>list_document_versions</code> 获取合法的目标版本号。</li>
            <li>每次更新/回滚都会自动保存完整内容快照并生成审计日志，便于留痕追溯。</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
import styles from './Guide.module.css';

/**
 * MCP 接入指南页。
 * 说明如何让 AI 客户端接入博客文档 MCP 服务（ranxin-view-mcp-doc）。
 * 仅登录后通过导航「指南」入口进入。
 */
export default function Guide() {
  const tools: { name: string; desc: string }[] = [
    { name: 'create_document', desc: '创建一篇新博客文档（标题/分类/正文，slug 自动生成）' },
    { name: 'list_documents', desc: '列出文档摘要列表，可按分类/状态过滤或关键词搜索' },
    { name: 'search_documents', desc: '按关键词模糊搜索文档，返回标题与 slug' },
    { name: 'read_document', desc: '读取单篇文档的完整 Markdown 正文' },
    { name: 'update_document', desc: '更新文档字段，自动保存旧版本快照并 version 自增' },
    { name: 'delete_document', desc: '软删除文档（进入回收站，可还原）' },
    { name: 'restore_document', desc: '从回收站还原已软删除的文档' },
    { name: 'rollback_document', desc: '将文档回滚到指定历史版本' },
    { name: 'list_document_versions', desc: '列出文档历史版本列表，供回滚选择目标版本' },
  ];

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <div className={styles.header}>
          <span className={styles.kicker}>DOCUMENTATION</span>
          <h1 className={styles.title}>博客文档 MCP 接入指南</h1>
          <p className={styles.subtitle}>
            通过 MCP 协议让 AI 助理对博客文档进行增删改查、还原与回滚操作，全程留痕。
          </p>
        </div>

        {/* 端点 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>1 · 服务端点</h2>
          <p className={styles.blockText}>
            博客文档 MCP 服务采用 Streamable HTTP 传输，暴露于当前站点 <code>/mcp/</code> 路径：
          </p>
          <pre className={styles.code}>
{`MCP_ENDPOINT = https://ranxin.cc/mcp/`}
          </pre>
        </section>

        {/* 鉴权 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>2 · 鉴权方式</h2>
          <p className={styles.blockText}>
            服务使用统一 API Key 鉴权。请到 ranxin-control 统一鉴权中心的「API Key 管理」
            创建/获取你的 API Key，并在每次请求头携带 <code>X-API-Key</code>。
            留痕的操作者即是你为该 Key 设置的客户端名。
          </p>
          <pre className={styles.code}>
{`X-API-Key: <你的 API Key>`}
          </pre>
        </section>

        {/* 客户端配置 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>3 · 客户端配置示例</h2>
          <p className={styles.blockText}>
            在支持 MCP 的 AI 客户端（如 Claude Code / OpenClaw）中，以 Streamable HTTP + 自定义请求头
            方式注册该服务：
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

        {/* 工具列表 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>4 · 可用工具</h2>
          <div className={styles.toolTable}>
            {tools.map((t) => (
              <div className={styles.toolRow} key={t.name}>
                <code className={styles.toolName}>{t.name}</code>
                <span className={styles.toolDesc}>{t.desc}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 注意事项 */}
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>5 · 注意事项</h2>
          <ul className={styles.notes}>
            <li>文档 <code>slug</code> 形如「分类/标题」，例如 <code>ai-docs/my-doc</code>，多个操作间需保持一致。</li>
            <li>创建文档时只需提供标题、分类与正文，slug 由后端自动生成。</li>
            <li>删除是软删除，文档会进入回收站，可通过 <code>restore_document</code> 还原。</li>
            <li>回滚前请先用 <code>list_document_versions</code> 获取合法的目标版本号。</li>
            <li>每次更新/回滚都会自动保存完整内容快照并生成审计日志，便于留痕追溯。</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
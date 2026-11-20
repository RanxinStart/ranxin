# Ranxin 技能库

`ranxin-skill` 管理技能草稿、审核、版本与发布。Control 管理账号和文件资产，Ranxin Data 管理两个子系统各自的 Schema。

## 发布技能

1. 用 Control 账号登录技能库。管理员可以提交草稿和审核，超级管理员可以发布和切换默认版本，Viewer 可以搜索和下载已发布的版本。
2. 选择目录或 ZIP，并填写形如 `1.0.0` 的版本号。目录需要 UTF‑8 的 `SKILL.md`，YAML 前置元数据包含 `name` 与 `description`。包内可放 `scripts/`、`references/` 等配套资源。ZIP 支持根目录或外层单目录。发布文件形如 `example-1.0.0.skill`，内容是 ZIP。
3. 下载预览草稿包，确认内容后提交 AI 审核。配置的审核服务会收到大小限制内的文本文件。报告展示纳入审核和省略的文件数量。
4. 审核报告生成后，由超级管理员确认发布。更换文件会生成新修订，旧修订不能再发布。已发布版本不可覆盖。通过版本历史切换默认版本即可回滚。

单包最多 16 MiB，最多 256 个条目，单文件展开最多 8 MiB，ZIP 总展开不超过 32 MiB。资源路径使用可跨平台解压的 ASCII 字符。目录上传的文件净体积上限为 16 MiB。

## 技能标签

网页上传、远程直传和本机上传均至少选择一个预设标签，可以多选。网页目录与 MCP 的 `search_skills` 可以按多个标签筛选，结果匹配所有选中的标签。已发布技能以技能为单位共用标签，发布新版本时采用该草稿的标签，回滚版本时保留目录标签。存量技能可以继续以空标签显示。

上传和搜索工具的描述会列出预设标签及其 ID。网页从 `/api/skills/catalog/tags` 读取同一目录。

## 远程 MCP

网页入口是 `https://skill.ranxin.cc/`，远程 MCP 地址是 `https://skill.ranxin.cc/mcp`，传输类型为 Streamable HTTP。在支持 OAuth 的客户端授权 `skill:read`，或使用 Control 签发、限定到该资源和权限的客户端 Key，通过 `X-API-Key` 发送。Control 从 MCP 中心的接入候选提供该地址。若环境覆盖了 `OAUTH_RESOURCES_JSON`，同步加入相同地址及所需 scope（`skill:read` 和 `skill:write`）。

远程 `search_skills` 搜索已发布版本，`load_skill` 返回正文、文件清单、SHA-256 和登录后可用的下载地址。需要在电脑上自动解包并复用缓存时，使用本机 stdio 入口。

- **上传**：管理员使用 `skill:write` 调用 `upload_skill`，只传 `filename`、`version` 和 `tags`。模型不要读取或编码包。工具返回短期 PUT 地址与请求头，由本机 HTTP 客户端直接发送预先打好的 `.skill` 文件。PUT 成功返回草稿 ID 和 SHA-256。
- **导出**：使用 `skill:read` 调用 `export_skill`，传入 `name` 和可选 `version`，再用返回的地址和请求头将包直接保存到本机，按返回的 SHA-256 校验。工具返回传输信息，文件字节走独立 HTTP 下载。
- 短期传输凭证只在相应 PUT 或 GET 路由使用。凭证不要写入日志、源码或文档。过期后可重新调用工具取得新凭证。

## 本机 stdio MCP

使用 Rust 1.92 编译可执行文件：

```powershell
cargo +1.92.0 build --locked --release --bin ranxin-skill-mcp
```

在三个客户端的本机 MCP 配置中使用同一可执行文件和相同的 `RANXIN_SKILL_URL`。以下是通用启动参数示例，配置文件格式按各客户端要求填写：

```json
{
  "command": "C:\\path\\to\\ranxin-skill-mcp.exe",
  "args": [],
  "env": { "RANXIN_SKILL_URL": "https://skill.ranxin.cc" }
}
```

接入前，用专用的 Control Viewer 账号登录。二进制从标准输入读取密码，缓存登录会话和已验证的包。Windows 默认目录为 `%LOCALAPPDATA%\.ranxin-skill`，其他系统为 `~/.ranxin-skill`。可用绝对路径 `RANXIN_SKILL_CACHE` 覆盖缓存位置。登录命令和各客户端需要使用同一个 URL 及缓存根目录：

```powershell
$env:RANXIN_SKILL_URL = 'https://skill.ranxin.cc'
Read-Host 'Control Viewer 密码' -MaskInput | .\target\release\ranxin-skill-mcp.exe login viewer用户名
```

在客户端明确要求「在 ranxin-skill 搜索某技能」或「从 ranxin-skill 加载某技能及版本」。`load_skill` 在线复核已发布版本及会话权限，首次加载会下载、校验并解包。MCP 返回正文、配套文件清单及本机路径。工具是否可自动触发由宿主客户端控制，脚本使用客户端的执行权限。

本机 stdio 可直接调用 `upload_skill(path, version, tags)` 和 `export_skill(name, version?, directory)`。上传路径和导出目录都使用绝对路径。上传通过进程环境变量 `RANXIN_SKILL_MCP_KEY` 使用绑定管理员且授权此资源 `skill:write` 的 Control 客户端 Key，导出使用前述 Viewer 登录会话。模型只传文件路径与元数据，由程序直接传输字节，导出校验摘要后保存且保留已有文件。

## 部署配置

- 在 Data 凭证集中源配置 `SKILL_DB_PASSWORD`；技能服务使用 `skill_app` 连到 `db_ranxin_skill` 的 `DATABASE_URL`。先通过 Data 的集中迁移准备库和权限。
- Control 与技能服务使用相同 `JWT_SECRET`，技能服务用 `CONTROL_URL=http://ranxin-control-server:80` 访问 Control。
- Control 的 `FILE_PROJECT_KEYS_JSON` 配置命名空间 `skill`，其值与技能服务的 `SKILL_FILE_TOKEN` 一致。文件服务凭证应独立、随机，且至少 32 字节。
- 技能服务使用 `SKILL_REVIEW_ENDPOINT`、`SKILL_REVIEW_MODEL`、`SKILL_REVIEW_API_KEY` 配置 HTTPS Chat Completions 审核服务。草稿上传可以先使用，发布需要审核成功。
- 用 Control 登记域名到 `skill-entry:80`。须核对 Host 和 Gateway 对该域名的请求体上限能覆盖 Entry 的 17 MiB 限制。
- 备份 Control 文件卷和两个业务库。DB 元数据与卷文件有关联，恢复时验证已发布包的 SHA-256。文件中心目前保留已登记对象，V1 无自动回收。

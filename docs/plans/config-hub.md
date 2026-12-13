# ConfigHub 配置管理器（v0.2）

> 状态：v0.2 已按重构规格落地；v0.1 的片段、组装、发布模型与数据已删除。
> 定位：`ranxin-tools` 内的工具页与后端模块，不新增子系统，不改变 Host → Gateway → Entry 路由边界。
> 规格来源：`config-hub-spec-v0.2.md`；本文件记录落地后的模型、契约与已知限制，冲突以代码为准。

## 1. 一句话目标

管理“一份真实配置文件”及其不可变版本，对外只暴露两种视图：完整文件，或文件内某个 JSON Pointer 字段。访问凭证可吊销、可轮换、可到期，且数据库不保存明文。

不再提供片段库、配置组装、变量替换、Clash 专用渲染或手工发布流程。

## 2. 用户场景

1. 粘贴或导入一份完整 YAML/JSON，保存后立即得到一个可订阅地址。
2. 只想分享某个字段（例如 `dns`），用 JSON Pointer 定位并选择是否包含字段名。
3. 删除了仍被 Output 引用的字段时，草稿保存成功但继续输出旧 active 版本，避免订阅端瞬间失效。
4. token 泄露时立即轮换或吊销；过期 token 自动失效。
5. 需要回看历史、比较两次修改、用旧内容重新生成新版本。

## 3. 概念模型

| 概念 | 说明 |
| --- | --- |
| Config | 一个具名配置文件，含 `extension` 与 head/active 两个版本指针。 |
| Revision | 每次保存生成的不可变版本，保存原文、是否有效、诊断与备注。 |
| head | 最近一次保存的版本，可能是无效草稿。 |
| active | 最近一次通过校验、当前对外输出的版本；无有效版本时为 `NULL`。 |
| Output | Config 的公开视图：`pointer = NULL` 为完整文件，否则为 JSON Pointer 局部字段。 |
| Token | Output 的访问凭证，32 字节 CSPRNG 的 base64url，支持吊销、轮换、到期。 |

状态：`head == active` 为已同步；`head != active` 为草稿未生效；`active IS NULL` 为尚未生效。

## 4. 数据模型

迁移：`infra/ranxin-data/migrations/tools/V__1.9.0__config_hub_v2.sql`，已注册到 `infra/ranxin-data/server/src/db.rs` 的 `BUSINESS_MIGRATIONS`；v0.1 迁移已删除。

脚本先按依赖顺序删除旧表 `cfg_token`、`cfg_snippet_version`、`cfg_snippet`、`cfg_profile_version`、`cfg_profile`，再以 `CREATE TABLE IF NOT EXISTS` 建立：

| 表 | 关键字段 |
| --- | --- |
| `cfg_config` | `id`、`name`、`extension`（yaml/yml/json）、`head_revision_id`、`active_revision_id`、时间戳；`(name, extension)` 唯一 |
| `cfg_config_revision` | `id`、`config_id`、`revision_no`、`content`、`is_valid`、`issues JSONB`、`note`、`created_at`；`(config_id, revision_no)` 唯一 |
| `cfg_output` | `id`、`config_id`、`name`、`pointer`（可空）、`include_key`、`enabled`、时间戳；`(config_id, name)` 唯一 |
| `cfg_output_token` | `id`、`output_id`、`token_hash BYTEA`（唯一）、`token_ciphertext BYTEA`、`label`、`expires_at`、`revoked_at`、`last_used_at`、`created_at` |

`head`/`active` 使用复合外键 `(id, *_revision_id) → cfg_config_revision(config_id, id)`，确保指针只能指向同一 Config 的版本；约束通过 `DO $$ ... pg_constraint ... $$` 创建，满足 DB-Admin 每次启动重放。版本保留最近 50 条，永不回收 head/active。

## 5. 保存与激活

- 保存事务：`SELECT ... FOR UPDATE` 锁定 Config → 校验 `expected_head_revision_id` → 插入 Revision → 更新 head → 无 Error 时提升 active → 修剪旧版本 → 提交。
- 语法有效且所有已启用 Output 均可提取时自动生效；否则保存草稿，公开地址继续输出旧 active。
- 并发保存头不匹配返回 409；正文超过 512 KiB 返回 413 且不落库。
- 恢复版本以旧内容插入新 Revision，并执行同一套校验，不能绕过校验强制发布。

校验编码：

| 编码 | 级别 | 含义 |
| --- | --- | --- |
| `CFG_SYNTAX_INVALID` | 错误 | YAML/JSON 语法错误，带行列位置 |
| `CFG_YAML_UNSUPPORTED_STRUCTURE` | 错误 | 非字符串键、重复键、`<<` 合并键、YAML 标签、超深结构；仅当局部输出依赖该结构时阻断生效 |
| `CFG_POINTER_INVALID` | 错误 | Pointer 非 `/` 开头、非法 `~` 转义、非法数组下标 |
| `CFG_PATH_NOT_FOUND` | 错误 | Pointer 指向的字段不存在 |
| `CFG_INCLUDE_KEY_INVALID` | 错误 | `include_key` 用于数组元素或根节点 |
| `CFG_SERIALIZE_FAILED` | 错误 | 局部字段无法按来源格式序列化 |

只有完整文件输出时，YAML 结构限制会降级为警告，原文仍然可输出。

## 6. API 契约

管理端挂载于 `/api/cfg`，由 `auth-policy.toml` 的 `secured_paths = ["/api/cfg/"]` 保护；公开端挂载于 `/cfg`，仅 token 鉴权。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET/POST | `/api/cfg/configs` | 列表/创建（可带初始内容） |
| GET/PATCH/DELETE | `/api/cfg/configs/{id}` | 详情/改名/删除 |
| PUT | `/api/cfg/configs/{id}/content` | 保存 Revision |
| POST | `/api/cfg/configs/{id}/validate` | 仅校验并返回结构树 |
| GET/POST | `/api/cfg/configs/{id}/revisions` | 版本列表 |
| GET | `/api/cfg/configs/{id}/revisions/{rid}` | 版本内容与诊断 |
| GET | `/api/cfg/configs/{id}/diff?from=&to=` | 两版本差异 |
| POST | `/api/cfg/configs/{id}/restore` | 恢复并重校验 |
| GET/POST | `/api/cfg/configs/{id}/outputs` | Output 列表/创建 |
| PATCH/DELETE | `/api/cfg/outputs/{id}` | 修改/删除 |
| POST | `/api/cfg/outputs/{id}/preview` | 预览最终输出 |
| GET/POST | `/api/cfg/outputs/{id}/tokens` | Token 列表/新增 |
| POST | `/api/cfg/tokens/{id}/rotate`、`/revoke` | 轮换/吊销 |
| GET | `/api/cfg/formats` | 后缀能力 |
| GET | `/cfg/{token}.{extension}` | 公开输出 |

## 7. 输出语义

- `pointer = NULL`：直接返回 active Revision 原文，不重新序列化，保留注释、缩进与字段顺序。
- `pointer = /a/b`：解析 active 原文 → RFC 6901 定位 → 按来源格式序列化；`include_key = true` 时输出 `{ "a": value }`。
- 后缀必须与 Config `extension` 完全一致；`yaml` 与 `yml` 不互通。
- 局部字段不存在、include_key 非法、序列化失败时，保存阶段返回诊断并阻止该版本生效；公开阶段按 404 处理，不泄露内部细节。
- 响应头：`Content-Type: application/yaml` 或 `application/json`、`Content-Disposition: inline`、`X-Content-Type-Options: nosniff`、`Cache-Control: private, no-cache, must-revalidate`；`ETag` 为最终字节 SHA-256，支持 304。
- Token 无效、撤销、过期、Output 停用、Config 删除、无 active 版本统一 404。

## 8. Token 安全

- 明文：32 字节 CSPRNG → base64url（无 padding，43 字符）。
- 查找：数据库存 `SHA-256(明文)` 唯一索引。
- 取回：AES-256-GCM 密文（`nonce || ciphertext`）保存，管理端按需解密复制链接；前端默认遮罩。
- 密钥：`SHA-256("ranxin-cfg-token-v2:" + JWT_SECRET)`；不新增独立环境变量。`JWT_SECRET` 为空时使用开发派生值并告警。
- 轮换吊销旧 Token 并签发新 Token；吊销立即生效；`last_used_at` 每 Token 至多每 5 分钟更新一次。
- 公开地址前缀由 `CFG_BASE_URL` 控制，默认 `https://tools.ranxin.cc`。

## 9. 前端

工具页 `config-hub` 保持原注册项，重写为：

- 登录门禁：沿用统一 JWT，可退出。
- 左侧配置列表、搜索与新建（支持导入 `.yaml/.yml/.json`）。
- 右侧三栏：CodeMirror 编辑器（YAML/JSON 高亮）、诊断、结构树、Output/Token、历史。
- 结构树点击生成 Pointer；可基于选中字段创建 Output。
- 草稿未生效、head/active 版本号与诊断状态可见。
- Output 支持预览、启停、编辑、删除；Token 支持显示/遮罩、复制 URL、新增、轮换、吊销。
- 历史支持查看、选择两版本对比、恢复；破坏性确认使用页面内确认条，不使用 `window.confirm`。

## 10. 设计取舍

1. **完整源文件为唯一事实来源**：不再把配置拆成片段再组装，避免多处维护同一语义。
2. **保存即校验、有效自动激活**：去掉独立发布动作；无效草稿保留但绝不替换 active。
3. **Output 不存内容副本**：始终从 active 计算，避免副本与配置漂移。
4. **后端生成结构树**：前端不新增 `js-yaml` 依赖，Pointer 转义与格式差异由后端统一处理。
5. **AES-GCM 可还原 Token**：v0.1 的确定性派生无法在轮换后继续展示旧链接；v0.2 允许管理端按需解密并复制。
6. **首期不做审计与任意文本截取**：避免在无正式审计契约时跨服务写库；也不引入正则/行范围这类脆弱选择器。

## 11. 验收与验证

- `cargo check` 通过；`cargo test config_hub` 覆盖 Pointer 转义、include_key、YAML 结构限制、Token 加解密与哈希、diff、保存校验分支。
- `npm run build` 与 `npx vue-tsc --noEmit` 通过。
- 迁移已注册且重放安全；部署后确认旧 5 表不存在、新 4 表存在。
- 部署验证：`/api/health` 200、`/api/cfg/configs` 401、无效 `/cfg/*.yaml` 404、Web 200。
- 有效 Token 端到端需登录管理端创建后验证；部署阶段无法匿名构造。

## 12. 已知限制

- 审计写入暂缓；关键操作仅保留应用日志。
- YAML 别名由 `serde_yaml` 展开；`<<` 合并键与非字符串键会阻断结构化提取，但完整输出仍可用。
- 结构深度上限 64 层、节点上限 20000，超出按不支持结构处理。
- 公开 Token 链接等同凭证；泄露后需轮换。Project Entry 的 `/cfg/` 日志已脱敏，上游 Host/Gateway 默认日志仍可能记录完整 URI。
- 不支持行范围/正则截取、跨格式转换、模板渲染、多 Config 引用或按设备差异化输出。

# ConfigHub 配置管理器

> 状态：v1.0 已落地 MVP（片段库、配置组装、渲染/校验/发布、规则集与配置的 token 公开输出、Clash 模板导入）。
> 定位：`ranxin-tools` 内的一个工具页与后端模块，不新增独立子系统、不改变 Host → Gateway → Entry 路由边界。
> 原始需求：用户上传的 `config-hub-spec.md`；本文件是收录后的可执行版本，冲突以本文件的“设计取舍”与现行代码为准。

## 1. 一句话目标

把可复用的配置片段、由片段组装出的完整配置、以及可被客户端订阅的稳定输出地址集中管理，尽量减少同一语义在多个地方重复维护。

首个适配格式为 Clash，但数据结构与格式实现分层，后续可扩展 WireGuard、Surge 等。

## 2. 用户场景

1. 维护一份 `dns` 片段，所有配置复用同一份 DNS 设置。
2. 维护若干“AI 服务 / 流媒体 / 国内直连”规则集，按需插入不同配置，避免重复维护规则。
3. 配置组装顺序固定为：header → dns → proxy-groups → rule-providers → rules。
4. 发布后得到稳定的公开地址，客户端直接订阅；地址使用不可猜测 token，不使用可被伪造的 `?id=` 参数。
5. 修改前可预览渲染、校验，发布前保留版本，异常时可回滚并重新发布。
6. 从现有 Clash 模板导入，自动提取 dns、proxy-groups、rules，并建议拆分规则集。

## 3. 概念模型

| 概念 | 说明 |
| --- | --- |
| Snippet 片段 | 按 `kind` 分类的可复用配置块：`ruleset`、`dns`、`groups`、`raw`。名称唯一，供配置引用。 |
| Profile 配置 | 由片段引用 + 规则顺序 + 变量组成的组装定义，`layout` 为 JSON。 |
| SnippetVersion | 每次片段内容保存生成的历史版本。 |
| ProfileVersion | 每次配置保存生成的历史版本，保存渲染快照；发布版本额外标记 `published`。 |
| Token | 绑定 profile 或 snippet 的访问凭证；只存 SHA-256 哈希，明文由服务端密钥确定性派生。 |
| Provider | 渲染时由 `ruleset` 片段自动生成的 `rule-providers` 条目，指向 `/cfg/r/{token}.yaml`。 |
| Placeholder | 客户端模板占位符（双花括号形式），校验时遮罩，渲染时原样保留。 |

## 4. 数据模型

迁移：`ranxin-data/migrations/tools/V__1.8.0__add_config_hub.sql`，已注册到 `ranxin-data/server/src/db.rs` 的 `BUSINESS_MIGRATIONS`。

| 表 | 关键字段 |
| --- | --- |
| `cfg_snippet` | `id`、`kind`、`name`（唯一）、`description`、`content`、`tags TEXT[]`、`created_at`、`updated_at` |
| `cfg_snippet_version` | `id`、`snippet_id`、`content`、`note`、`created_at` |
| `cfg_profile` | `id`、`name`（唯一）、`format`、`layout JSONB`、`variables JSONB`、时间戳 |
| `cfg_profile_version` | `id`、`profile_id`、`layout JSONB`、`rendered`、`note`、`published`、`created_at` |
| `cfg_token` | `id`、`token_hash BYTEA`（唯一）、`scope_type`、`scope_id`、`nonce`、`label`、`expires_at`、`revoked`、`last_used_at`、`created_at` |

版本保留 50 条，已发布版本不参与回收。所有语句幂等，业务服务不执行 DDL。

## 5. 能力范围

### 已实现（Phase 1）

- 片段 CRUD、按 kind 过滤、版本列表与回滚、被引用时拒绝删除。
- 配置 CRUD、变量、渲染预览、校验、发布、版本列表、差异、回滚并发布。
- token 列表、创建、吊销、轮换；规则集 token 在渲染时自动确保存在。
- 公开输出：`GET /cfg/p/{token}.yaml`、`GET /cfg/r/{token}.yaml`。
- Clash 渲染、校验（E001–E006、W001–W004、I001）与模板导入建议。
- 前端 ConfigHub 工具页：片段库、配置组装、规则表格、令牌管理、导入。

### 后续（Phase 2 / 3）

- 预设片段库（Claude / OpenAI / Netflix / GitHub 等）、多格式适配。
- 审计写入 `ranxin-control`（当前 MVP 未接入，关键操作仅保留应用日志）。
- 发布事件（MQ）、离线导入导出、双人复核、旧 URL 兼容期。
- token 使用统计与异常告警。

## 6. API 契约

管理端挂载于 `/api/cfg`，受 `auth-policy.toml` 的 `secured_paths = ["/api/cfg/"]` 保护；公开端挂载于 `/cfg`，仅 token 鉴权。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET/POST | `/api/cfg/snippets` | 列表（`?kind=`）/新建 |
| GET/PUT/DELETE | `/api/cfg/snippets/{id}` | 详情/更新/删除 |
| GET | `/api/cfg/snippets/{id}/versions` | 片段版本 |
| POST | `/api/cfg/snippets/{id}/rollback` | 回滚片段 |
| GET/POST | `/api/cfg/profiles` | 配置列表/新建 |
| GET/PUT/DELETE | `/api/cfg/profiles/{id}` | 详情/更新/删除 |
| POST | `/api/cfg/profiles/{id}/render` | 渲染（可传草稿 layout/variables） |
| POST | `/api/cfg/profiles/{id}/validate` | 渲染并校验 |
| POST | `/api/cfg/profiles/{id}/publish` | 发布 |
| GET | `/api/cfg/profiles/{id}/versions` | 配置版本 |
| GET | `/api/cfg/profiles/{id}/versions/{vid}/diff` | 版本差异，可传 `?base=` |
| POST | `/api/cfg/profiles/{id}/rollback` | 回滚并发布 |
| POST | `/api/cfg/validate` | 校验任意文本 |
| POST | `/api/cfg/import` | 解析 Clash 模板，返回建议 |
| GET/POST | `/api/cfg/tokens` | 令牌列表/创建 |
| POST | `/api/cfg/tokens/{id}/revoke`、`/rotate` | 吊销/轮换 |
| GET | `/api/cfg/formats` | 格式能力 |
| GET | `/cfg/p/{token}.yaml` | 公开配置输出（最新已发布版本） |
| GET | `/cfg/r/{token}.yaml` | 公开规则集输出 |

公开输出返回 `text/yaml; charset=utf-8`、`ETag` 与 `Cache-Control: private, max-age=60`；支持 `If-None-Match` 304。token 无效、吊销或过期一律 404。

## 7. 渲染规范

`layout` 结构：

```json
{
  "header": { "snippet": "header" },
  "dns": { "snippet": "dns" },
  "groups": [{ "snippet": "基础策略组" }],
  "providers": ["claude"],
  "rules": [
    { "ruleset": "claude", "policy": "🚀 节点选择" },
    { "line": "MATCH,DIRECT" }
  ]
}
```

输出顺序固定：header → dns → `proxy-groups:` → `rule-providers:` → `rules:`。`ruleset` 规则项渲染为 `RULE-SET,<name>,<policy>`。

- `providers` 由前端根据规则项自动同步，后端按名称查找片段并确保 token。
- 片段内容与直接规则支持 `${var}` 替换；变量缺失即渲染失败。
- 客户端占位符（双花括号）在校验时替换为 `__PH_n__` 安全记号，渲染时原样输出。
- `ruleset` 片段内容使用 Clash 规则集格式（`payload:` 下每行一条不含策略的规则）。

## 8. 校验规则

| 编码 | 级别 | 含义 |
| --- | --- | --- |
| CLASH_E001 | 错误 | YAML 语法错误 / 根节点非映射 / 占位符未闭合 |
| CLASH_E002 | 错误 | 规则引用不存在的策略组 |
| CLASH_E003 | 错误 | `RULE-SET` 引用未登记的 provider |
| CLASH_E004 | 错误 | 策略组引用不存在或循环引用 |
| CLASH_E005 | 错误 | 未知规则类型或参数个数不对 |
| CLASH_E006 | 错误 | 缺少 `MATCH` 或 `MATCH` 不在最后 |
| CLASH_W001 | 警告 | 重复规则 |
| CLASH_W002 | 警告 | `GEOIP,CN` 之后的 `PROCESS-NAME` |
| CLASH_W003 | 警告 | 策略组缺少 emoji 前缀 |
| CLASH_W004 | 警告 | 规则集为空 |
| CLASH_I001 | 信息 | 规则条数统计 |

发布要求没有 Error；Warning 不阻断发布。

## 9. 导入规则

- 按顶层键切分 YAML，保留注释与原始缩进。
- `dns:` 整段成为 `imported-dns` 建议；`proxy-groups:` 去掉首行后成为 `imported-groups`；`rules:` 按“连续、同一策略、同一规则类型、恰好三段”拆分规则集建议。
- 其余规则保留为直接规则行；`MATCH`、`RULE-SET`、逻辑规则不拆分。
- 检测订阅链接、`password`、`uuid` 等敏感字段并在导入建议中提示。
- 导入不直接落库；前端确认后才创建片段与配置。

## 10. token 与公开输出

- token 明文 = `HMAC-SHA256(secret, "scope:type:id:nonce")` 的十六进制。
- 数据库只存 `SHA-256(token)`；渲染规则集地址时用相同参数重算，无需明文落库。
- `secret` 优先来自 `CFG_TOKEN_SECRET`；缺失时从 `JWT_SECRET` 派生；两者为空时使用开发派生值并告警。
- 轮换通过更换 `nonce` 生成新 token 并吊销旧记录。
- Entry 层 `/cfg/` 使用独立限流与安全日志格式，访问日志不记录 token。
- 公开地址前缀由 `CFG_BASE_URL` 控制，默认 `https://tools.ranxin.cc`。

## 11. 设计取舍

1. **确定性 token 而非 AES 可还原 token**：复用现有 HMAC/SHA-256 能力，避免新增加密依赖，同时保持“库中无明文 token”。
2. **layout 使用 JSON 而非 YAML 序列化**：前端直接操作结构化数据，避免 YAML 序列化改写注释。
3. **规则表格 + CodeMirror**：规则顺序用表格，片段源码用 CodeMirror 6（YAML 高亮），均为用户已批准的依赖。
4. **敏感检测默认拒绝**：片段保存时检测订阅链接/密码/uuid，需显式勾选忽略；导入阶段只提示。
5. **审计延后**：MVP 未写入 control 审计表，避免跨服务写接口尚未形成正式契约；发布等关键操作保留应用日志。
6. **版本差异为前缀/后缀定位**：配置规模有限，先提供可读的统一 diff，不引入额外 diff 依赖。

## 12. 验收与验证

- `cargo check` 通过（`ranxin-tools/server`）。
- `npm run build` 通过（`ranxin-tools/web`）。
- `cargo test config_hub` 通过：9 项覆盖占位符遮罩、token 确定性派生、渲染顺序、校验错误、导入拆分、版本差异。
- 迁移已注册且幂等；发布、回滚、公开输出路径均有明确的错误分支。
- 未验证项：真实 PostgreSQL 迁移与容器部署未在本机执行，需在部署环境启动 `ranxin-data` 触发表创建。

## 13. 已知限制

- 公开输出不区分多个设备的配置变体；如需按设备差异化，后续在 token 维度增加渲染参数。
- 规则集 token 在渲染预览时可能被自动创建；这是“渲染即可订阅”的取舍。
- 配置布局的语义正确性依赖策略组名称与片段内容，校验只能覆盖结构性问题。
- Project Entry 已用安全日志格式不记录 `/cfg/` 请求 URI；上游 Gateway / Host 的默认访问日志仍会记录完整 URI，若需严格脱敏应在其日志层单独配置，或定期轮换 token。

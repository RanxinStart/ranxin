# HTTP Agent：业务用 REST，能力用 RPC

Agent 调用与人类/前端调用是两种不同的消费方式。前者需要一份机器可读的接口描述、一个稳定的调用入口和统一的鉴权；后者需要资源语义、缓存和分页。把两者混在同一条路径上，会导致「为了 agent 把 REST 接口改成 RPC」或「为了前端把能力接口掰成资源」。本规范把两者分开，各自只做自己擅长的事。

## 两类接口

| 类型 | 前缀 | 风格 | 消费方 | 描述 |
| --- | --- | --- | --- | --- |
| 业务 API | 按领域定 | RESTful，资源 + 方法语义 | 前端、其它服务 | OpenAPI 可选 |
| Agent 能力 | `/api/agent` | HTTP RPC，一能力一路径 | Agent、脚本 | 必须提供 OpenAPI |

业务 API 的常见形态：

```
GET    /api/documents
GET    /api/documents/{id}
POST   /api/documents
PATCH  /api/documents/{id}
DELETE /api/documents/{id}
```

`documents` 是资源名示例。资源名按领域确定，已有子系统沿用既有名称（blog 使用 `/api/docs`），不为对齐本规范改名；新增模块按资源语义命名。

Agent 能力全部挂在 `/api/agent` 下，**方法与路径都表达动作，不用 HTTP 方法区分语义**：读和写都是 `POST`，因为 agent 侧的价值在于「一次调用完成一件事」，而不是资源状态转移。

## 能力发现

```
GET /api/agent/openapi.json
```

返回 OpenAPI 3.1 文档，由 utoipa 从代码生成，不手写、不单独维护副本。这是能力的唯一事实源，SKILL.md 只写「怎么装、怎么签、去哪发现」，能力清单不在技能正文里重复一份。

公开可读，不需要签名。响应带 `Cache-Control: no-store`。

必须包含：

- 每个能力实际的 `requestBody` 类型与媒体类型：JSON 参数由 serde 类型派生；二进制能力按真实字节流说明
- 每个能力的响应说明与错误码
- `securitySchemes`：三个签名头，见下节
- `info.title` 与服务标识，`servers` 至少给出当前部署地址

## 能力执行

```
POST /api/agent/<能力名>
Content-Type: application/json
```

通常以 JSON 参数对象请求并返回 JSON；以该操作的 OpenAPI 为准。skill 的 `check_skill`、`upload_skill`、`import_folder_bundle` 接收二进制请求体；`export_folder_bundle` 成功时返回 ZIP。能力路径末段与 OpenAPI 中的 `operationId` 一致。

**一个能力一条路径。** OpenAPI 允许同一路径描述不同 HTTP 方法，但同一路径的 `POST` 只有一个 Operation。此处所有能力都用 POST；分别注册路径才能直接给每个能力独立的参数、权限说明与 `operationId`。详见 [OpenAPI 3.1.1 Path Item](https://spec.openapis.org/oas/v3.1.1.html#path-item-object)。

## 认证：SSH 请求签名

签名方式仍是 SSH 请求签名，与 `ranxin-skill` 的能力接口保持一致，只在路径段上随前缀变化。

签名串固定六段，`|` 分隔：

```
v1|POST|<该入口核对的请求目标>|<原始请求体的 SHA-256>|<Unix 秒>|<nonce>
```

请求目标随入口实现而异：skill 核对原始路径及查询串（例如上传参数）；view 当前处理器按匹配的路由路径验签；memory 签路径，拒绝带查询串的请求，参数放 JSON。按目标入口核对实际发送的字节，不能先解析再重编码正文。

三个请求头：

| 头 | 内容 |
| --- | --- |
| `x-rx-principal` | 登记过的签名者名称 |
| `x-rx-canon` | 签名串的 base64 |
| `x-rx-sig` | `ssh-keygen -Y sign -n <namespace>` 输出的 base64 |

服务端校验顺序：principal 存在 → 签名串可解析 → 方法与请求目标一致 → 时间窗 ±60 秒 → 正文哈希一致 → nonce 格式（32 位小写十六进制，128 bit）→ `ssh-keygen -Y verify` 通过 → nonce 未使用并登记 → 命中能力清单 → 按操作检查权限。写能力要求 `can_write`；skill 的发布、批量发布等超管能力还要求 `can_publish`，单有 `can_write` 不够。

nonce 由客户端每次随机生成，只在签名验证成功后登记，保留 180 秒。同一签名者的 nonce 在同一验签进程内重复使用时返回 401。当前验签的 nonce 缓存是进程内 `HashMap`：view、skill 在本服务校验，memory 由 Control 签名授权进程校验。它不是多实例共享的重放保护。

**namespace 按服务区分**，用于阻断跨服务重放：`ranxin-skill`、`ranxin-view` 与 `ranxin-agent-memory` 分开签；使用目标验签器配置的 namespace，不能跨服务复用签名。

在 OpenAPI 中，这套机制表达为三个 `apiKey` 型 `securityScheme` 的 AND 组合；canonical string 规则写在 `x-rx-sig` 的 `description` 里。OpenAPI 没有「本地私钥逐请求签名」这个类型，`apiKey` 是语义上最接近的映射，不追求完全等价。

## 密钥登记与认领

客户端首次调用前在本机生成 ed25519 密钥，只上传公钥，私钥不出机器：

1. `POST /api/signers/register`（公开，按 IP 限制 10 次/分钟）：请求体为 `public_key` 与可选的 `device`（hostname、os 等）。返回 `keyid`、`principal` 和 `claim_url`，5 分钟内有效。
2. `principal` 由 Control 生成，格式 `signer-<uuid>@signers.ranxin.cc`。一个公钥一个 principal，生成后不修改；换密钥就是新 principal。
3. 用户打开 `claim_url`（`/signers/claim?name=<keyid>`）：登录后页面自动把 keyid 绑定到当前用户，这是第一步；点「确认启用」把签名者置为启用，这是第二步。第一步完成后即使链接过期，绑定关系仍保留。
4. 5 分钟内未认领：清空公钥，保留 IP、User-Agent、设备信息和时间用于审计，不保留可用的认证材料。
5. 任何启用用户都可以认领，`can_write` 仍按账号角色计算；一个账号可以认领多台设备/多个 Agent 的密钥。设备显示名称（`display_name`）可改，`principal` 不可改。

认领相关接口都需要登录：

| 能力 | 说明 |
| --- | --- |
| `GET /api/signers/claims/{keyid}` | 认领页读取 principal、公钥摘要、来源 IP/UA、状态 |
| `POST /api/signers/claims/{keyid}/claim` | 绑定当前用户，幂等；已被他人认领返回 409，过期返回 410 |
| `POST /api/signers/{id}/activate` | 本人或超管确认启用 |

`principal` 回答「谁在签名」，`namespace` 回答「这个签名能用于哪个服务」；同一个签名者可以访问多个服务，各服务用不同 namespace 隔离。

## 错误码

| 状态 | 含义 |
| --- | --- |
| 400 | 参数缺失、类型错误、JSON 无法解析 |
| 401 | 缺签名头、principal 未登记、签名无效或过期、路径与签名不符、nonce 重复使用 |
| 403 | 签名者没有该能力的写权限 |
| 404 | 能力名不存在 |
| 409 | 认领冲突：密钥已被其他用户认领 |
| 410 | 认领链接已过期 |
| 422 | 下游拒绝该操作（实体不允许的状态转换等） |
| 502 | 下游服务不可达或返回异常 |
| 429 | 临时注册超过每 IP 每分钟 10 次 |
| 503 | 服务端未配置签名者目录 |

错误体统一为 `{"error": "<可直接展示给调用方的中文说明>"}`，不返回堆栈、不返回内部路径。

## 与 MCP 的关系

自 2026-12-18 起，Ranxin 新增 Agent 能力统一使用 HTTP API；不要求同时新增 MCP 工具或更新旧 MCP 说明。view、memory、skill 的现行 Entry 拒绝远程 /mcp 和相关 OAuth 元数据；这是仓内配置事实，不是对线上运行状态的宣告。

已有本机 stdio MCP 或用户明确授权恢复的旧链路，才从根任务入口单独进入 MCP 维护规范。若确有两套已启用入口共享同一能力，其业务实现仍复用同一个 service 层；不得因此擅自恢复或新增 MCP。HTTP Agent 认证继续走 SSH 请求签名。

## 实现要求

- 在 Axum 实现中用 `utoipa` 与 `utoipa-axum`；Actix 或其他实现沿用其集成方式，不套用 Axum 语法。OpenAPI 与 `operationId` 仍由实际的参数类型与运行时能力给出。
- JSON 能力的参数使用 serde struct，必填与类型校验交给反序列化；二进制能力按实际媒体类型和字节边界验证，不能强制改为 JSON
- 能力路由与业务路由分别构建再合并，Agent 路由不经过 OAuth/会话中间件
- 操作在授权通过后执行；写能力先核验 `can_write`，超管发布类额外核验 `can_publish`
- 能力注册与 OpenAPI 从同一处路由／处理器定义派生，避免维护第二份手写清单；不要求实现成独立的常量表
- `/api/agent` 业务路径只由 Project Entry 转发，Host/Gateway 不增加路径。与 `/api/` 同一上游且行为一致时可复用现有路由；目标不同或存在抢占时才加更具体的规则，验实际处理器。

## 检查清单

新增一个能力时确认：

1. 有 struct 参数定义，`#[schema(example = ...)]` 说明非直观字段
2. 有 `#[utoipa::path]`，`operationId` 与运行时分发的名字一致
3. 写能力需 `can_write`，超管发布类另需 `can_publish`；验证权限不足返回 403 且没有写入。
4. `GET /api/agent/openapi.json` 能看到它
5. 无签名 401、错 namespace 401、改正文 401、未登记 principal 401
6. 代理层转发到正确服务

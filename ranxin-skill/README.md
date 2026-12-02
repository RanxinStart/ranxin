# Ranxin 技能库

`ranxin-skill` 管理技能草稿、版本与发布。Control 管理账号和文件资产，Ranxin Data 管理两个子系统各自的 Schema。

## 上传前确认适用范围

| 技能类型 | 存放位置 | 怎么记录 |
| --- | --- | --- |
| 通用技能 | Ranxin 技能库 | 使用通用名称，在 `description` 写清用途和触发场景，上传时选用途标签。 |
| 项目专属、可共享 | Ranxin 技能库 | 技能名加项目标识前缀，例如 `ranxin-skill-release-check`。`description` 首句注明「仅适用于 ranxin-skill」，正文记录适用仓库或子目录、运行位置、前置条件与副作用。 |
| 项目专属、访问受限 | 项目自身的受限仓库 | 将 `SKILL.md` 和资源随项目版本维护。若客户端支持项目级技能发现，可用 `.agents/skills/<技能名>/`，具体加载位置按客户端配置。 |

当前共享库的已发布目录对具备读取权限的用户可见。项目名前缀、正文和用途标签只描述适用范围。需要限制给项目成员时，将包保留在受限仓库；可另行提炼一份移除内部信息的共享版本。上传前由上传者自行检查内容是否适合共享。

项目专属且允许共享的 `SKILL.md` 示例：

```markdown
---
name: ranxin-skill-release-check
description: 仅适用于 ranxin-skill。检查技能库发布前的构建和迁移准备情况。
---

## 适用范围

- 仓库：ranxin
- 子目录：ranxin-skill/
- 运行位置：仓库根目录
- 前置条件：使用项目锁定的工具链
- 副作用：生成本地构建产物
```

上传这个示例时，选择 `operations`（运维与部署）和 `testing`（测试与质量）。项目归属写在名称和正文里。

## 共享和项目文件夹

已有技能迁移到「共享」。网页从文件夹视图浏览和筛选，上传表单要求明确选择已有文件夹或填写新项目名。项目文件夹用于组织技能，已发布技能继续遵循统一的读取权限。技能名称在库内唯一，已归属的技能上传新版本时使用同一文件夹。

HTTP 上传前调用 `list_folders`。先根据当前仓库和已知的技能适用范围判断归属，有疑问请用户确认。已有文件夹传 `folder_id`（通用技能传共享 ID）；已确认的项目没有文件夹时传 `create_folder` 和必填的 `folder_description`，上传成功时创建。搜索可传 `folder_id`。

网页的「导出当前文件夹」打包各技能的默认已发布版本和标签为 ZIP。选择文件夹并「导入文件夹」可一次提交 ZIP，保留版本和标签，逐项显示冲突或失败。旧技能没有标签时可选择补用标签。已有发布版本保留；导入默认生成草稿。开启自动发布后，符合条件的新草稿会自动发布。单个 ZIP 最多 99 个技能、16 MiB。

## 发布技能

1. 用 Control 账号登录技能库。管理员可以提交草稿，超级管理员可以发布和切换默认版本，Viewer 可以搜索和下载已发布的版本。
2. 选择目录或 ZIP，并填写形如 `1.0.0` 的版本号。目录需要 UTF‑8 的 `SKILL.md`，YAML 前置元数据包含 `name` 与 `description`。包内可放 `scripts/`、`references/` 等配套资源。ZIP 支持根目录或外层单目录。发布文件形如 `example-1.0.0.skill`，内容是 ZIP。
3. 上传前由上传者自行检查 SKILL.md、脚本与资源，核对适用范围、敏感信息及副作用。草稿提交成功后，超级管理员可下载预览并确认发布。更换文件会生成新修订，旧修订不能再发布。已发布版本不可覆盖。通过版本历史切换默认版本即可回滚。

单包最多 16 MiB，最多 256 个条目，单文件展开最多 8 MiB，ZIP 总展开不超过 32 MiB。资源路径使用可跨平台解压的 ASCII 字符。目录上传的文件净体积上限为 16 MiB。

## 自动发布

「草稿」页的全局自动发布开关默认关闭，仅超级管理员可修改。开启后，网页、HTTP API 和文件夹导入产生的新草稿通过校验即发布为默认版本。开关只影响新草稿，已有草稿可手动发布。设置变更和自动发布都会写入审计。

## 技能标签

网页上传、远程直传和本机上传均至少选择一个预设标签，可以多选。网页目录与 HTTP API 的 `search_skills` 可以按多个标签筛选，结果匹配所有选中的标签。已发布技能以技能为单位共用标签，发布新版本时采用该草稿的标签，回滚版本时保留目录标签。存量技能可以继续以空标签显示。

上传和搜索工具的描述会列出预设标签及其 ID。网页从 `/api/skills/catalog/tags` 读取同一目录。

## 签名 HTTP 能力接口

技能能力通过 `/api/agent/{name}` 提供，一个能力一条路径。调用方用本机 SSH 密钥对请求签名，私钥不出网。能力描述公开可读：`GET /api/agent/openapi.json`，OpenAPI 3.1，由 utoipa 从 handler 与 serde 类型生成。

### 安装 ranxin-skill

安装和更新使用同一个接口：

```bash
curl -sS https://skill.ranxin.cc/skill/install
```

返回 `skill.install` 安装描述（`application/json`），`files` 里提供 `SKILL.md` 和运行脚本的完整文本、SHA-256 及执行权限标记。`files[].path` 相对于技能根目录 `<客户端 skills 目录>/<name>/`，例如 WorkBuddy 用户级为 `~/.workbuddy/skills/ranxin-skill/`，按相对路径写入清单中的文件，并按 `executable` 设置执行权限。已安装时覆盖同路径文件，不删除本地额外文件。单 Skill 项目不需要 `name` 参数。

安装描述由 `scripts/build-http-skill.py` 生成到 `web/public/skill/install`，版本号在脚本的 `SKILL_VERSION`。源文件在 `skills/ranxin-skill/SKILL.md`，调用和缓存脚本复用 `scripts/agent-call.sh` 与 `scripts/prepare-skill.py`；构建时会自动注入 `metadata.version`、`metadata.install-url` 和维护指令，原始 Skill 不需要手写这些内容。改完源文件后重新生成，产物随源码一起提交：

```bash
python scripts/build-http-skill.py
python scripts/build-http-skill.py --check
```

能力清单直接读取服务端生成的 OpenAPI。修改默认域名或签名 namespace 时，要同步更新本机调用脚本并重新生成安装描述。`server/src/package.rs` 的测试会校验安装描述与 Skill 内容一致。

签名串固定为六段，以 `|` 分隔：

```
v1|POST|<路径与查询串>|<请求体的 SHA-256>|<Unix 秒>|<nonce>
```

三个请求头：`X-RX-Principal` 声明签名者，`X-RX-Canon` 是签名串的 base64，`X-RX-Sig` 是 `ssh-keygen -Y sign -n <namespace>` 输出的 base64。服务端按 principal 查公钥，依次校验版本、方法、路径、正文哈希和 ±60 秒时间窗；`ssh-keygen -Y verify` 通过后再检查 nonce 是否用过，未用过才登记并执行业务。nonce 是每次随机生成的 128 bit（32 位小写十六进制），保留 180 秒，重复提交同一签名返回 401。签名串由客户端提供再逐项比对，服务端不复刻 JSON 规范化规则。

签名者目录由 Control 提供：`GET /api/signers/allowed` 返回启用且未过期的 principal、公钥、映射用户与写权限标记。ranxin-skill 通过 `SIGNERS_URL` 指向该地址，启动时拉取一次并每 60 秒刷新；更新成功时整体替换目录。旧快照自拉取起最多有效 120 秒，超时后能力调用返回 503。每次调用单独检查签名者到期时间，停用账号在下次目录更新后失去访问权限。未配置 `SIGNERS_URL` 的离线环境可用 `SIGNER` 配置单个静态签名者（`principal ssh-ed25519 <公钥>`），静态签名者默认具备上传权限。两者都没有时能力调用返回 503，清单仍可读。

`SIGNER_NAMESPACE` 默认 `ranxin-skill`，客户端签名时必须一致。验签通过后，映射的 `user_id` 作为上传等写操作的操作者，每次调用写入 tracing 日志。

签名者在 Control 的 `/api/signers` 管理，仅超级管理员可写：支持启用/停用、设置到期时间和删除。另有一条面向客户端的自注册链路：`POST /api/signers/register`（公开、按 IP 限速）→ `GET /api/signers/claims/{keyid}`（登录）→ `POST /api/signers/claims/{keyid}/claim`（自动绑定）→ `POST /api/signers/{id}/activate`（确认启用）。停用或到期后，ranxin-skill 最迟 60 秒内拒绝该 principal。

密钥由客户端在本机生成，私钥不出机器：

1. 首次运行脚本时，如果 `~/.ranxin/identity` 不存在，脚本自动执行 `ssh-keygen -t ed25519`；如果私钥已存在但缺少 `principal`（自己生成的密钥、或从未登记），也会先走登记。脚本只把公钥 `POST` 到 Control 的 `/api/signers/register`，登记地址由 `RANXIN_CONTROL_URL` 决定（默认 `https://control.ranxin.cc`），不要发到技能库域名。
2. Control 返回 `keyid`、`principal`（形如 `signer-<uuid>@signers.ranxin.cc`）和一条 5 分钟有效的认领链接；脚本把 principal 写入 `~/.ranxin/principal`。
3. 用户打开认领链接，登录后页面自动把密钥绑定到当前账号（第一步），点「确认启用」完成第二步；之后签名者状态为生效。
4. 重新运行调用命令即可。临时登记按 IP 限制每分钟 10 次，5 分钟后未认领会清空公钥，只保留 IP、UA、设备与时间留痕。

principal 由 Control 生成且不可修改；换密钥就是新的 principal。一个账号可以认领多台设备/多个 Agent 的密钥，`can_write` 按账号角色计算。

```bash
./scripts/agent-call.sh --list
./scripts/agent-call.sh list_folders
./scripts/agent-call.sh search_skills '{"query":"deploy","tags":["operations"]}'
./scripts/agent-call.sh export_skill '{"name":"example","version":"1.0.0"}' --output example.skill
```

`export_skill` 返回包字节。客户端核验 HTTP 状态和响应头 `x-rx-sha256`，`--output` 使用 Python 3.9+，只在验证成功后创建目标文件。旧版的二进制标准输出仍可使用。

带脚本和资源的技能用 `bash ./scripts/agent-call.sh --prepare <技能名> [版本]`。
脚本使用 Python 3.9+，先调用签名的 `resolve_skill`，省略版本时查当前默认发布版。
按来源、版本和摘要复用本地包。缓存未命中时，按明确版本下载、校验和解压。
同一任务使用返回的同一目录，新任务重新解析默认版。

`upload_skill` 把 `.skill` 文件的字节作为请求体，元数据放在查询参数里，顺序固定为 `version`、`tags`，然后 `folder_id` 或 `create_folder` 二选一。`create_folder` 的值是项目名的 base64url 编码。新建时还需提供 base64url 编码的 `folder_description`，用于避免非 ASCII 字符在查询串里编码不一致。签名串的路径段包含完整查询串，因此文件内容、版本、标签和目标文件夹被同一次签名覆盖，改动任何一项都会验签失败。上传要求签名者映射到 `admin` 或 `super_admin` 账号；角色降级后最迟 60 秒失去写权限。

```bash
./scripts/agent-call.sh upload_skill example-1.0.0.skill 1.0.0 operations,testing <folder_id>
./scripts/agent-call.sh upload_skill example-1.0.0.skill 1.0.0 operations,testing create:新项目
```

请求体上限沿用包限制（16 MiB 加余量），服务端会缓冲整个包再验签，单次上传的内存占用与包大小相当，并与 `load_skill`、`export_skill` 共用四个并发位。

## 部署配置

- 在 Data 凭证集中源配置 `SKILL_DB_PASSWORD`；技能服务使用 `skill_app` 连到 `db_ranxin_skill` 的 `DATABASE_URL`。先通过 Data 的集中迁移准备库和权限。
- Control 与技能服务使用相同 `JWT_SECRET`，技能服务用 `CONTROL_URL=http://ranxin-control-server:80` 访问 Control。
- Control 的 `FILE_PROJECT_KEYS_JSON` 配置命名空间 `skill`，其值与技能服务的 `SKILL_FILE_TOKEN` 一致。文件服务凭证应独立、随机，且至少 32 字节。
- 用 Control 登记域名到 `skill-entry:80`。须核对 Host 和 Gateway 对该域名的请求体上限能覆盖 Entry 的 17 MiB 限制。
- 能力接口默认关闭。启用时在技能服务配置 `SIGNERS_URL=http://ranxin-control-server:80/api/signers/allowed`，启动即拉取签名者目录，之后每 60 秒刷新；离线或单机环境可改用 `SIGNER`。两者都不配置时 `/api/agent/*` 返回 503。
- 备份 Control 文件卷和两个业务库。DB 元数据与卷文件有关联，恢复时验证已发布包的 SHA-256。文件中心目前保留已登记对象，V1 无自动回收。

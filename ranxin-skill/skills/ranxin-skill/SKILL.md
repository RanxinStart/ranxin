---
name: ranxin-skill
description: 搜索、读取和临时使用 Ranxin 技能库的已发布技能。也用于编写拟入库技能、按最新上传规范复检并修正已有技能，以及上传和管理技能、发布版本、项目文件夹及 ZIP 备份。
---

# Ranxin 技能库

读取公开的 [OpenAPI](https://skill.ranxin.cc/api/agent/openapi.json) 选择能力和参数。签名请求在已安装的 **ranxin-skill 技能根目录**运行 `bash ./scripts/agent-call.sh`。Windows 可用 Git Bash。脚本使用本机的 SSH 签名身份，执行 `--prepare` 或 `export_skill --output` 时另外需要 Python 3.9 或更高版本。

## 技能编写与使用规范

1. **把默认配置和本机配置分开。** 技能有可配置参数、功能开关或第三方依赖路径时，从独立配置文件读取。每个 `config/xxx.json` 对应随包发布的 `config/xxx.default.json`。默认文件提供可共享的值，本机专用路径留空，且不得包含凭证。打包时排除本机的 `xxx.json`。若本次修改涉及硬编码的依赖路径，把它移到配置文件，并让原调用读取配置值。
2. **运行依赖外部工具的步骤前，先读配置并确认工具可用。** 在该技能自己的 `SKILL.md` 的首条运行命令前写明如何检查依赖、工具用途和参考下载链接。路径失效时，先检查本机是否已有可用工具。有则更新配置后重试。确需下载时，核实链接仍有效且适合当前平台，优先使用官方来源。告知用户要下载的工具和来源，获得授权后再下载。等待期间暂停需要该工具的步骤。

脚本先读默认文件，再按顶层键应用本机配置。未设置的键沿用默认值，已设置的键整体替换对应值。校验合并结果的必填字段和类型，出错时指出具体文件和字段。路径以技能根目录为基准；本机依赖路径可以使用绝对路径。

使用 `--prepare` 时，从版本缓存外读取本机配置。需要跨版本保留时，按库来源和技能名使用稳定的本地配置目录；任务专用配置也可存放在工作副本的 `config/`。如需工作副本，复制到缓存外并保留目录结构。安装或升级时，只更新随包文件，保留已有本机配置。

## 复检并修正已有技能（review_and_fix_skill）

用户要求「按最新规范检查并修正」或说 `review_and_fix_skill <技能名>` 时，按以下流程处理。用户只要求检查和报告时，完成前两步后报告发现。对具体 `.skill` 文件运行脚本的 `check_skill` 时，走下文的包预检流程。

1. 从公开的 [安装清单](https://skill.ranxin.cc/skill/install) 中读取 `SKILL.md` 的现行编写、配置和上传规则。若清单版本早于当前说明，沿用当前说明。这一步只读取规则。用 `--prepare` 取得目标技能的当前发布版及配套文件。用户指定版本时使用指定版本。
2. 审阅 `SKILL.md`、脚本、配置和附件。重点核对默认与本机配置的分离、脚本是否实际读取配置、依赖路径及运行前检查、参考下载链接与下载授权说明。检查本机配置和凭证是否误入包。
3. 发现不符合的地方，在缓存外的工作副本中修正说明及相关脚本、配置。保留技能原有功能和用户配置。重新打包，用服务端 `check_skill` 验证包并修复预检发现的问题。
4. 报告检查的版本、修正项和预检结果。发现问题时交付修正后的副本或包；符合规范时直接报告。用户同时要求上传或发布时，再执行相应流程。

## 找到技能并开始使用

1. 不知道准确技能名时，调用 `search_skills` 按关键词、文件夹或标签搜索。结果在 `skills` 字段，每项是当前默认发布版。
2. 只需要正文时，调用 `load_skill`。用户指定历史版本时才在首次加载时传 `version`。省略时服务端取当前默认发布版，包括回滚后启用的版本。
3. 正文需要 `scripts/`、`references/` 或其他配套文件时，调用 `--prepare` 并传入这次加载返回的版本。读取返回的 `document` 路径，配套路径以返回的 `directory` 为基准。如果已经知道技能需要文件，可以直接 `--prepare`，无需先读取正文。

```bash
bash ./scripts/agent-call.sh search_skills '{"query":"deploy"}'
bash ./scripts/agent-call.sh load_skill '{"name":"example"}'
bash ./scripts/agent-call.sh --prepare example
```

`--prepare` 先在线验签并解析发布元数据，再按来源、技能名、版本和 SHA-256 查本地缓存。未命中时按解析出的版本下载包，核验摘要并解压。可以为当前任务自动准备缓存。用同一个 `directory` 完成整项任务，新任务重新解析默认版。脚本在 Agent 的本地执行环境运行，按当前任务的授权范围使用。

缓存默认位于 `~/.ranxin-skill/http`，Windows 为 `%LOCALAPPDATA%/.ranxin-skill/http`，可用 `RANXIN_SKILL_CACHE` 调整。缓存独立于客户端技能目录。只有用户要求安装时才把审阅过的技能放进客户端的技能目录。

## 登记与认领

脚本首次发现缺少密钥或 principal 时会登记本机公钥，并返回 Control 的认领链接。请用户打开链接、登录并确认启用，再重试同一请求。认领链接过期时，在技能根目录运行 `bash ./scripts/agent-call.sh --register` 重新登记。刚启用后若技能库仍返回 401，可等目录刷新后重试，通常在 60 秒内。

签名身份使用独立的 Ed25519 密钥。默认私钥在 `~/.ranxin/identity`，principal 在密钥同目录。私钥由本机 `ssh-keygen` 使用。Control 管理账号及授权，写操作要求具备对应权限。

## 导出、预检与上传

用户需要可交付的包文件时，使用 `--output` 指定一个尚不存在的文件路径。脚本检查 HTTP 状态与 `x-rx-sha256` 后才写入目标。

```bash
bash ./scripts/agent-call.sh export_skill '{"name":"example","version":"1.0.0"}' --output example.skill
```

上传前先审阅技能正文、脚本和附件。有配置时，确认默认文件是可解析的 JSON 对象、默认值类型正确、脚本实际读取配置，并确认包内只包含默认配置。再打包为根目录包含 `SKILL.md` 的 `.skill` 文件。用 `check_skill` 按 OpenAPI 的包规则做服务端预检，失败时根据返回原因修复。配置约定由 Agent 审阅，生效配置由技能脚本校验。用户只要求预检时，到此结束。

上传时调用 `list_folders` 核对归属。目标文件夹提供已有 ID，或用 `create:<项目名>` 创建明确指定的项目文件夹。上传至少一个 OpenAPI 中列出的预设标签，版本用三段数字。上传后读取返回值的 `published`，为 `true` 时报告已发布，为 `false` 时报告已保存为草稿。

```bash
bash ./scripts/agent-call.sh check_skill example.skill
bash ./scripts/agent-call.sh upload_skill example.skill 1.0.0 operations,testing <folder_id>
```

## 创建文件夹和移动技能

用户要求单独创建项目文件夹时，调用 `create_folder`。用返回的 `folder.id` 上传或移动技能。若返回 `created: false`，表示同名文件夹已存在，直接使用返回的文件夹。

```bash
bash ./scripts/agent-call.sh create_folder '{"name":"ranxin"}'
```

用户要求移动技能时，先用 `list_folders` 取得目标文件夹 UUID，再用 `resolve_skill` 查询技能当前的 `folder_id`（未发布的草稿可直接按确切技能名移动）。确认本次移动的目标后，调用 `move_skill`。该操作需要写权限，移动整个技能及其草稿和历史版本。

```bash
bash ./scripts/agent-call.sh move_skill '{"name":"example","folder_id":"00000000-0000-0000-0000-000000000001"}'
```

需要防止覆盖其他人的移动时，传入确认过的 `from_folder_id`。若返回 `409`，重新查询来源和目标后再决定。若返回 `moved: false`，技能已在目标文件夹。

## 管理版本、草稿和文件夹

按 [OpenAPI](https://skill.ranxin.cc/api/agent/openapi.json) 选择管理操作。手动发布时，从草稿列表取得同一条记录的 ID 和 SHA-256。回滚前先列出已发布版本，确认要启用的版本。发布、回滚和归档管理需要由 Control 认领启用的超级管理员签名。删除文件夹前应先核对内容，草稿和归档技能也计入。

导出目录 ZIP 时使用新文件路径。ZIP 包含当前启用的发布版本。导入前明确目标文件夹，逐项检查返回的 `error` 和 `published`，有失败项时报告部分成功。

```bash
bash ./scripts/agent-call.sh export_folder_bundle '{"folder_id":"<文件夹 UUID>"}' --output folder.zip
bash ./scripts/agent-call.sh import_folder_bundle folder.zip <folder_id>
```

## 调用其他 Ranxin 服务

博客和照片使用 [博客 OpenAPI](https://blog.ranxin.cc/api/agent/openapi.json)，分别选择 `doc` 和 `photo` 能力。记忆使用 [记忆 OpenAPI](https://memory.ranxin.cc/api/agent/openapi.json)。签名脚本用单次环境变量选择目标与 namespace，旧版脚本也支持这种调用。只有当前任务授权的操作才可执行。

```bash
RANXIN_SKILL_URL=https://blog.ranxin.cc RANXIN_SKILL_NAMESPACE=ranxin-view bash ./scripts/agent-call.sh list_documents '{}'
RANXIN_SKILL_URL=https://memory.ranxin.cc RANXIN_SKILL_NAMESPACE=ranxin-agent-memory bash ./scripts/agent-call.sh list_memories '{}'
```

## 安装

用户要求安装或升级本机 `ranxin-skill` 时，按 [安装清单](https://skill.ranxin.cc/skill/install) 执行。`files[].path` 相对于现有技能根目录，写入前校验路径、安全边界和 `sha256`，按 `executable` 设置权限。正常调用按需获取库内技能的默认版。

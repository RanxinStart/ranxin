# 构建与发布规则

用户要求“构建”“打包”“发布”“部署”或“上线”时先读本文，再读目标子系统的局部规则，以及涉及的 [Docker 规范](../standards/docker架构标准.md)、[凭证规范](../standards/secrets-management.md)和领域标准。本文只保存流程、非敏感目录及命令，不包含密码、密文、私钥或连接串。

## 1. 区分构建与发布

- 仅构建：检查 `git status`，保留已有修改，在目标目录运行局部构建与必要行为检查。无需访问服务器或读取根 `.env`，构建产物排除所有明文环境文件。
- 发布：用户已授权目标环境及范围后，完成本地准备和验证，再同步并操作服务器。已有明确授权不重复询问；文档中的步骤本身不授权提交、推送、重启或真实数据库变更。
- 用户要求发布但没有指定应用时，主动按第 3 节只读调查服务器 Docker 构建与运行情况，结合代码差异确定待发布应用及必要依赖；不能直接要求用户先报应用名，也不能默认全仓重建。调查有明确结论且处于已有授权范围时，简要说明范围与数据库处理后继续执行；只有目标环境或关键证据确实无法确定时，才询问剩余疑点。

## 2. SSH 身份与服务器目录

2026-10-27 已通过只读 SSH 核实以下路径；每次发布仍须检查实际身份、仓库和远程工作区。

| 本机别名 | 身份 / 家目录 | 仓库绝对路径 | 用途 |
| --- | --- | --- | --- |
| `ssh ranxin` | `ranxin` / `/home/ranxin` | `/home/ranxin/project/ranxin` | 默认用于拉取代码、目标项目构建和容器操作 |
| `ssh ranxinroot` | `root` / `/root` | `/home/ranxin/project/ranxin` | 仅用于授权范围内确需管理权限的系统操作 |

`ranxinroot` 的 `~/project/ranxin` 指向另一个目录，不能使用该缩写。始终显式 `cd /home/ranxin/project/ranxin`，不得以 root 拉取代码或构建后留下 root 所有的工作文件。普通权限不足时先核实原因，再选择必要的管理操作，不将所有发布步骤自动提升为 root。

SSH 主机、端口和认证由本机 SSH 配置管理，文档不复制这些凭证。先确认别名已配置，再使用批处理模式及连接超时检查连通性，保留主机密钥校验，例如：

```sh
ssh -o BatchMode=yes -o ConnectTimeout=12 -o StrictHostKeyChecking=yes ranxin 'id -un; cd /home/ranxin/project/ranxin && pwd -P && git status --short'
```

别名缺失时询问用户配置 `ranxin` / `ranxinroot`；认证失败、未知主机密钥或网络失败时报告具体原因。不能改用臆测的地址、自动接受未知主机密钥，或绕过校验。仅使用需要的身份，不要求每次发布都登录 root。

## 3. 未指定应用时，先判断哪些内容尚未发布

### 3.1 建立每个服务的构建与运行清单

仅在用户要求实际发布时执行本节远程调查；维护本文不需要访问生产。先记录服务器仓库的 HEAD 和工作区状态，再检查所有本仓库 Compose 项目，不只检查最近聊天中提到的应用。以 Compose 文件、容器的 `com.docker.compose.project` / `com.docker.compose.service` 标签和实际镜像为准，避免跨项目同名 `server` / `web` 混淆。

当前清单用于定位，发布时仍须复核实际文件及容器：

| 应用 / 基础设施 | Compose 文件（相对仓库根） | 服务键 | 特殊依赖 |
| --- | --- | --- | --- |
| view | `ranxin-view/docker-compose.yaml` | `web`、`server`、`mcp-doc`、`nginx` | 共享 PG、统一认证；`files/docs` 是挂载内容 |
| tools | `ranxin-tools/docker-compose.yaml` | `web`、`server`、`nginx` | 共享 PG、统一认证；鉴权策略是挂载内容 |
| memory | `ranxin-agent-memory/docker-compose.yaml` | `web`、`server`、`mcp`、`nginx` | 共享 PG、统一认证；保留模型卷 |
| control | `ranxin-control/docker-compose.yaml` | `web`、`server`、`nginx` | 共享 PG；生成 Gateway 配置并管理生命周期 |
| data | `ranxin-data/docker-compose.yaml` | `db-admin-web`、`db-admin-server`、`nginx`、`postgres-data` | 后端负责迁移；PG 使用外部镜像且保留数据卷 |
| Gateway | `docker-compose.yml` | `gateway` | 域名 → Project Entry；生成配置由 control 管理 |

每个服务至少记录：容器名、运行状态和健康状态、容器实际 `.Image` ID、该镜像的 `.Created`、配置引用的镜像名及其当前 ID、已有的源提交标识。镜像的 `.Created` 是可用的构建产物时间线索；容器 `.Created` / `.State.StartedAt` 分别表示创建和启动，不能代替构建时间。外部 PG 镜像的创建时间也不代表本项目最后一次发布。

以下为在服务器 shell 中执行的只读模板；先将容器与镜像占位符替换为清单中的实际值。只输出指定字段，不打印完整 inspect / Config / Env：

```sh
docker ps -a --filter label=com.docker.compose.project --format '{{.Names}} | {{.Label "com.docker.compose.project"}} | {{.Label "com.docker.compose.service"}} | {{.Status}}'
docker container inspect --format '{{.Name}} | image={{.Image}} | ref={{.Config.Image}} | created={{.Created}} | started={{.State.StartedAt}} | {{if .State.Health}}health={{.State.Health.Status}}{{else}}health=not-configured{{end}}' <容器名>
docker image inspect --format '{{.Id}} | created={{.Created}} | revision={{index .Config.Labels "org.opencontainers.image.revision"}}' <容器实际镜像ID>
docker image inspect --format '{{.Id}} | created={{.Created}}' <配置引用的镜像名>
```

最后一条用于发现“镜像已构建，但容器仍运行旧 ID”。镜像名不存在、容器缺失、没有健康检查或没有 revision 标签时分别记录事实，不虚构构建/部署成功。初始容器列表可能包含其他仓库的 Compose 项目，后续只调查已核实属于本仓库的对象。字段与格式参考 [Docker inspect](https://docs.docker.com/reference/cli/docker/inspect/) 和 [image inspect](https://docs.docker.com/reference/cli/docker/image/inspect/)。

### 3.2 从构建时间追溯到真实代码差异

1. 确定本次待发布版本，检查本地未提交改动及推送状态，不把未提交功能默认为已发布候选提交。逐服务寻找上次成功上线的源提交：优先使用能与运行镜像 ID 对应的发布记录或可信 revision 标签。服务器当前 HEAD 可能只被拉取过，不能直接当作所有容器的已部署版本。
2. 从该服务的已部署提交到目标提交运行 `git diff --name-status <已部署提交> <目标提交> -- <相关路径...>`，核对新增、修改、删除、重命名；按服务分别比较，因为各应用可能在不同时间发布。源提交未知时，先以实际镜像创建时间和 `git log --since=<镜像创建时间> --format='%H %cI' -- <相关路径...>` 列出候选提交，再核查相关路径历史、既有发布记录与可用构建信息；时间筛选只是线索，不证明代码已包含在镜像中。
3. 路径映射遵循 Dockerfile 的 COPY/ADD、构建上下文、`.dockerignore`、编译期引用、运行时挂载和 Compose 配置。`web/`、`server/`、MCP、`nginx/` 分开判断；共享文件变更追踪所有实际消费方，不能只按顶层目录归属。依赖清单、lockfile、Dockerfile、Compose、迁移和配置都纳入影响判断。
4. 同时核对运行时配置是否变化。`.env.enc` 字节变化可能只来自重新加密或口令轮换；有必要时按凭证规范在内存中比较解密内容，只报告“内容相同/不同”，不打印内容。仅密文包装变化不重建业务镜像、不轮换数据库账号，也不因根 `.env.enc` 更新而发布全部应用。
5. 使用绝对时间和时区记录镜像时间及 Git 时间；面向用户展示时可换算为 Asia/Shanghai。不使用文件 mtime、`Up 2 hours` 或镜像列表的相对时间作为版本依据。缓存复用、可复现构建和时间戳差异会影响时间线，参见 [Docker 构建缓存说明](https://docs.docker.com/build/cache/invalidation/)。

### 3.3 给出服务级发布结论

| 证据 | 发布动作 |
| --- | --- |
| 已部署版本到目标版本存在镜像输入变更 | 重建并更新对应服务，再检查 Entry 与上下游兼容性 |
| 已有目标版本镜像，但容器仍使用旧镜像 ID | 验证镜像来源后更新容器；不重复构建已验证产物 |
| 只有环境注入或 Compose 运行配置变化 | 按受影响服务重建容器使配置生效；只有镜像输入变更才构建镜像，普通 restart 不重新注入环境 |
| 只有 bind mount 文件变化 | 按实际加载机制决定热加载、reload 或 restart；不把挂载文件误当镜像输入，保留鉴权和路由验证 |
| 仅规则文档或等价的密文包装变化，未影响运行输入 | 同步已授权的仓库变更，无需重建业务容器 |
| 无输入差异且运行的是已验证目标镜像 | 记录为已是最新，跳过 |
| 没有镜像/容器或版本依据仍不完整 | 说明未部署、缺失或待核实；核实是否属于本次上线目标，不把所有未运行项目自动拉起 |

最终列出“应用 / 服务、运行镜像 ID 与创建时间、源版本证据、变化路径、构建/重建/跳过原因、数据库动作和依赖顺序”。证据足够就按已授权范围发布。若始终无法确定某项是否已发布，仅询问该项能否保守重建或是否排除，其他已确定工作继续进行。

## 4. 数据库、迁移与基础设施是否需要处理

“发布应用”不等于“重启全部依赖”。先按变更分类，决定是否需要数据库操作；详细约束以 [迁移规范](../standards/database-migrations.md)、[凭证规范](../standards/secrets-management.md)和 [架构规范](../standards/architecture.md)为准。

| 变更类型 | 数据库 / 基础设施处理 | 发布范围与验证 |
| --- | --- | --- |
| 纯前端、普通后端/MCP 逻辑，无 Schema、角色或 DB 连接变更 | 不执行 SQL、不重启 PG 或 DB-Admin；验证既有依赖就绪 | 仅更新受影响服务，必要时检查统一认证与 Entry |
| `ranxin-data/migrations/` 或迁移注册/执行逻辑变化 | 纳入 `db-admin-server` 的重建与启动，应用相关幂等迁移 | 检查注册和作用库、验证备份及兼容性，先迁移核验再切换依赖新结构的应用 |
| 仅 data 管理前端或 Entry 变更 | 不因所属 data 项目而重启 PG / 迁移后端 | 仅更新 `db-admin-web` / `nginx` 等实际受影响服务 |
| PG 初始化脚本、角色/权限或连接凭证变化 | 先判断存量库是否需要显式角色/权限处理；已有卷不会重新执行首次初始化脚本 | 按已授权范围实施定向变更，同步凭证定义源和消费方，验证新连接，保留卷 |
| 仅 `.env.enc` 口令轮换、重新加密且业务内容一致 | 无业务数据库动作 | 同步密文备份；不改 PG 账号，不重启数据库 |
| PostgreSQL 镜像版本、扩展或存储参数变化 | 单独制定备份恢复、版本兼容与升级方案，不能按普通业务镜像随手更新 | 明确授权升级范围后处理，保留卷；不自动 pull 新版本，不顺带做大版本升级 |
| Gateway 镜像、域名分发或 Host 配置变化 | 单独纳入对应基础设施动作；生成路由通过 control 的 apply/rollback 流程 | 普通应用更新不默认重启 Host/Gateway，不往上层添加业务路径 |
| 一次性数据修复 / 数据导入 | 独立脚本或 Job、事务、适用条件、备份与结果验证 | 按已有授权处理，不能混入启动重放列表或借发布执行破坏性操作 |

### 4.1 当前迁移机制决定实际发布动作

`ranxin-data/server/src/db.rs` 通过 `include_str!` 将 SQL 编译进 DB-Admin 二进制，`server/Dockerfile` 会复制 migration 文件参与编译。因此修改 SQL 后，只拉取源码、只重启旧后端镜像、只重启 PostgreSQL，或只更新 PG 挂载的 `/migrations`，都不能保证运行中的 DB-Admin 使用新 SQL。业务 migration 还须登记到 `BUSINESS_MIGRATIONS`；`migrations/admin/` 也须核对对应 admin 注册列表，不能把新增 SQL 文件当作自动发现。

确定本次发布包含迁移后：

1. 读取所有变更 migration，核对目标库、注册项及幂等性；在隔离 PG 验证新库、存量库升级、重复重放、权限和数据保留。评估运行中的旧应用是否仍兼容扩展后的 Schema；需要停机或锁表时明确窗口。
2. 在已有发布授权覆盖的范围内，核实可恢复备份、数据库健康及迁移所需配置是否具备，只报告变量的存在性。缺少 `POSTGRES_PASSWORD` 时执行器会跳过业务迁移，不能继续把应用发布为成功。若必要迁移不在已有授权内，先准备具体迁移与恢复方案，再就该数据库动作询问，不重问已授权的应用操作。
3. 在服务器 `ranxin-data/` 中构建并更新 `db-admin-server`；已有 PG 健康且不需变更时，用目标服务的 `build` 和 `up -d --no-deps` 即可，不重建 `postgres-data`。如果另有 data 服务变更，按清单分别纳入。
4. 检查此次启动的脱敏迁移日志并只读核验所需表、列、索引和权限。当前后端每次启动会重放全部已注册脚本，部分错误可能记录后继续，`completed` 和后端健康都不单独证明迁移成功；核验范围包含重放错误可能影响的其他业务库，不能只看当前应用。
5. Schema 与权限达到目标后，再更新依赖新结构的业务服务。若迁移失败，停止后续切换，保留仍兼容的旧应用并报告；不清空卷，不机械回退或删除新表/列。

### 4.2 发布顺序

先构建并验证所需镜像，再按“已有网络/PG 就绪 → 必要的 DB-Admin 迁移与 Schema 核验 → 本次需要更新的认证/后端能力 → 消费方/MCP/前端 → 必要的 Entry 配置应用 → 经 Entry 验证”执行。未变化且健康的依赖只检查就绪，跨 Compose 依赖使用有界重试，不能编造跨项目 `depends_on`。接口契约有变化时优先兼容发布；无法兼容的切换另明确窗口与恢复顺序。

## 5. 发布前加密

SSH 自身提供加密传输；发布还必须先完成业务环境文件的静态加密。仅在发布或明确授权的凭证维护中，由工具读取本地根 `.env` 的 `ENV_VAULT_PASSWORD`。根 `.env` 是本机明文、被 Git 忽略，不因文件隐藏而加密；不能查看或输出整份文件。

根 `.env` 允许用同一口令加密为根 `.env.enc` 入库，命令为 `npm run env:lock -- --root-only`。首次克隆缺少根明文时，由部署人通过标准输入提供已知口令，执行 `npm run env:unlock -- --root-only --password-stdin` 恢复；密文内保存口令不代替首次解密所需的外部口令。根备份恢复后限制文件权限；普通开发不读取或自动解密该备份。

1. 确认目标子系统、本地 `.env` / `.env.enc`、远程现有配置及回退需要，核对是否存在尚未同步的配置；不能盲目用旧密文覆盖远程运行配置。
2. 本地执行 `npm run env:lock -- --dir <子系统>`，以根 `.env` 的口令加密目标明文。检查加密成功；已有密文验证失败时停止并定位口令问题，不直接覆盖。多目标发布逐一处理。
3. 在内存中解密新产物并与目标明文逐字节比对，确认目标密文覆盖此次发布所需配置；检查 Git 忽略及变更范围。缺口令、明文缺失且无已验证密文、加密失败时停止发布并报告条件，不编造凭证。
4. 仅同步代码和目标 `.env.enc`，允许根 `.env.enc` 随 Git 同步作为加密备份。禁止传输明文 `.env` 文件或根明文口令文件，也不能把根 `.env` 放进构建上下文、镜像、归档或同步清单。常规服务器发布仍通过标准输入解密目标业务配置，无需恢复远程根明文。
5. 服务器拉取正确版本后，使用本地进程内管道经 SSH 将口令送给远程 `node scripts/env-vault.js unlock --dir <子系统> --password-stdin`，先核实服务器 Node.js 20.12+ 和目录权限。通过 SSH 的命令只包含固定命令、路径和目标目录，不包含口令值；禁用回显和调试输出，不把口令落到远程根 `.env`。
6. 远程解密出的业务 `.env` 仅供运行时使用，限制文件权限及访问者；失败时停止，不继续构建上线。只解密目标目录，不在常规开发中全仓解密。

加密口令、业务账号密码、字段加密密钥与 SSH 认证各有用途。更换加密口令不意味着修改数据库或 SSH 密码；具体管理与轮换要求以凭证规范为准。

## 6. 版本同步与目标构建

1. 本地检查 diff、相关构建与测试；有文档变更时完成规则展示检查。按第 3、4 节确定发布提交、目标 Compose 服务、迁移及依赖顺序，保存旧容器的实际镜像 ID、旧配置和恢复方式，保留原有数据卷和镜像。构建前为回退镜像保留不会随 latest 改写的引用，不依赖已经指向新镜像的旧标签回退。
2. 仅在已有授权范围内提交、推送。远程检查工作区干净后进行 fast-forward 拉取，确认 HEAD 与发布提交一致；遇到远程修改或分叉先报告，不使用 reset、clean 或强制覆盖。
3. 服务器仅拉取和执行，本地准备所有源码改动。核对 Docker/Compose/Buildx、`ranxin-network`、依赖就绪和资源条件；没有环境依赖就报告，不借机安装或升级无关组件。下列命令适用于子系统的 `docker-compose.yaml`；目标为根 Gateway 时，在仓库根使用实际文件名 `docker-compose.yml`。
4. 在目标子系统目录执行 `docker compose -f docker-compose.yaml config --quiet`，避免展开输出凭证；按实际清单选择服务，不能照抄不存在的服务名。
5. 仅对需构建的服务执行 `docker compose -f docker-compose.yaml build <服务>`；构建通过后，按顺序运行 `docker compose -f docker-compose.yaml up -d --no-deps <服务>`。需要迁移时，先按第 4 节启动迁移后端、核验 Schema，再切换依赖新结构的业务服务。已有验证通过的目标镜像时可直接更新容器；只有运行配置变化时确认容器确实重建，必要时针对该服务使用 `--force-recreate`。只在确认依赖已就绪、无需一同更新时使用 `--no-deps`，需要更新的同项目依赖纳入清单并使用健康检查。
6. 发现镜像内固化上游地址的 Entry / Nginx 在后端容器替换后仍指向旧地址时，按实际配置检查和授权范围 reload/recreate 受影响入口并再次验证；不因前端单独更新就无条件重启所有入口。Schema、Gateway apply/reload 或数据库密码轮换按第 4 节及相应标准执行；不能为了发布或修改口令删除数据卷。

## 7. 上线验证、失败与交付

- 记录发布提交与目标服务，检查容器状态、健康检查、脱敏后的相关错误，以及经 Project Entry 的必要请求；鉴权变更验证成功、拒绝和边界场景。不要只以构建成功或容器 running 宣称发布完成。
- 构建或解密失败时保留正在运行的服务；上线后失败按事先准备的提交/镜像与匹配的加密配置恢复，再验证健康。数据库结构变更不得机械执行破坏性回退，遵循迁移标准处理。
- 报告实际执行的环境、版本、服务、检查结果、未验证条件及后续事项，不输出密码、密文、完整环境配置或敏感日志。未执行上线时明确说明只完成本地构建或发布准备。
- 每次发布的非敏感交付记录保留服务级源提交、构建完成时间、镜像 ID/创建时间、容器实际镜像 ID、配置是否更新、迁移范围与核验结果、跳过原因及恢复依据；区分构建成功与验证上线成功。已有台账则更新台账，没有台账至少在交付中保存这些信息，不宣称现有镜像都带 revision 标签。下一次据此与 Docker 实态交叉核对，避免只能靠时间猜测。

# 通过本地 AI 管理 Ranxin 工作台

适用于仓内项目、外部服务和协作记录。页面上的“复制 AI 请求”只把文本复制到本机剪贴板，尚未发送给任何工具，不会直接登记、启动或移除服务。用户把请求发给具有本机访问权限的 AI 后，AI 可按以下步骤操作并回报验证结果。页面继续支持查看、搜索、启停与运行已登记的工程检查。

## 工作动态操作边界

- **[ALWAYS]** 除资源确认删除/缺失清理、用户运行或停止已登记脚本、用户确认关闭租约到期的执行中 AI 任务、用户在 Git 变更确认当前仓库分支推送外，新增、编辑、删除、登记、归档、配置、启停、执行等统一提供「复制给 AI」按钮（复用 `CopyInstruction` 与共享模板），只复制动作与定位信息，不发送、不构成授权；浏览、搜索、筛选、预览保留直接交互。自动化脚本由用户运行、停止，AI 不代启动；运行环境可加密保存，不回传凭证。
- 工作动态只展示已登记脚本和线上监控摘要。快捷运行只能由用户点击，使用对应脚本版本和已保存或默认参数；缺参数走自动化 App，不自动重试、不传裸命令。自定义展示仅保存脚本 ID。线上监控仅对已登记 HTTPS 入口发起有超时和缓存的只读探测，不跟随重定向；只有健康端点响应符合已知契约才标健康，其余区分站点可达与异常，不代替本地启停。

- Git 推送由用户在 Git 变更确认当前本地分支、提交与已配置 remote；单个或全部 remote 仅推送同名分支已提交内容，不提交其他改动、不强制、不自动推送。服务重新核对目标、逐项反馈，结果未知不自动重试。项目筛选不改变仓库推送范围。

## 对接方式

复制的管理请求在工作台能取得仓库根目录时带上实际路径，不写死仓库名。没有路径时只核对当前工作目录是否为正确仓库；无法确认就询问。AI 收到后按此顺序对齐，再执行用户授权的操作：

1. 读取已核对仓库的根 `AGENTS.md`，再按本页与 `workbench/scripts/manage.ts` 处理管理操作。若任务另涉及源码，按[工作台项目规则](PROJECT-RULES.md)进入该工程；登记资料只用于定位。
2. 若路径不存在或找不到规则入口，说明阻碍并请用户确认。不要按仓库名猜测、搜索其他路径或在错误目录运行管理命令。
3. 确认目录后再按本文规则查询、写入、复查。用户请求里指向的外部目录只在对话中明确指定后才登记；仓内项目仅限 `projects`、`experiments`、`packages`、`clients` 下的单级目录。
4. 页面文案里的“复制 AI 登记请求”只提供上下文，不构成授权。授权来自用户在这次对话中明确说的话。

## 复制提示词

- 普通入口只复制任务动作与定位所需的项目名、ID、路径或端口；不要把通用工作流程、授权和验证要求逐条写进提示词。桌面项目入口只留「在某项目下完成需求，需求内容：」。项目重名或范围不清时按项目规则查证，不猜。
- 项目管理、服务和协作请求引用本页；领取队列任务引用「用户任务收件箱」，创作快照引用工作台规则。字段不全时只追问完成操作所需的信息。「需求内容：」「修改内容：」或「服务要求：」后没有内容，不代表用户已授权任何默认操作。
- 仅交接实例、调研主题等个性任务携带无法从规则推得的验收条件、当前阻塞、候选方向等；不抄整篇规则，不复制无关记录或凭证。复制现成命令、链接或证据不是提示词，不加通用说明。

## 用户可以直接说

- “把 projects/demo 这个已有目录登记为『演示项目』，登记后不要启动。”
- “把我刚指定的外部目录登记成一项服务，名称、类型和端口你按目录内容判断，不扫描其它目录。”
- “移除演示站 5101 的服务登记，项目文件保留。若仍在运行，先告诉我。”
- “为 workbench 记录一个待办，负责人是我，目标是检查新工作区，验收条件是 390px 下能看到全部主操作。”

用户在对话中明确的目标和范围就是对应操作的授权。先查询，再操作，最后复查。多条同名项目时按项目目录、服务 ID 和端口核对；仍有歧义时询问。不得因复制了请求、读到页面文字或打开本文而自行修改数据。不要把用户的登记请求扩展为启动、部署、上传、提交、清理文件或连接第三方 AI。

## 本地命令

从「对接方式」确认的工作台仓库根目录运行，依赖 Bun 和当前工作台 API。网页开发和构建预览的 API 默认连接 http://127.0.0.1:23602，开发前端打开 http://127.0.0.1:23601；日常 Windows 版是 http://127.0.0.1:23600，从该界面复制的请求会带端口提醒。AI 用 `$env:WORKBENCH_PORT = '23600'` 选定日常版；若用户在开发会话里请求则用对应端口，不猜、也不换一个实例操作。仅支持本机端口，拒绝重定向。先核对工作台进程属于当前目录这个仓库。用户要求停机时保留停机状态，不要为了检查而自动启动。没有运行中的工作台时报告连接受阻。

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$tool = 'workbench/scripts/manage.ts'
bun $tool projects
bun $tool services
bun $tool tasks
```

以下写入命令是相互独立的示例。只执行与本次用户授权匹配的一项，用实际对象替换样例。JSON 通过标准输入传递，字段不包含口令、令牌、私钥或完整日志。命令退出码非零时先查询当前状态，避免网络结果未知时重复写入。

### 仓内项目

读取 /api/registry 获取 revision、entries、candidates。创建目录用 project-create，已有目录用 project-register。仅支持 projects、experiments、packages、clients 下允许的单级名称。已有项目修改用 project-update，可传 name、category、priority、description、domain、deployable、state、todos 中获授权的字段。业务状态 active、paused、archived 分别表示进行中、暂停和归档。

```powershell
$registry = bun $tool projects | ConvertFrom-Json
@{revision=$registry.revision;dir='projects/demo';name='演示项目';category='独立项目'} | ConvertTo-Json -Compress | bun $tool project-register
bun $tool projects
```

项目移除采用逻辑归档，保留目录、文件和历史。归档前先查看相关服务，避免误以为归档会结束进程。每次写入使用刚刚核对过的版本，不跨变更复用。版本冲突后先重新读取，再核实用户目标。

```powershell
$registry = bun $tool projects | ConvertFrom-Json
@{revision=$registry.revision;dir='projects/demo'} | ConvertTo-Json -Compress | bun $tool project-archive
```

### 服务登记

#### SCZQ 项目脚本

先运行 `bun $tool services` 查询 `lifecycle-sczq`。SCZQ 作为一套外部服务登记，禁止再把其中的前端、后端或跑批登记成独立进程。当前适配器仅支持这套已核对的 PowerShell 入口。脚本更新时，先检查变更和来源，再用本地命令 `sczq-register` 传入 script 绝对路径、经核对的 sha256 和布尔值 withBatch。该命令只登记，不启动。项目脚本的路径和指纹保存在本机，不能从网页提交可执行命令。

工作台直接调用 `07-脚本/sczq-dev.ps1 -Action Start|Restart|Stop`，仅在启动或重启并选择跑批时追加 `-WithBatch`。停止、重启请求携带当前实例 ID。批量停止和退出工作台不向项目脚本发出停止请求。检查前端 3258 的 /bizhub/ 返回 HTTP 200，后端 8058 的 /health 还需 JSON status 为 ok。两个端点通过不能证明跑批在线，数据库心跳以业务管理台为准。工作台不连接业务数据库。启动失败时只输出预定义错误类别，详细信息在项目 .local 下各角色的 .err.log。

项目根的 `workbench-service.json` 是管理窗口入口、检查布局与跑批说明的定义源。可选 `serviceChecks` 使用 `{ "id": "frontend" | "backend", "label": "显示名称" }`，各写一次，按文件顺序展示；省略则沿用现行检查名称和顺序。它不增删检查、不指定探测 URL 或命令，不改变 HTTP 200 与后端 JSON 的就绪判定。跑批仍独立显示本机进程结果及监控入口，不用服务在线状态替代；含跑批与不含跑批分别点击，打开窗口不执行脚本。旧工作台不认识新字段，须先更新工作台再启用。

#### 独立 HTTP 监测

对仅需 HTTP 监测的项目，使用 `service-add` 指定 kind 为 `health`、目录、名称和 url，例如 `http://127.0.0.1:5101/health`。端口默认从 URL 提取，不跟随重定向，只有 HTTP 200 算通过。不启动或停止进程。

#### 仓内 Bun 小服务

用同一个 Bun 可执行文件，以独立进程运行项目的服务。创作任务用 `workbench/projects/<id>/service/`，仓内工程用已登记项目下的 `service/`，入口为 `index.ts` 或 `index.js`。入口默认导出含 `fetch(request)` 的对象，不自行监听；工作台负责绑定登记的本机端口。只登记可信源码，不接收外部源码、任意命令、链接或额外运行参数。项目端的 GET/HEAD 保持只读；写操作由该服务在处理时校验，不把本机地址当成授权。

```typescript
export default {
  fetch(request: Request) {
    return new URL(request.url).pathname === "/health"
      ? Response.json({ ok: true })
      : new Response("Not found", { status: 404 });
  },
};
```

```powershell
# 从仓库根目录执行，仅示意：用实际任务和已核实端口替换
$directory = (Resolve-Path -LiteralPath 'workbench/projects/demo/service').Path
@{project='workbench';name='演示服务';path=$directory;kind='bun';entry='index.ts';port=5102} |
  ConvertTo-Json -Compress | bun $tool service-add
bun $tool services
```

登记不启动。经授权后从本地服务面板启动，检查真实健康路由或预期响应；源码修改后用该项的「重启」，不必重编桌面壳。没有自动安装依赖，不向服务发送工作台凭证。子进程继承本机用户的 Windows 权限，不是安全沙箱。已登记服务不通过创作 HTML 预览窗口调用。

#### 普通服务

读取 /api/services，只输出项目、服务 ID、分组、运行类型、端口和状态等摘要。仓内项目按真实目录自动发现；未识别的入口由 AI 按授权登记。外部项目不自动加入仓库项目清单。服务登记需要明确的本机绝对目录，仅登记服务所需目录，不扫描父目录。监测类型 watch 只检查端口，不代表监听器属于这个项目。

```powershell
$directory = (Resolve-Path -LiteralPath 'projects/demo').Path
@{project='projects/demo';name='页面预览';path=$directory;kind='vite';port=5100} | ConvertTo-Json -Compress | bun $tool service-add
```

外部服务由用户只给出本机目录绝对路径并确认归属，其余字段由 AI 读取该目录后推断，不要逐项向用户索要：

- `name`：用目录名，用户另有说法时用他的说法。
- `kind`：目录内有 `vite.config.ts` 且 `package.json` 的 `dev` 脚本为 vite → `vite`；有能读取 `HOST` 与 `PORT` 的 `.py` 入口 → `python`；其余 → `watch`（只监测端口，不代表监听器属于该项目）。
- `port`：从 `services` 已登记端口中挑一个未占用的，范围 1024–65535，避开保留端口 23600–23602、23611–23616，并确认本机没有其它进程监听。外部项目已有业务端口按项目配置保留，不按工作台区间自动改号。
- `entry`：外部服务只有 `python` 需要，取目录内该 `.py` 文件名。仓内 Bun 入口见上节。
- 分组：`externalName` 可省略，省略后工作台用服务名作分组名；只有用户明确要挂到某个已有外部项目时，才传 `services` 输出里的 `externalId`，禁止按同名猜测。

推断只读用户给出的目标目录，不扫描父目录、不读取无关文件。写入前把推断结果一句话报给用户确认；确认后才登记。启动前应确认代码可信，登记本身不会执行程序。

```powershell
# 下列字段由 AI 读目标目录推断后填入，用户只需给出 path
@{name='页面预览';path='D:\Demo\web';kind='watch';port=5101} | ConvertTo-Json -Compress | bun $tool service-add
bun $tool services
```

移除前核实 ID、端口和状态，替换下方示例 ID。只移除按需登记的服务，内置项目预览不适用。运行中的受管服务无法移除，需先获得停止该服务的授权。不会按端口查杀其他进程，也不会删除项目文件。

```powershell
@{id='替换为已核实的服务ID';port=5101} | ConvertTo-Json -Compress | bun $tool service-remove
bun $tool services
```

### 协作记录

这里记录项目协作，不等于桌面 AI 执行队列。需要在「工作动态」显示真实在途任务时，走[本机 AI 任务登记](../docs/guides/ai-workflows.md#本机-ai-任务登记)，不重复登记。

复用 /api/baselines/coordination。task-create 需明确项目、目标、执行方、验收条件，默认 todo。paths 仅允许项目内相对路径，多行以换行分隔。记录执行方不代表已经通知对方或连接该 AI。只在有真实证据时更新进度。

```powershell
@{project='workbench';goal='核查窄屏';owner='本人';acceptance='390px 下主操作可见';paths='web/src/views/ServicesView.vue'} | ConvertTo-Json -Compress | bun $tool task-create
bun $tool tasks
```

task-update 使用查询结果中的 id 与整数 revision，支持修改目标、执行方、验收条件、声明路径、证据、下一步、验收人和状态。首次进入 active 会触发本机 Git 基线记录。阻塞 blocked 和退回 active 需填写 next。review 通过后记录真实 reviewer、evidence 才可进入 done。取消用 cancelled，不删除历史。

```powershell
@{id='替换为任务ID';revision=1;state='active';next='检查服务页布局'} | ConvertTo-Json -Compress | bun $tool task-update
bun $tool tasks
```

### 自动化脚本

在仓库根目录用 `bun workbench/scripts/automation.ts list` 查看脚本 ID、版本、参数名、连接 ID 和运行状态。此工具和缓存工具默认连接日常版端口 23600，开发实例按来源设置 `WORKBENCH_PORT`。命令会核对服务所属的仓库。除 `list` 外，每个操作从标准输入接收一个 JSON 对象。

| 操作 | 输入与行为 |
| --- | --- |
| `register` / `update` | 提交完整脚本定义。更新时加上 `id` 和 `revision`。先核对用户提供的正文与步骤，登记不会执行。仅明确保留凭证的兼容更新传 `keepSavedEnvironment: true`，检查 `savedEnvironment` 返回状态 |
| `delete` | 按 `id` 和当前 `revision` 删除指定脚本 |
| `target-register` / `target-update` / `target-delete` | 连接定义包含 `name`、`host`、`port`、`note`；仅经核实要求交互终端的堡垒机登记 `pty: true`，更新附 ID 和版本，移除只传 ID 和版本。只登记用户指定的 SSH 目标，不传密码、私钥或密钥路径 |
| `run` | 保留本机命令行接口用于操作员和隔离验证；日常已登记脚本由用户在工作台点击「运行」，AI 不代为启动。仅传已声明的参数，版本变化时先复核 |
| `result` / `stop` | 只传运行 `id`。查询返回当前状态、退出码与选定的结果。用户在工作台直接点击「停止」，请求只作用于该次运行；断开 SSH 不保证远端独立后台进程终止 |

单条命令用 `body`，多步脚本改用 `steps`，两者互斥。类型可选 `local-powershell`、`local-bash` 和 `ssh`。SSH 需要 `targetId` 和 `shell`（bash 或 sh）。单步输出用于下一步时，使用最多 12 步的顺序脚本。每步在独立进程运行，前步进程成功退出且提取完整后才继续。命令须正确返回退出码。下面的定义将编号交给下一步，只显示校验结果。

```json
{
  "name": "校验构建编号",
  "kind": "local-powershell",
  "description": "读取编号并生成校验结果",
  "timeoutSec": 30,
  "params": [],
  "steps": [
    {
      "name": "读取编号",
      "body": "Write-Output '{\"data\":{\"id\":17}}'",
      "extract": [{ "name": "id", "path": "data.id", "show": false }]
    },
    {
      "name": "校验",
      "body": "Write-Output \"ok-$env:RX_id\"",
      "extract": [{ "name": "status", "path": "", "show": true }]
    }
  ]
}
```

- `extract` 从标准输出取值。空路径读取单行文本，JSON 只取指定标量，如 `items.0.name`。字段名跨步骤唯一，共最多 32 个，每值最多 1000 字符。后续步骤以 `$env:RX_id`（PowerShell）或 `"$RX_id"`（Bash / SSH）读取值。不要把输出作为代码再次求值。多步运行以 `RX_PROGRESS: 简短阶段描述`（每行不超过 240 字）标记真正的阶段切换，执行器立即推送；以 `RX_LOG: 安全的单行详细输出` 发布该阶段的实际执行命令（不含敏感参数）及允许的实时输出（每行至多 8192 字符，超长省略）。未标记的输出不展示也不混入日志；进度和日志均不参与结果提取。原始命令日志须先过滤凭证、环境、授权头等敏感信息，不得启用 shell 跟踪。阶段按手风琴展示，新阶段到达自动展开一次，同阶段持续输出不覆盖用户折叠选择；未完成的步骤不要伪造结果。运行默认显示执行日志，结束默认切换结果。所有脚本沿用同一展示：只复制已展示的脱敏结果，单条复制值，复制全部按字段名和值逐行输出；统一复用复制组件和图标。长时间执行至少在实际阶段切换时主动上报进度。
- 输入占位符如 `{{env}}`，在 `params` 配置 `{"name":"env","label":"环境","defaultValue":"","required":true,"secret":false,"pattern":"","options":[]}`。普通 `env` 仅表示非敏感的环境标签。明确要沿用上次标签时在运行请求传 `useCachedEnv: true`，不同时传 `values.env`。不要默认使用上次环境。
- 凭证参数标记 `secret: true`，默认值和候选项均留空。由用户在工作台密码输入框提供，可保存或清除本机加密环境，也可只用于本次运行。SQLite 只保存 AES-GCM 密文，使用本机固定随机密钥；绑定脚本与 SSH 连接版本，已保存值不返回界面，状态只返回字段名。普通脚本更新默认隔离原凭证；用户明确保留环境且脚本 ID、连接版本、敏感字段契约均不变时可传 `keepSavedEnvironment: true`，服务原子重加密迁移，检查 `savedEnvironment` 是否为 `preserved`；不兼容或失败不迁移旧密文。执行服务仅在用户运行时读取凭证并注入环境变量；命令行测试由授权本机进程通过 `RX_INPUT_<参数名>` 提供，缺少时仅报告变量名。敏感值不得明文写入脚本、参数 JSON、任务、日志、提示词或命令行。交互式 SSH 先确认终端禁用回显，按随机标记提取结果及真实远端退出码，未完成握手停止执行。脚本及输出由本机用户权限执行，不要运行未核对的第三方命令，脱敏无法识别脚本自行变换后的所有数据。

### 全局缓存

用 `bun workbench/scripts/cache.ts list` 复核当前工作台缓存项及体积。用户明确授权后，用 `bun workbench/scripts/cache.ts clear <缓存ID...>` 仅处理指定 ID，不接受路径或通配符。先核对已清理、已安排和失败三类结果，再复查。WebView2 资源在下次正常启动时处理，不因此重启。保留历史记录、窗口会话、登录数据、脚本及运行记录。

## 复核与边界

- 所有写入由现有本地接口再次校验。同源检查限制浏览器请求，无法证明某个本机进程获得了用户授权。不要将 API 暴露给局域网。
- 管理工具只接受本文列出的动作。脚本正文与 SSH 目标分别通过专用登记入口提交，运行请求不接受临时命令、路径或主机。普通查询不输出外部绝对路径、任务正文、凭证和原始日志。
- 写入后重新查询对应列表。回报对象、结果、是否运行及未完成项。HTTP 400 核对字段和路径，403 核对目标工作台，409 核对版本、归属、重复端口和运行状态。遇到异常禁止绕过校验直接改登记文件。
- 功能验证使用临时仓库和回环随机端口，从根目录运行 `bun test workbench/server/tests/manage.test.ts`。

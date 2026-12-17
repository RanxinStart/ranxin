# Ranxin 本地工作台

首页是个人桌面。“更多 App”以最多三行的图标网格显示全部应用，可按类别筛选、搜索或滚动；图钉控制常用应用，点「自定义」可拖动图标排序。Ctrl + K 搜索项目与功能。浮动窗口可从四条边和四个角拖动调整大小，也可移动、最大化、最小化或关闭，Dock 固定居中在底部，只显示已打开的 App，含最小化窗口。点击未聚焦的窗口会置前，点击当前窗口会最小化，点击已最小化的窗口会恢复。右键可直接选窗口或设置任务栏优先排列。打开本地服务和 Git 变更后，点击顶栏平铺按钮，在两边分别选择项目。窄屏单次显示一个窗口。

项目总览位于 `/overview`，项目管理位于 `/registry`，本地服务位于 `/services`。项目地图、架构诊断、Git、工程任务和 AI 任务依次位于 `/map`、`/health`、`/git`、`/jobs`、`/baselines`。创作空间位于 `/studio`，规则库位于 `/rules`。

### 交给 AI 管理

在对话里直接说明要创建、修改或归档的项目，或者要登记、移除的服务。工作台可以复制带有当前上下文的请求，复制后尚未发送或执行。AI 应先查询现状，再按授权范围调用[本地管理命令](AI-MANAGEMENT.md)，最后读回核验。仓内项目自动发现，外部目录只在用户明确指定后登记。查看、筛选、受管服务启停和已登记的工程检查保留在窗口内。

用于日常创作：生成图片、做独立 HTML、保存附件，再通过任务与版本工作流找到它们。工作台由 Bun 应用（`workbench/`）与 Bun CLI（`scripts/workbench.js`）组成：应用负责浏览、版本归组与快照查看，CLI 负责新建任务、登记资源和修改状态。旧的静态 `index.html` 浏览页已移除，数据实时读取，不再需要 render。

「工作台设置 → 操作区位置」可设为居上、居中或居下，默认居中并记住选择。只移动左侧操作区整组；上下保留间距，窗口较矮时仍可滚动。

## 启动工作台

**双击 `workbench/workbench.exe`。** 它是正式版 Windows 宿主，不用开终端。Tauri 负责 WebView2、窗口操作、前台切换和服务生命周期；桌面、App、路由与业务 API 由所选 Bun 工作台提供。保留本机仓库和 Bun，不要只复制 EXE。

默认启动同目录工作台（`built`）：Bun 在 `127.0.0.1:4321` 提供 `web/dist`。改 Vue 只构建网页，再点桌面「工作台设置 → 刷新界面」；无需退出 EXE，现有窗口列表保留，未保存的页面编辑不保留。改 Bun 后端重开窗口，两者都不用编译 Tauri。若要改完 Vue 就看到变化，让 AI 把 EXE 旁的 `.local/desktop.json` 设为 `{"mode":"live"}`，重开同一 EXE。此时 Bun 在同一端口加载 Vite 和热更新，不用启动 Debug；后端改动仍需重开。

**创作空间二级 App：** 创作空间打开通用 App 文件夹，可切换封面图览或列表。三种视图使用同一顺序，默认「最近修改」，也可选「最近创建」。时间取项目清单，不读取磁盘修改时间。文件夹只显示入口传入的已排序条目，不扫描或移动目录；以后可由不同入口传入正式 App。点项目图标后，按其自身 ID 在独立窗口打开，可并排浏览，各自保留版本和快照。只有打开后才出现在任务栏与 Alt+Tab；未进入正式 App 清单，不会执行或部署创作产物。

**浏览器：** 桌面「更多 App → 浏览器」在工作台内用独立 WebView2 显示 HTTP(S) 网页，不使用 iframe，不共享主视图的权限或数据。WebView2 随内窗内容区移动和缩放；压过 Dock 时保持网页尺寸，仅避让实际浮岛。切到其他 App 或打开工作台弹层时网页暂时隐藏，返回保留。暂不支持下载或依赖弹窗 opener 的登录；最近记录只保存站点来源。

### 内置 App 布局

- 窗口标题栏已经显示应用名；正文不重复做站点页头。工具集中到紧凑工具栏，筛选结果、明细或画布占主要空间。
- 复用 `AppWorkspace` 提供固定工具、内容滚动和可选状态栏；列表与检视、画布和规则阅读可在应用自己需要的地方分栏，不强制一套布局。缩窄后保留主要入口并允许滚动。
- 加载、没有内容、读取失败分别说明；工作动态整卡为空用一条弱化文案，部分分组为空只显示数量。界面改造不改变操作授权、项目状态、路由或已有功能。外部网页与已登记 HTML 仍用原来的隔离预览。

**工作动态：** 桌面和「AI 任务」App 共用本机队列，页面可见时每 4 秒自动读取一次，无需重载；回到工作台时主动重查。服务状态约每 4 秒读取，项目变更约每 30 秒读取。摘要只列正在执行或排队的任务，完成记录看详情；未登记的外部对话不会自动进入队列。

**换工作台：** 只选本人确认可信的兼容目录。例如 `{"root":"D:/other/ranxin/workbench","mode":"live"}`。省略 `root` 指向 EXE 所在目录，相对路径也从这里计算；省略 `mode` 使用 `built`。改配置后重开，移走配置恢复默认。切换的是整个本地工作台（包括其服务、工作区和规则来源），不是把数据复制到新目录。所选工作台会以当前用户运行代码，并非安全沙箱。

宿主只启动所选目录的 `server/src/index.ts`，需要兼容桌面启动协议、已安装依赖和对应的网页入口。Ranxin 工作台还依赖所属仓库的 `scripts/`、`docs/rules/` 等，选择另一份完整检出中的 `workbench/`，不要只拷贝 `server/`。服务自检通过后通过子进程管道报告就绪，关闭窗口只回收自己启动的服务。无效配置会报错，不自动回退，不接管已运行的端口，也不接受任意 URL 或自定义命令。

| 想做的事 | 从仓库根目录执行 |
| --- | --- |
| 首次生成入口或更新原生宿主（含构建本目录网页） | `bun run --cwd workbench desktop:build` |
| 调试原生壳（Debug），Vue 热更新、Bun 后端改动自动重启 | `bun run --cwd workbench desktop:dev` |
| 只在浏览器里开发 | `bun run workbench:dev` |
| 只更新默认工作台的 built 网页 | `bun run workbench:build`（其它目录在所选工作台内运行 `bun run build`） |
| 仅浏览器预览 built 网页 | `bun run workbench:start` |

首次构建前安装工作台依赖（在 `workbench` 目录执行 `bun install`）。原生构建需要 Windows WebView2 与 Rust/MSVC 环境。桌面开发版只监听 Vite 4311 和 Bun 4320；日常版只监听本机 4321。端口被占用时不要查杀其他进程，先确认是不是已有同种会话。两种模式使用同一工作区与服务登记，不用两边同时管理同一个小服务。正在运行的工作台任务在后端重启后不能保证续跑。

Windows 桌面版的主窗口有焦点且切换器有可选目标时，按 Alt+Tab 选择内部窗口；加 Shift 反向，松开 Alt 确认，Esc 取消。工作台失焦、切换器没有可选目标或有对话框时，保留系统 Alt+Tab。普通浏览器不接管系统切换。选择器只列任务栏中的 App（包括已最小化的），按最近使用排列；即使仅打开一个 App 也显示。按住 Alt 可用方向键或鼠标预选，松开 Alt 或点击确认，Esc 或失焦取消。预选不启动 App。顶栏的「快捷键检查」仅显示当前会话中的最近一次检测，不保存或上传。

桌面、搜索、Dock 和 Alt+Tab 通过同一个 `requestWindow` 入口调度普通 App 窗口；`fn-component-gen` 继续用于工作台内的业务弹窗，不负责原生窗口或工作台 App 窗口的生命周期。

最小化保留窗口内容。再次点击「显示桌面」可恢复刚隐藏的窗口，不会恢复此前已经最小化的窗口；从最大化还原会回到先前的自由或贴边布局。

**文档从这里找：** [AI 管理入口](AI-MANAGEMENT.md) · [项目通用规则](PROJECT-RULES.md) · [工作台规则](AGENTS.md) · [V5 历史计划](docs/history/V5-PLAN.md)与[验收记录](docs/history/V5-CHECKLIST.md)。

## 开始使用

日常只需对 AI 说：**“保存到工作台”**。AI 根据当前作品自动选择任务和文件夹、保存配套资源并登记，最后告诉你放在哪里。也可以说“这版作为废稿保存到工作台”或“保存并归档”；普通“保存”默认保留草稿或已有状态。无需你提供目录或运行下面的命令。

以下命令供手动管理或排查时使用：

```powershell
bun run workbench -- new personal-home --title "个人主页探索"
# 将生成工具返回的实际本地文件路径填入 --source
bun run workbench -- add personal-home images/cover-v1.png --source "D:\实际输出目录\cover.png" --title "主页背景" --note "用途、生成提示及版本关系"
# HTML 直接写入 projects/personal-home/html/v1/index.html 后登记
bun run workbench -- add personal-home html/v1/index.html --title "主页方案一"
bun run workbench -- list
# list 只列 ID 和标题；维护时可用 list --details 读取完整登记
# 新生成作品首次登记时加 --discarded；已有作品按原状态保存
# 用 add 返回的真实产物 ID 替换 a-...（盲评逐件查，不打开工作室总览）
bun run workbench -- check personal-home a-...
bun run workbench -- status personal-home a-... selected
bun run workbench -- status personal-home project archived
bun run workbench:check # 全量维护时使用，不用于独立盲评
```

add、status 成功后无需重新生成页面，刷新应用即可看到最新清单。所有命令也可在任意目录通过 bun 加脚本绝对路径运行；源文件相对路径按当前终端目录解释。

「任务总览」显示状态分布、待落盘提醒、封面和版本、资源、快照计数。点击状态或有数量的待落盘指标即可筛选任务，也可用关键词和版本进一步缩小范围。任务页分别列出命名版本和历史快照，进入后可在图览和列表之间切换。图片、HTML 页面、页面配套文件和附件各有独立分组。点击资源标题可查看完整路径和说明。

在图览或列表中打开 JSON 可查看带行号的高亮源码。打开 SVG 可在图像与高亮源码之间切换。源码可复制，超过 512 KiB 时可使用弹层中的原文件入口。SVG 以图片方式渲染，依赖外部资源的内容可能显示不完整。

`status` 的四种状态：draft 草稿、selected 已选用、archived 已归档、discarded 废稿。任务和产物分别管理；归档任务不会隐藏或改写其中产物的状态。归档和废稿保留原路径，需要时恢复 draft。CLI 不提供删除命令。

## 文件结构与版本归组

projects/<任务ID>/ 下有 brief.md、manifest.json、images/、html/、attachments/，记录快照后还会出现 workflow.json。任务说明记录需求和当前选择；manifest 是产物索引，含状态、SHA-256 文件指纹和事件。不要直接覆盖已经确认的旧方案，使用 v1、v2 等明确命名。

工作流按已登记路径自动归组，不做数据迁移：

- 优先取最浅的版本目录段，如 `html/v1/`、`images/stickers-v2/`；
- 目录没有标记时，取文件名中最后一个 `vN`，如 `cover-v2.png`、`cover-v1.6.png`；
- 支持 `v1`、`v1.6`、`v2.1`，`v2.0` 归一为 `v2`，兼容 `TransparentGridV2.cs`；
- 无标记的产物进入「未分版」（base），排在版本轨道末尾；
- 目录标记与文件名标记冲突时按目录归组，并在应用内标记冲突。

版本按数字升序；默认选中最近有资源更新的版本。同一任务不同组件的 `v1` 只是命名轮次，不保证是单件作品的完整版本。版本页展示该组资源与**当前** brief；需要固定“当时”的内容时记录快照。

HTML 建议保存为 html/v1/index.html，配套 CSS、JS 和小图放在同一版本目录，用相对路径并逐个登记。Windows 版点击已登记 HTML 会在工作台内新开预览任务，由同一宿主中的独立 WebView2 直接加载，不弹系统窗口，也不用 iframe。打开仅由点击触发，重新启动不自动执行。CSP 沙箱允许脚本和本项目登记资源，不允许读取工作台 API、同源存储或原生命令。需要网络请求、后端或本地存储的原型用项目自己的服务入口。

附件详情中点击文件名，可在运行工作台服务的 Windows 电脑上请求资源管理器定位该文件。仅已登记、已落盘的文件可定位；其他操作系统暂不支持此功能。服务启动成功不代表资源管理器窗口一定已显示。

`add` 不加 --source 时登记现有文件；加 --source 时复制一个普通本地文件，目标存在即拒绝。同一路径再次 add 会刷新草稿指纹、保留 ID 和状态；已确认内容变更应另存新版本。`check` 检查登记遗漏、文件缺失和内容变动，不代替人工打开 HTML 检查布局、功能和引用。

## 快照工作流

在任务页使用「复制快照指令」或直接告诉本机 AI 要记录的任务。AI 核对资源后通过工作台快照接口把当前 brief 原文、任务标题/状态和全部资源的元数据与 SHA-256 追加写入 `workflow.json`：

- 只追加，不复制文件，不删除或覆盖历史；
- 记录前校验所有已保存文件存在且指纹与 manifest 一致，缺失或漂移时返回 409 并列出路径；
- 快照详情展示当时的 brief 与资源；文件后来被改动或删除时标记「当前文件已变化/缺失」，这是历史漂移提示，不是校验失败；
- 存量任务不会自动生成快照，需要固定当前内容时请让 AI 记录一次。

## 只有预览时

```powershell
bun run workbench -- add personal-home images/cover-v2.png --pending --note "工具仅返回预览，等待实际文件"
```

此时清单有记录，应用标为待落盘，不提供虚假文件链接，也不能标记已选用。取得文件后向同一路径 add --source 即可更新为已保存。工具是否能自动落盘取决于它是否提供实际文件；工作台命令本身不调用图片生成服务。

## 暂存与复用

inbox/ 保存尚未明确归属的文件，目前不在应用中建立索引，需主动归类。library/ 保存已确认可复用的素材包，连同来源说明一起复制进去；保留任务原件，包内使用相对引用。第一期没有自动提升或素材库检索命令。

## Git 与备份

任务说明、清单、workflow.json 及 HTML 默认可进入 Git。images/、attachments/、inbox/ 和 library/ 下的原始素材默认忽略；HTML 自带的小型资源可随页面入库，超大素材应改用独立存储策略。忽略不代表已备份，Git 克隆不会恢复这些文件。

指定工作区之外的全新目录，手动运行：

```powershell
bun run workbench -- backup --to "E:\RanxinBackups\workbench-2026-10-29"
```

该命令复制完整 workbench（含 Git 忽略素材），拒绝覆盖已有备份目录、工作区内部目标、符号链接、目录联接及 .env 类文件。请替换为实际存在的磁盘或挂载位置；当前仓库未预设备份目的地，也未配置自动备份。

恢复时将备份中的 workbench 放回一个完整仓库的同名目录，先保护已有文件，再运行 `bun run workbench:check`、启动应用并实际打开代表性 HTML 与快照。规则展示、CLI 和业务代码由仓库另行恢复；本备份不是整个仓库备份。复制过程中失败会保留不完整目标目录，排查后使用一个新目录重新备份，不把失败目录当作有效备份。

## 项目结构与验证

```
workbench/
  package.json          # Bun 单包项目：依赖与脚本集中在此
  scripts/              # dev.mjs 开发，desktop.mjs 构建，manage.ts 本机 AI 管理
  src-tauri/            # Windows 原生壳源码
  workbench.exe         # 正式宿主，不入 Git
  .local/desktop.json   # 可选的本机内容选择，不入 Git
  server/               # node:http + TypeScript，API 与静态托管
  web/                  # Vue 3 + Vite + Tailwind
  projects/ inbox/ library/
```

`web/`、`server/` 只保留各自的脚本入口，依赖统一安装在根目录。常用检查：

```powershell
cd workbench
bun run check    # Biome + vue-tsc + 服务端 tsc
bun test         # 版本归组、快照、API、Markdown
bun run build
```

CLI 测试在仓库根目录运行 `bun run workbench:test`，完整性检查运行 `bun run workbench:check`。管理工具仅依赖内置 `node:*` 兼容模块，由 Bun 直接运行；应用不接触生产数据库或凭证。自动登记规则见 [AGENTS.md](AGENTS.md)，流程图见 [规则展示](http://127.0.0.1:4320/rules/workbench-local)。

## 本机数据

本机文件集中在 `workbench/.local/`，Git 忽略整个目录。备份时优先保存 workspace 下的任务基线、登记审计和 archive 下的技能发布包、HTML 导出包。archify 保存分析工具与报告，可通过根命令重新安装和扫描。创作项目仍在 projects 下。

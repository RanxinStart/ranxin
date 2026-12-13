# 引擎插件 API（Engine Plugin API）v1

> 本文档定义 YouGuan 如何通过外部插件扩展「非 RPG Maker MV/MZ」引擎的支持。
> 所有涉及 `plugins/**` 与 `src-tauri/src/tools/engine_plugin/**` 的改动**必须**遵守本文档。

---

## 1. 为什么是插件，而不是把引擎写进主程序

MV/MZ 的能力是**前端**实现的（`GameItemStart.ts` 改 `index.html` + `cirno-mod.js` 起 HTTP 服务）。
再加一个引擎就要再写一遍生命周期、备份、还原、错误处理 —— 三五个引擎之后主程序会被引擎细节淹没。

因此把边界划在**「谁知道这个引擎」**和**「谁有权动这个游戏」**之间：

| | 插件 | 宿主 |
|---|---|---|
| 认识引擎 | ✅ 探测、解包、取词、回写的数据变换 | ❌ 完全不知道 RGSS / TJS / Wolf 是什么 |
| 动游戏 | ❌ 只能读游戏目录、只写宿主给的工作目录 | ✅ 进程、文件落盘、备份、回滚、超时、崩溃隔离 |
| 出错 | 返回结构化错误码 | 隔离故障、向上报可读原因 |

**结果是：新增一个引擎不需要改主程序任何一行代码**，只需要在 `plugins/` 下加一个目录。

---

## 2. 目录与发现顺序

```
plugins/
  sdk/                  # 契约（Rust crate），宿主与插件共用，改这里等于改协议
  vxace/                # 一个插件 = 一个目录
    plugin.json         # 清单
    Cargo.toml
    src/main.rs
```

宿主按以下顺序扫描**插件根目录**，同一 `id` 先到先得，重复项写入 `rejected`：

1. 环境变量 `YOUGUAN_PLUGIN_DIRS`（`;` 分隔，调试用）
2. `<appData>/YouGuan/plugins`（用户安装的插件）
3. `<exe 所在目录>/plugins`
4. `<cwd>/plugins` 与 `<cwd>/../plugins`（开发期，`src-tauri` 的上级就是仓库根）

插件入口解析：先按 `entry.path` 找，找不到再依次试 `<plugin>/target/release/<文件名>` 与 `<plugin>/target/debug/<文件名>`。
所以开发期 `cargo build`（debug）即可被加载，不必编 release。

---

## 3. 清单 `plugin.json`

```json
{
  "id": "vxace",
  "name": "RPG Maker VX Ace",
  "version": "0.4.0",
  "apiVersion": 1,
  "description": "…",
  "engines": ["rpgmaker-vxace", "rpgmaker-vx", "rpgmaker-xp"],
  "capabilities": ["probe", "unpack", "collect", "apply"],
  "provides": ["engine.probe", "archive.unpack", "translate.file"],
  "channel": "process",
  "lifecycle": "manual",
  "entry": { "kind": "exe", "path": "target/release/youguan-plugin-vxace.exe" }
}
```

| 字段 | 说明 |
|---|---|
| `id` | 唯一标识，小写短横线。同 id 只加载一次（先到先得，重复项记入 rejected） |
| `apiVersion` | **必须**等于 `plugins/sdk` 的 `API_VERSION`，否则拒绝加载 |
| `engines` | 该插件覆盖的引擎标识，用于 UI 分组 |
| `capabilities` | 声明实现的 **RPC 方法**。**宿主只允许调用这里列出的能力**（能力门禁） |
| `provides` | 声明对外的 **用户能力**（见 §3.1）。留空时宿主按 `capabilities` 推导 |
| `channel` | 能力通道：`process`（默认，插件进程 RPC）/ `live`（游戏内运行时通道，见 §3.1） |
| `lifecycle` | 补丁归谁管：`manual`（默认，用户手动安装）/ `managed`（宿主启动前装、退出后还原，见 §3.7） |
| `entry.kind` | 目前只支持 `exe` |

`capabilities` 是安全边界，不是装饰：未声明的能力调用会被宿主直接拒绝，插件端的 `UNKNOWN_METHOD` 只是第二道防线。

### 3.1 `provides`：面向用户的能力

两层要分开看：

- `capabilities` = 插件**怎么实现**（`collect` / `apply` 这些 RPC 方法名）
- `provides` = 这个引擎**能做什么**（UI 用来决定入口亮不亮）

| 能力 id | 含义 | 对应 RPC |
|---|---|---|
| `engine.probe` | 识别引擎 | `probe` |
| `archive.unpack` | 解包归档资源 | `unpack` |
| `translate.file` | 文件翻译（取词 → 导入译文 → 生成补丁） | `collect` + `apply` |
| `translate.live` | 实时翻译（注入运行中的游戏） | 运行时通道的 `/translate/*` |
| `editor.dashboard` | 仪表盘 | `/game/*` |
| `editor.actors` / `editor.items` / `editor.maps` | 角色 / 物品 / 地图 | `/game/*` |
| `editor.variables` / `editor.switches` / `editor.events` | 变量 / 开关 / 事件 | `/game/*` |
| `editor.console` / `editor.shortcuts` | 控制台 / 快捷键 | `/game/*` |

**`cirno-js` 是能力最全的基准插件**，覆盖 MV/MZ：

```json
{
  "id": "cirno-js",
  "capabilities": ["probe"],
  "channel": "live",
  "provides": ["engine.probe", "translate.live",
               "editor.dashboard", "editor.actors", "editor.items", "editor.maps",
               "editor.variables", "editor.switches", "editor.events",
               "editor.console", "editor.shortcuts"]
}
```

要点：

- 它和其它插件**完全同权**：放在 `plugins/cirnojs/`，走同一套发现、探测、能力表、
  被拒记录；没有 id 保留，也没有宿主里的硬编码分支。
- `capabilities` 只有 `probe`：识别工程结构由插件进程做。
  `translate.live` 与 `editor.*` 由游戏内运行时通道执行（注入 `www/cirno-mod.js`
  后起 HTTP 服务），所以 `engine_plugin_invoke` 对非 `probe`/`hello` 的方法会返回
  「能力由游戏内运行时通道提供，不走插件 RPC」——任何 `channel = live` 的插件都走这条说明。
- 没有声明 `translate.file` / `archive.unpack`：MV/MZ 的翻译走运行时，
  文件翻译是给没有运行时通道的引擎准备的**另一条路**；MV/MZ 也没有要解包的归档。
  所以能力目录里这两项对它是「不可用」，这是如实描述，不是缺失。

> **为什么不是"内置"**：早期 `cirno-js` 在宿主 Rust 里硬编码成 `builtin: true`，
> 导致 UI 要判断"谁是内置"、id 要保留、探测要单独前置。现在这些都去掉了：
> 插件只声明「能力是什么」和「能力由谁执行」（`channel`），宿主一视同仁。

### 3.2 `engine_resolve`：谁负责这个游戏

UI 只调这一个命令，就能同时拿到「引擎是谁」和「能做什么」：

```json
// 请求
{ "gameDir": "E:/Games/Demo" }

// 响应（命中）
{
  "matched": true,
  "engineId": "rpgmaker-vxace",
  "displayName": "RPG Maker VX Ace",
  "variant": "rgssad-v3",
  "confidence": 0.95,
  "evidence": ["Game.ini 存在", "Library=System\\RGSS300.dll", "…"],
  "provider": { "id": "vxace", "name": "…", "version": "0.4.0",
                "channel": "process", "provides": ["engine.probe", "…"] },
  "reports": [ /* 每个插件的 MATCH/MISS 明细，排查用 */ ]
}
```

未命中时 `matched: false` + `reason` + `reports`，前端应把所有依赖游戏数据的入口置灰。

> 游戏详情页「游戏信息」里的**引擎**属性也走这条命令：显示的就是这里命中的
> `displayName`，悬停可看 `evidence`。属性面板不手填引擎名，也不维护第二套判断——
> 详情页写「Unity」和应用架构页认的「Unity」必须是同一个结论。

**目录从哪来**（前端 `useEngineContext` 的优先级）：

1. 实时连接：`cirno_get_game_path` 能拿到，就一定走运行时通道
2. 引擎页手动选择
3. 最近启动的游戏目录（`GameItemStart` 启动时写入 `youguan.lastLaunch.v1`）

> 第 3 条是为了"用户无感"：从游戏库启动一个 VX Ace 游戏后打开编辑器，
> 不需要再手动选目录，页签该亮的亮、该灰的灰。

### 3.3 前端门禁规则

- 每个页签声明 `features: string[]`，**任一满足**即可用；空数组 = 永远可用
- 解析完成前**不禁用**（避免打开页面先灰一下再亮）
- 禁用时置灰 + `title` 写明原因：`当前引擎（RPG Maker VX Ace）不支持「地图」`
- 当前页被禁用（换了引擎）自动落到可用的页
- 翻译统一入口：有 `translate.live` 的引擎用实时 UI；只有 `translate.file` 的引擎，
  「翻译」页内嵌插件流程（取词/导入/生成补丁），用户不需要知道背后是谁。
  判据是能力，不是"谁是内置插件"

### 3.5 `install_plan`：通用安装契约

`apply` 返回的 `plan` 直接交给宿主的 `engine_plugin_install_plan(gameDir, plan)`：

```json
{
  "copy": [
    { "from": "<工作目录>/Game.rgss3a", "to": "Game.rgss3a" },
    { "from": "<工作目录>/Cirno.trs.txt", "to": "Data/Cirno.trs.txt" }
  ],
  "ini": null,
  "restore": ["用备份恢复游戏归档", "删除 Data/Cirno.trs.txt"],
  "assumption": "写明未在运行时验证的前提",
  "pluginId": "vxace"
}
```

> RGSS 的补丁不再改 `Game.ini`：`Scripts=` 只做存在性检查，运行时固定读归档里的
> `Data/Scripts.rvdata2`（实测结论见 §3.6）。脚本随归档一起替换。

- `ini` 可为 `null`（多数非 RGSS 引擎不改 ini）
- `to` 只能是游戏目录内的相对路径；`from` 不能位于游戏目录内
- 目标文件已存在 → 宿主按字节备份到 `<basename>.youguan.bak`，写进清单 `replaced`
- 还原顺序：先恢复被覆盖文件 → 删新增文件 → 恢复/删除 ini 备份 → 删清单
- 清单（`.youguan-install.json`）**最先写**，任何一步中断都能还原
- `assumption` 必须诚实写明该引擎的硬假设，UI 在安装确认框里原文展示

旧的 RGSS 专用 `engine_plugin_install` 保留兼容；新插件一律走 `install_plan`。

### 3.6 RGSS 运行时文件桥（vxace）

VX Ace 的 `editor.*` 能力来自注入游戏归档的一段 Ruby 桥。它不是 HTTP：
RGSS3 内嵌的 Ruby 没有可用的 socket 栈。

**通信**（`<game>/.youguan/`，行协议，双方各读写一个文件）：

```text
req.txt   宿主 → 游戏：id= / method= / path= / <body>
resp.txt  游戏 → 宿主：id= / ok=1|0 / <JSON>
```

游戏侧由 `Graphics.update` 的 alias 驱动，每 6 帧检查一次 `req.txt`，无后台线程。

**注入**（`bridge` RPC → `install_plan`）：

1. 从归档解出 `Data/Scripts.rvdata2`
2. 在 `Main` **之前**插入 `YouGuan Bridge` 段，用 `scripts.rs` 重新编码（编码标记不变）
3. 归档 v3 原地替换：复制归档 → 尾部追加加密的新脚本 → 只改该条目的 `offset/size/key`
4. 宿主备份并覆盖归档；清单可一键还原

**实测结论（2026-11-25，RGSS3 / Eternal Senia v1.58）**：

- `Game.ini` 的 `Scripts=` **只做存在性检查**：指向不存在的文件会弹「脚本的读入失败」，
  指向磁盘上的新文件却仍从归档读原脚本 —— **把脚本放磁盘上不会执行**。
- 脚本段追加在 `Main` 之后不会执行（`rgss_main` 立即进入主循环）；必须插到 `Main` 之前。
- `SceneManager.update` 的 alias 在 VX Ace 上未生效；`Graphics.update` 的 alias 可用。
- `$0` 在 RGSS 里是 `false`，游戏根目录只能用 `Dir.pwd`。

**宿主代理**：前端 9 个页签仍请求 `127.0.0.1:9223`。`game_channel_connect` 在 9223
起一个只监听回环的迷你 HTTP 服务，把请求翻成文件桥，因此 `cirno_*` 命令与页签零改动。
端口被占用时自动向后找。

**自动连接**（`game_channel_probe`）：编辑器页打开后每 2 秒探一次 `/ping`，
超时只有 600ms，探测本身不启动代理、不改连接状态。通道活着才调 `connect`。

这条探测是为了绕开两个坑，实测都踩过：

- 直接连的正式请求等 5 秒；游戏没启动时每次都要等满，界面上就是永远的「连接中」。
- 编辑器页在 `keep-alive` 里，切走时在途请求没人接结果。回到页面时状态还停在
  `connecting`，而旧的判断是「不是 disconnected 就不重试」—— 于是彻底卡死。
  现在每次激活都会 `resetConnection()`（换连接代号，旧结果作废）再重新探测。

**能力边界**：

| 已实现 | 未实现 |
|---|---|
| `/ping`、`/system`、`/actors`（技能/装备/状态）、`/items`、`/data/*`、`/variables`、`/switches`、`/maps`（列表）、`/player`、`/gold`、`/events/common` | 地图网格（`/maps/{id}/grid`，需解析 RM 的 Table）、`/events/current`、控制台、快捷键 |

变量/开关的写入只改运行时对象，不写存档，关闭游戏即丢。

### 3.7 启动生命周期：detect → prepare → attach → detach

游戏启动不是「调一个命令」，而是四个阶段。**每个阶段都可以缺席**，插件用能力声明参与：

| 阶段 | 宿主 | 插件 | 缺席时 |
|---|---|---|---|
| detect | `engine_resolve` | `probe` | 认不出 → 编辑器入口全灰 |
| prepare | `game_session_prepare`：调插件 → `install_plan` → 清理旧残留 | `prepare` → `{plan}` | 跳过，游戏照常启动 |
| attach | `game_channel_probe` / `game_channel_connect`：按清单 `pluginId` 查 `channel`，live 直连游戏内 HTTP，process 起文件桥代理 | 无（清单声明 `channel`） | 编辑器显示未连接 |
| detach | `game_session_detach`：按安装清单还原 | 无（清单自带还原信息） | 目录保持原样 |

**`lifecycle` 决定谁是补丁的主人**：

- `managed` —— 宿主启动前自动 `prepare`、退出后自动还原。MV/MZ 只是在 index.html 里加一行 script，适合托管。
- `manual`（默认）—— 补丁由用户显式安装（详情页「启用编辑器」），宿主不碰。VX Ace 要替换几十 MB 归档，必须用户点头。

默认偏保守：插件写错字段时宁可让用户手动装，也不要在启动时悄悄改游戏文件。

**`prepare` 请求 / 返回**：

```json
// 请求
{ "gameDir": "…", "outDir": "<游戏目录外的工作目录>",
  "assets": { "cirno-mod.js": "<脚本内容>" } }

// 返回
{
  "mode": "www | deployed",
  "plan": {
    "copy": [
      { "from": "<outDir>/cirno-mod.js", "to": "www/cirno-mod.js" },
      { "from": "<outDir>/index.patched.html", "to": "www/index.html" }
    ],
    "ini": null,
    "cleanup": ["www/index.html.cirno.bak"],
    "backupSources": [{ "to": "www/index.html", "from": "www/index.html.cirno.bak" }],
    "restore": ["用备份恢复 index.html", "删除 www/cirno-mod.js"]
  }
}
```

- `assets`：**内容由调用方给、位置由插件定**。注入脚本是前端与实时翻译共用的同一份，
  不能复制一份进插件，否则两份会漂移。
- `cleanup`：安装**成功之后**才删的旧残留，装失败不能连原件一起弄丢。
- `backupSources`：覆盖已有文件时，备份内容从哪个文件读。迁移旧注入时必须写 ——
  旧机制下 `index.html` 已经是注入版、原件在 `.cirno.bak`，不指定就会把注入版
  当成原件备份，还原永远回不到干净状态。
- `managedByHost` 由宿主注入，插件不用写；退出时据此决定要不要自动还原。

**为什么通道类型取安装清单、而不是每次探测引擎**：`game_channel_probe` 每 2 秒被调一次，
重新探测要 spawn 9 个插件进程，成本完全不成比例。清单在安装时就写了 `pluginId`，
查一次目录即可。旧版手动安装的清单没有 `pluginId`，这时才回落到一次 `engine_resolve`。

**前端只问两件事**：`probe`（活着吗）和 `connect`（连上吗）。通道类型、`www` 还是根目录、
注入标记长什么样，都不该出现在前端 —— `isLiveChannel` 那套分支就是「连接中卡死」的根源。

### 3.4 应用架构页（开发可视化）

侧边栏「应用架构」把解析链路拆成五层，每层单独成卡：`扫描目录 → 引擎识别 → 提供者 → 能力路由 → 插件清单`。
数据与页签门禁共用同一个 `useEngineContext`，所以这里看到的「不可用」和编辑器里灰掉的入口是同一份判断。

游戏详情页启动器栏的「插件」入口会先把当前游戏目录写进上下文，再打开 `/architecture`；
用户不需要先去编辑器里选目录。编辑器内不再有独立的「引擎」页签，翻译流程仍内嵌在「翻译」页。

---

## 4. 传输协议

**NDJSON over stdio**：一行一个 JSON 对象，`stdin` 收请求，`stdout` 回响应，`stderr` 只放日志。

**一次调用 = 一个进程。** 宿主写入一行请求后关闭 `stdin`，插件读完即退出。
这样插件崩溃不会污染宿主，也没有残留状态需要清理。启动成本 5~20ms，对这个场景可忽略。

请求（宿主 → 插件）：

```json
{"id":1,"method":"probe","params":{"gameDir":"D:/Games/Demo"}}
```

成功响应：

```json
{"id":1,"result":{...}}
```

失败响应（**必须**带机器可读的 `code`）：

```json
{"id":1,"error":{"code":"UNSUPPORTED_VARIANT","message":"归档为 Fux2Pack 自定义加壳包","detail":{"magic":"Fux2Pack"}}}
```

单向通知（插件 → 宿主，无 `id`，宿主不回应）：

```json
{"method":"progress","params":{"stage":"unpack","done":400,"total":1749}}
```

宿主读到 `id` 匹配的响应即结束读取，其余行忽略；`stdout` 上的非 JSON 内容被丢弃（不影响结果）。

---

## 5. 能力

### 5.1 `probe`

```json
{ "gameDir": "…" }
```

返回 `ProbeResult`：

| 字段 | 说明 |
|---|---|
| `matched` | 是否识别为本插件支持的引擎 |
| `engineId` | 引擎标识 |
| `displayName` | 展示名 |
| `confidence` | 0.0–1.0，用于多插件竞争时排序 |
| `evidence` | 判定依据，逐条可读（「Game.ini 含 Scripts=」这种），**必须**给，用户要能理解为什么命中 |
| `variant` | 细分变体：`rgssad-v3` / `fux2pack` / `loose-scripts` … |
| `reason` | `matched=false` 或能力受限时的原因 |

**注意**：`matched=true` 与「能处理」是两件事。引擎识别成功但归档形态不支持时，应当
`matched=true` + `variant="fux2pack"` + `reason` 说明，而不是谎报 `matched=false`。

### 5.2 `unpack`

```json
{ "gameDir": "…", "outDir": "…", "filter": "Data/", "limit": 0 }
```

返回 `UnpackResult`：`variant / total / written / skipped[] / entries[]`。

**安全护栏**：`outDir` 不得位于 `gameDir` 内，插件必须拒绝（防污染游戏目录）。
`filter` 为路径子串匹配，`limit=0` 表示不限。

### 5.3 `collect`

```json
{ "gameDir": "…", "mode": "all", "outDir": "…", "limit": 0,
  "includeSystemNames": false, "includeTexts": false }
```

`mode` 四种：

- `scripts` —— 解 `Data/Scripts.rvdata2`，返回脚本段清单（`id` / `name` / `bytes` / `lines`）。
  传了 `outDir` 会把每段 zlib 解压后的 `.rb` 写到 `outDir/Scripts/`。用途是确认 Marshal 结构
- `events` —— 只抽事件正文：`CommonEvents` / `Troops` / `Map*.rvdata2`
- `database` —— 只抽数据表：`Actors` / `Classes` / `Skills` / `Items` / `Weapons` / `Armors` /
  `Enemies` / `States` / `Troops` / `CommonEvents` / `MapInfos` / `System`
- `all`（默认）—— 两者都抽

传了 `outDir` 会写 `outDir/collected.jsonl`（一行一条 `{key, code, field, source}`）。

事件通道取词口径（与 MTool 的 RGSS 通道一致）：

| 指令码 | 含义 | 处理 |
|---|---|---|
| 401 | 显示文章 | **连续同码合并**成一段，`\n` 连接 |
| 405 | 滚动文字 | 同上，但不与 401 合并（是两个不同窗口） |
| 102 | 显示选项 | 取选项数组的每一项 |
| 320 / 322 / 323 | 改名字 / 昵称 / 简介 | 取 `parameters[1]` |

数据表通道按 **`RPG::` 类名白名单**取字段，**不做通用遍历**：

| 类 | 字段 |
|---|---|
| `RPG::Actor` | `name` / `nickname` / `profile` |
| `RPG::Class` / `Enemy` / `Troop` / `CommonEvent` / `MapInfo` | `name` |
| `RPG::Skill` | `name` / `description` / `message1` / `message2` |
| `RPG::Item` / `Weapon` / `Armor` | `name` / `description` |
| `RPG::State` | `name` / `message1..4` |
| `RPG::System` | `game_title` / `currency_unit` / `elements` / `skill_types` / `weapon_types` / `armor_types` / `terms.*` |

变量名与开关名默认**不收**（与 MV/MZ 通道一致：那是开发者内部命名），需要时传
`includeSystemNames: true`。

**为什么不通用遍历**：插件往 `@note` 里塞的序列化结构没有上限，通用遍历会把编辑器配置
和插件参数当成玩家可见文本，结果是"取了两万条、一半不该翻"。按类名白名单宁可漏、不可脏。

`@terms` 有**两副面孔**，都得认：多数工程是 Hash（key 为 Symbol），VX Ace 手册式工程是
`RPG::System::Terms` **对象**。只判 Hash 时术语表一条都取不到（实测踩过）。

**保留原始控制码**（`\c[6]`、`\n` 等），这一层不做归一化 —— key 规范属于翻译层。
返回：`{ mode, files, filesTotal, total, unique, byCode, byField, byFile, output, failed, sample, texts }`。
数据表条目的 `code` 恒为 0，靠 `field` 区分（`name` / `description` / `terms.basic` …）。

`includeTexts: true` 时额外返回 `texts` —— **去重后的原文清单**（保持首次出现顺序）。
UI 用它当「游戏侧 key 集合」算翻译命中率。默认 `false`：实测大工程去重后 6 万条以上，
CLI 调用不该每次都背几 MB 回来。

`limit > 0` 时在**取满 N 条后截断**。注意截断发生在统计之前，所以 `texts` 也只含前 N 条 ——
测命中率别加 `limit`。

### 5.4 `apply`

```json
{ "gameDir": "…", "outDir": "…", "trsPath": "…json", "entries": {}, "fontName": ["Microsoft YaHei"] }
```

`trsPath` 与 `entries` 二选一（都是扁平 `{"原文": "译文"}`）。产出三个文件到 `outDir`，
**绝不写 `gameDir`**：

| 文件 | 内容 |
|---|---|
| `Cirno.rvdata2` | 原 `Scripts.rvdata2` 全部段（**逐字节保留**）+ 追加一段 `CirnoTRS` 加载器 |
| `Cirno.trs.txt` | 翻译表，每行 `<转义原文>\t<转义译文>`；首行 `#!font=` 是字体指令 |
| `Cirno_loader.rb` | 加载器源码副本，仅供人工审阅，游戏侧不读 |

**为什么是"追加"而不是"替换"**：`Scripts=` 重定向后引擎只加载这一个文件，所以它必须
包含全部原脚本；加载器放最后一段，才能在所有类定义完之后打钩子。

**加载器做的三件事**（`plugins/vxace/src/loader.rb`，纯 ASCII）。
三个钩点都是拿真实脚本核对出来的，不是按记忆写的：

1. **`Game_Message#all_text`** —— 整页消息。实测 `012_Game_Message.rb:98`：
   `@texts.inject("") {|r, text| r += text + "\n" }`，**每行后都带 `\n`（含末尾）**，
   所以查表前剥掉、命中后再补回。调用点是 `082_Window_Message.rb:209` 的
   `convert_escape_characters($game_message.all_text)`，在转义处理**之前**替换，控制码才对得上
2. **`Bitmap#draw_text`** —— 整句绘制。实测 `052_Window_Base.rb:195` 的
   `draw_text(*args)` 就是 `contents.draw_text(*args)`，所以道具名、角色名、金钱、计时器
   这类整句都收敛到这里。消息逐字绘制时单字查不到，原样放行
3. **`Window_Base#draw_text_ex`** —— 带控制码的整段文本。它内部先
   `convert_escape_characters` 再逐字 `draw_text`，**所以第 2 条钩子永远看不到整句**。
   实测 `Window_Help` / `Window_Status` / `Window_ChoiceList` / `Window_ScrollText` /
   `Window_BattleLog` / `Scene_Debug` / 图库等 8+ 处走这条 —— 不补这个钩子，
   帮助文本、状态说明、**选项文本**全都翻不出来（早期版本就漏在这里）

> **`Bitmap#draw_text` 有两种调用形式**：`draw_text(x, y, w, h, text, align = 0)` 和
> `draw_text(rect, text, align = 0)`。这个游戏自己的 `Window_Command` / `ItemList` /
> `SkillList` / `ShopBuy` / `Sprite_Timer` 用的都是 rect 形式。按 6 个形参写死会直接
> `ArgumentError`，**菜单一刷新就崩**。所以两个钩子都用 `*args` 取参，按参数个数判断
> 字符串在第几位（≥5 → `args[4]`，否则 `args[1]`）。

另有热重载：每 2 秒比对一次文件戳，改译文不必重启游戏（`File.mtime` 在 RGSS 里不保证存在，
没有就退回按长度比对）。

#### 字体：默认一个字节都不动

VX Ace 自带字体缺简体字形，直觉上应该替换成中文字体。但实测
`006_BattleManager.rb:379` 里游戏自己写了：

```ruby
Font.default_name = (["MINGLAN"])
Font.default_size = 18
```

覆盖它等于把汉化组配好的字体和字号改掉，`187_メッセージエフェクト.rb` 这类插件还会
跟着 `Font.default_name` 走。所以 **`fontName` 默认不传 = 不改**；
「日文原版 + 自己翻中文」出现方块字时才显式传，返回值里的 `fontSuggestion` 给了建议值。

**为什么加载器必须纯 ASCII**：Ruby 1.9 在没有 magic comment 时按 US-ASCII 解析源码，
任何一处非 ASCII 字节都会让整段脚本 `SyntaxError`，游戏直接起不来。连注释都用英文。

**自校验**：写完立刻用同一个读取器把产物解回来，段数 / 末段名 / 加载器解压结果三项必须一致，
不一致按失败返回，不落盘。

**过滤**（写进游戏前必做）：空值、与原文相同、超长（> 4000 字符）、乱码占比 > 2%
（CJK 扩展 A 或私用区）一律剔除并计数。这不是洁癖 —— MTool 的 `trsNdata.json` 实测
**79.9%** 的译文带 CJK 扩展 A 乱码，直接写回就是满屏方块。

#### 溢出不拦截，只提醒

RM 的消息窗口按**像素宽**换行，行数一多就滚出对话框底部。没有字体度量就推不出精确行数，
所以只做保守估计，**绝不截断**（截断等于静默丢译文）：

- 宽度近似：CJK / 全角算 2 列，其余算 1 列
- 同时满足「译文宽度 ≥ `overflowMinWidth`（默认 40 列）」和
  「译文宽度 > 原文宽度 × `overflowRatio`（默认 1.8）」才标记

返回 `overflow: { flagged, minWidth, ratio, samples: [{key, originalWidth, translatedWidth}] }`
（样例最多 10 条）。两个阈值都能从参数覆盖，但正常用默认值就好。

#### 安装与还原（宿主侧）

插件只产出字节，**动游戏目录的只有宿主**：
`engine_plugin_install` / `engine_plugin_restore` / `engine_plugin_install_state`（`install.rs`）。

| 步骤 | 动作 |
|---|---|
| 1 | 写 `.youguan-install.json`（**先写**，作为"我动过这个目录"的凭据，之后任何中断都可还原） |
| 2 | 复制 `Data/Cirno.rvdata2`、`Data/Cirno.trs.txt` |
| 3 | 备份 `Game.ini` → `Game.ini.youguan.bak`（原始字节） |
| 4 | 改 `Scripts=Data\Cirno.rvdata2`，**其余字节一个不动**（ini 可能是 ANSI/Shift-JIS） |

还原：备份覆盖回 `Game.ini` → 删两个数据文件 → 删备份与清单。**逐字节回到原状**，
重复还原返回 `restored: false` 而不报错。归档与 `Data/*.rvdata2` 原件从未被改动。

安装前还有三道校验，**都在写任何东西之前**：

| 校验 | 挡住什么 |
|---|---|
| 工件以 `04 08` 开头且含 `CirnoTRS` 指纹 | 误传 `Map001.rvdata2` 之类的文件，等游戏起不来才发现 |
| 目标文件不存在（`Data/Cirno.rvdata2` / `Cirno.trs.txt`） | 上次没清干净、或别的工具留下的同名文件 |
| 还原只允许删**白名单里的两个文件** | 清单是磁盘上的 JSON，可能被改；早期实现"Data/ 下就放行"，被改成 `Data/Scripts.rvdata2` 点还原就会删掉游戏原脚本 |

**唯一未在运行时验证的前提**：RGSS 在归档里找不到 `Scripts=` 指向的路径时，会回落到磁盘文件。
这个假设决定整个方案是否成立，`apply` 的返回里也带着这句提醒（`plan.assumption`）。

---

## 6. 错误码

| code | 含义 |
|---|---|
| `UNSUPPORTED_VARIANT` | 格式不认识（自定义加壳包等） |
| `INVALID_FORMAT` | 是预期类型但内容非法 |
| `IO` | 文件系统错误 |
| `BAD_PARAMS` | 参数缺失/非法 |
| `UNKNOWN_METHOD` | 未实现的能力 |
| `NOT_IMPLEMENTED` | 已声明但尚未实现 |

宿主把错误统一格式化为 `[CODE] message` 抛给前端。

---

## 7. 安全契约（不可违反）

1. **[NEVER]** 插件**禁止**写 `gameDir` 内任何文件，只能写宿主传入的 `outDir`
2. **[ALWAYS]** 归档内路径必须净化：拒绝绝对路径、`..`、盘符、控制字符（见 `rgssad::sanitize`）
3. **[ALWAYS]** 宿主对插件返回的每条路径**再校验一次**，不信任插件
4. **[ALWAYS]** 任何要写进 `gameDir` 的动作由宿主执行：先写 `.youguan-install.json` 清单，
   再备份 `Game.ini` → `Game.ini.youguan.bak`，还原必须逐字节回到原状
5. **[ALWAYS]** 调用必须带超时（默认 120s，探测 20s），超时即杀进程
6. **[NEVER]** 插件禁止联网、禁止加载外部 DLL、禁止提权
7. **[ALWAYS]** 宿主删除文件必须走白名单（只认自己装的那几个），不信任清单里的路径

---

## 8. 新增一个引擎插件

1. `cp -r plugins/vxace plugins/<id>`，改 `Cargo.toml` 的 `name` / `bin name`
   （只做识别、暂不翻译时照 `plugins/unity` 起步更小：一个 `probe` + 一份能力表）
2. 改 `plugin.json` 的 `id` / `name` / `engines` / `capabilities`
3. 实现 `probe`（这是最低要求，先让引擎能被认出来）
4. 按需实现 `unpack` / `collect` / `apply`，未实现的返回 `NOT_IMPLEMENTED`
5. `cd plugins/<id> && cargo build`
6. 加测试：至少覆盖 `hello` / `probe` 命中与不命中 / 未声明能力报错
7. 在本文档 §9 登记插件状态

**不需要**改 `src-tauri` 任何代码。

---

## 9. 现有插件

| 插件 | 引擎 | 能力 | 验证情况 |
|---|---|---|---|
| `cirno-js` | MV / MZ | `probe`（`channel: live`）；provides = 全部 `editor.*` + `translate.live` + `engine.probe` | 本机 MZ 部署版样本命中；`www/index.html` + `js/rpg_core.js` 的 MV 结构、只有 index.html 的低置信度回落均有单测（9 个）；实际读写走 `/game/*`、`/translate/*` |
| `vxace` | RGSS3 / RGSS2 / RGSS1（VX Ace / VX / XP） | `probe`、`unpack`、`collect`、`apply`、`bridge`；provides 含 `editor.dashboard/actors/items/variables/switches` | 15 个归档：13 个解包成功，2 个 `Fux2Pack` 明确拒绝；取词最大 792 文件 / 63,408 条 / 3.2 秒零失败；**文件桥在真实 RGSS3 游戏上跑通**（`/ping`、`/system` 中文标题、`/actors`；878 条目归档替换后条目数不变）；地图网格/控制台/快捷键未实现 |
| `krkr` | KiriKiri 2 / Z（XP3） | `probe`、`unpack`、`collect`、`apply` | 3 个真实样本探测命中；2880 条目解包，zlib 图片解压字节数吻合；KAG 正文取词实测；28 单测 |
| `rm2k` | RPG Maker 2000 / 2003 | 同上 | 无真实样本，合成 LDB/LMU 夹具 26 单测；长度前缀回写+上层调整有单测，未真机验证 |
| `wolf` | Wolf RPG Editor | 同上 | 1 个真实 `Data/*.wolf` 目录探测命中；DXArchive 加密不解析，返回 `UNSUPPORTED_VARIANT`；23 单测 |
| `srpg` | SRPG Studio | 同上 | 无真实样本，26 单测；`.db` 二进制布局未知时明确拒绝，不猜偏移 |
| `bakin` | RPG Developer Bakin | 同上 | 无真实样本，23 单测；`*.agtb` 二进制不解析，只处理文本/JSON 资源 |
| `renpy` | Ren'Py | 同上 | 无真实样本，22 单测；`.rpyc` 不支持回写，RPA-3.0 索引仅解析 marshal 子集 |
| `unity` | Unity | 仅 `probe`；provides 只有 `engine.probe` | 9 单测 + 3 个真实样本：64 位 IL2CPP（0.98）与 32 位 Mono（0.95）均命中，同机 MZ 包不误判；判据为 `UnityCrashHandler64/32.exe`、`UnityPlayer.dll`、`*_Data/globalgamemanagers`、`GameAssembly.dll`；**无解包 / 取词 / 回写**，翻译与编辑器入口按能力门禁置灰 |

**已知边界：**

- `Fux2Pack` 自定义加壳包不支持（魔数不是 `RGSSAD`），返回 `UNSUPPORTED_VARIANT`
- 少数条目名是 **GBK 编码**（实测为 `Data\CHSConfig\*` 这类汉化插件配置），非 UTF-8 会被跳过并记入 `skipped`，不影响其余条目
- RGSSAD **v2**（`.rgss2a`）按 v1 算法实现，**未在真实样本上实测**（库中无此格式）
- `apply` 的运行时前提（**归档里没有该路径时 RGSS 会回落到磁盘文件**）**未在真机验证**。
  这是整个方案唯一的硬假设；首次使用建议在游戏副本上试一次
- 加载器是 Ruby 源码，本机**没有 Ruby 解释器**，只做了静态审查（纯 ASCII、保守语法、
  无 2.x 特性），**未做语法校验**；万一写错，游戏启动时会弹 `SyntaxError`，还原即恢复
- `Fux2Pack` 加壳的游戏无法 `apply`（归档打不开），但 `probe` 会明确报告变体
- 取词覆盖事件正文 + 数据表白名单；`@note` 与插件自定义结构**故意不收**（那是配置，不是正文）
- 用户库里的游戏**基本都是已汉化版**，所以取到的多是中国译文而非日文原文；
  这决定了它的主要用途是「校对 / 替换现有译文」而不是「初次翻译」

**已验证的实测结论**（2026-11-24）：

- RGSSAD v3 算法在 13 个归档上 100% 正确，证明「元数据密钥读表期间不推进」这一判断
- 单条坏数据不应中断整个归档 —— 早期实现遇到第一个非 UTF-8 名字就整包失败（2 个游戏受影响），
  改为跳过 + 记账后这 2 个游戏也正常解析（各只损失 4~5 条配置项）
- Marshal 4.8 解析：`Scripts.rvdata2` 218 段全部解压成功、消费字节数与文件长度完全相等
  （`trailingBytes = 0`），脚本名、行长、字节数三项与独立实现（Python）逐项对齐
- `collect mode=all` 实测 231 文件 / 23,509 条 / 去重 17,776，零解析失败。
  `byField` 分布：`message` 20,005、`name` 1,441、`choice` 657、`description` 645、
  `message1` 373、`terms.*` 43
- `apply` 产物在**两个工程**上验证（218→219 段、374→375 段）：从第一个段起与原文件
  **逐字节相同**，增量恰为追加的那一段（随加载器大小变化，当前 2,145 B），尾随 0 字节，
  末段解压 == `Cirno_loader.rb`，
  加载器非 ASCII 字节 0。这条同时证明了写入器完整复现了 Ruby 的 Marshal 编码
- 安装/还原：`Game.ini` 含 BOM + CRLF + Shift-JIS 字节的样本上，装→还原后**逐字节相同**；
  重复安装被拒、重复还原返回 `restored: false`（12 个单测覆盖）

**Marshal 4.8 的三个坑（实现时必看）：**

1. **类名与 ivar 键是 Symbol**，流里带 `0x3A` 前缀。当裸字符串读会把 `0x3A`（=58）当成长度，
   解出天文数字。表现为「第一个对象就解析崩掉」
2. **重复出现的符号用符号表引用**（`0x3B` + 索引）。不维护符号表时，第二次出现的 `@list`
   会被解成垃圾，表现极具误导性：**对象里根本没有 `list` 字段**，于是取词结果为空但解析不报错
3. **字符串的编码标记因工程而异，必须原样保留**。Ruby 1.9 给非 ASCII-8BIT 字符串加
   `I` + `:E` 包装；实测一个工程是 `name` 带标记、`code` 裸 `"`（ASCII-8BIT），
   另一个工程两者都带。统一按一种写回会改变字节 —— 而 `code` 是 zlib 压缩数据，
   被当 UTF-8 解析时 Ruby 会抛 `invalid byte sequence`。**判据**：重新编码后
   「从第一个段起与原文件逐字节相同」，只要不成立就说明标记丢了

---

## 10. 与 MTool 的关系

MTool 是**进程内注入**式的：RGSS（XP / VX / VX Ace）靠 `RGSSHook.dll` 原地改写内存里的
字符串，MV/MZ 注入 JS，Wolf 替换 `Game.exe`。它的翻译和修改器（金币、道具、属性、变量）
走同一条进程内通道 —— 这一条是**推断**（修改器作用于它已经 hook 的进程），未单独验证。

本项目的选择是：**能用文件层解决就不注入**，能读明文就不碰进程。

| 维度 | MTool | YouGuan |
|---|---|---|
| 介入层 | 进程内 DLL / JS 注入 | MV/MZ 注入 JS；VX Ace 改归档插 Ruby 段 |
| 与工具通信 | 进程内 IPC | MV/MZ HTTP 直连；VX Ace 宿主代理 + 文件轮询 |
| 磁盘残留 | 无，随进程结束消失 | MV/MZ 启动注入、退出还原；VX Ace 永久替换归档 |
| 翻译与编辑器 | 同一条通道 | 翻译走文件层，编辑器走运行时层 |

实测依据：`ManualTransFile*.json` 本来就是明文且零乱码，RGSS 归档可以离线解包 ——
这两条都不需要往游戏进程里塞 DLL。详见 `docs/standards/mtool-trs-interop.md`。

### 10.1 三处差异，性质不同

1. **通信协议**（HTTP 直连 vs 文件轮询 + 宿主代理）—— **引擎约束**。RGSS3 内嵌的 Ruby
   起不了可用的 socket 栈，没有别的选择。这处不打算消除。
2. **生命周期**（临时注入 vs 永久改文件）—— **我们的选择**，不是约束，也是割裂感的主要来源。
   MV/MZ 只在运行期间被改，VX Ace 是磁盘上的归档被永久替换。
3. **通道判断漏进 UI** —— 曾经 `isLiveChannel` 出现在连接按钮与自动连接策略里，两条通道两套
   状态机，「连接中卡死」就是这个分叉的产物。2026-11-26 已把通道选择收进宿主
   （`game_channel_probe/connect`），前端只剩「活着吗 / 连上吗」两个问题。

### 10.2 为什么保留文件层翻译

译文能脱离工具存在：导出 `ManualTransFile.json`、离线回写、别人拿去用。
MTool 的翻译离开 MTool 不生效。这个取舍是刻意的，不是没做成注入。

### 10.3 收敛方向

- **A. 把通道选择收进宿主** —— ✅ **已完成（2026-11-26）**：`game_channel_probe` 按安装清单
  里的 `pluginId` 选通道，前端不再判断 `live/process`。
- **B. 统一生命周期**：VX Ace 改为启动前注入、退出后还原，不再永久改归档。代价是每次启动
  多一次归档拷贝（83MB 量级），强杀后需要自修复逻辑；收益是「启用编辑器」这个动作可以取消，
  更接近「用户无感」。
- **C. native 注入**（学 MTool 上 DLL）：**否决**。引入杀软误报、内存偏移维护、崩溃风险，
  而我们需要的是读写游戏对象，脚本层已经够用。

触发条件：B 等「用户嫌安装动作多余」或「永久改文件引起顾虑」时再动；C 已否决。
两者都不影响现有功能。

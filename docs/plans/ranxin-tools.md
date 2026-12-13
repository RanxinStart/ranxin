# ranxin-tools 产品文档

> 效率工具百宝箱 — `tools.ranxin.cc`

## 1. 定位

`ranxin-tools` 是 Ranxin Dimension 的**统一工具平台**，承载两类工具：

| 类型 | 特征 | 示例 |
|---|---|---|
| 小工具 | 纯前端，无后端依赖 | 单位换算、正则测试器 |
| 中等工具 | 前后端 + 数据持久化 | Prompt 工作台（SceneManager） |

博客 (ranxin-view) 通过**超链接**或 **iframe 嵌入** (`/embed/:toolId`) 引用工具，不在博客内承载工具逻辑。

---

## 2. 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3 + Vite + Tailwind CSS + VueUse |
| 后端 | Rust (Axum) + SQLx |
| 数据库 | PostgreSQL 16 |
| 图片存储 | 腾讯云 COS（前端直传，后端生成预签名 URL） |
| 认证 | 无 |

---

## 3. 系统拓扑

```
[ Nginx Gateway ]
    ↓ tools.ranxin.cc → tools-entry:80
[ Entry Nginx (tools-entry) ]
    ├── location /     → tools-web:80     (Vue 3 SPA)
    └── location /api/ → tools-server:80  (Rust Axum)
                              ↓
                    [ PostgreSQL + 腾讯云 COS ]
```

---

## 4. 核心产品：Prompt 工作台（SceneManager）

### 4.1 产品目标

围绕一个 Prompt 迭代，最终保留满意版本。Prompt 是第一公民，图片是验证手段和产出。

### 4.2 核心模型：自引用 PromptItem

```
最外层 List
├── PromptItem A (parent_id = NULL)          ← 顶层 Item
│   ├── 详情页：当前 prompt（可编辑 + 保存按钮）
│   └── 结果列表（也是 PromptItem，parent_id = A）
│       ├── PromptItem A-1 (parent_id = A, current_prompt 有值)            ← 行为1产出
│       ├── PromptItem A-2 (parent_id = A, current_prompt 有值 + 输入图)   ← 行为2产出
│       ├── PromptItem A-3 (parent_id = A, current_prompt 为空 + 输出图)   ← 行为3产出
│       └── PromptItem A-4 (parent_id = A, current_prompt 有值 + 输入图 + 输出图)
│           └── 可"基于此 prompt 新建 Item" → 提升为顶层 PromptItem D
├── PromptItem B (parent_id = NULL)
└── PromptItem D (parent_id = NULL, 从 A-4 提升而来)
```

**关键点**：
- 结果和 Item 是同一种实体（`prompt_items` 表），唯一区别是 `parent_id`。
- 顶层 Item 在列表页展示；子 Item（结果）在父 Item 的详情页展示。
- **子结果除非通过"基于此 prompt 新建 Item"提升为顶层，否则永远不会出现在外层列表中。**

### 4.3 用户行为（不是功能，是用户会做的事）

以下三种行为都是用户在 PromptItem 详情页"创建/得到"新子 PromptItem 的途径。系统不要求用户选择类型，创建结果时填了什么就是什么：

| 行为 | 输入 | 输出 | 子 PromptItem 的字段 |
|---|---|---|---|
| 1. 迭代 prompt | prompt 文字 | 新 prompt 文字 | `current_prompt` 有值 |
| 2. 图片变 prompt | prompt 文字 + 参考图 | 新 prompt 文字 | `current_prompt` 有值 + `prompt_item_images`（input 类型） |
| 3. 图片生成存档 | prompt 文字 + 输入图 | 生成图 | `current_prompt` 可空 + `prompt_item_images`（output 类型，可多张） |

**三种行为产出的是同一种东西**：一条 `prompt_items` 记录（`parent_id` 指向父 Item）。区别只是哪些字段被填了。系统不需要 `type` 字段，字段的有无自然表达了语义。

### 4.4 关键交互

#### 当前 Prompt 编辑与保存分离
- **覆盖**：从子结果点"覆盖到当前 prompt"，文本填入编辑框，**数据库不更新**。
- **保存**：用户点"保存"按钮才持久化 `current_prompt` 到数据库。

#### 基于此 Prompt 新建顶层 Item（fork）
- 子结果的 prompt 可通过"基于此 prompt 新建 Item"提升为顶层 PromptItem。
- 这是**唯一**让子结果出现在外层列表的途径。

#### 前置 Prompt（全局片段）
- PrePrompt 是全局可复用的 prompt 片段（如角色设定、安全约束、输出格式）。
- 每个顶层 PromptItem 可选关联一个 PrePrompt。
- 复制时拼接为 `{pre_prompt}\n\n{current_prompt}`。
- PrePrompt 不参与迭代，本身不产生版本。

#### 统一图片存储
- 所有图片（输入参考图、输出生成图）统一存在 `prompt_item_images` 表。
- `image_type` 字段区分 `input` / `output`。
- 点击图片打开全屏预览浮层（滚轮缩放、拖动平移、双击还原、ESC 关闭）。

---

## 5. 数据模型

### 5.1 prompt_items 表（统一实体）

```sql
prompt_items:
    id              UUID PK
    name            VARCHAR         -- 顶层 Item 的名称；子结果自动生成
    description     TEXT            -- 描述（顶层用）
    current_prompt  TEXT            -- 当前 prompt（核心字段）
    pre_prompt_id   UUID FK         -- 关联的前置 Prompt（仅顶层用）
    parent_id       UUID FK self    -- 自引用，NULL=顶层，非NULL=子结果
    notes           TEXT            -- 备注
    effect_rating   SMALLINT        -- 效果评价：3=好 2=中 1=差
    created_at      TIMESTAMPTZ
    updated_at      TIMESTAMPTZ
```

### 5.2 prompt_item_images 表（统一图片）

```sql
prompt_item_images:
    id              UUID PK
    prompt_item_id  UUID FK         -- 关联的 PromptItem
    cos_key         VARCHAR(500)    -- COS 对象 key
    cos_url         VARCHAR(1000)   -- COS 访问 URL
    filename        VARCHAR(255)    -- 原始文件名
    image_type      VARCHAR(20)     -- 'input' 参考图 / 'output' 生成图
    sort_order      INT             -- 排序
    created_at      TIMESTAMPTZ
```

### 5.3 pre_prompts 表（前置 Prompt 全局片段）

```sql
pre_prompts:
    id              UUID PK
    title           VARCHAR         -- 片段标题
    content         TEXT            -- 片段内容
    created_at      TIMESTAMPTZ
    updated_at      TIMESTAMPTZ
```

### 5.4 旧表（保留为孤儿表，DBA 确认后下架）

以下表已不再被业务代码访问，保留数据待确认后手动删除：
- `prompt_versions` — 旧版本历史表
- `generation_runs` / `generation_run_images` — 旧生成归档表
- `scenes` / `scene_results` / `scene_images` — 最早的场景管理器表

---

## 6. API 端点

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/prompt-items | 列表（只返回顶层 Item） |
| POST | /api/prompt-items | 创建顶层 Item |
| GET | /api/prompt-items/{id} | 详情（含 pre_prompt、images、children） |
| PUT | /api/prompt-items/{id} | 更新 Item（部分更新） |
| DELETE | /api/prompt-items/{id} | 删除（级联删除子结果和图片） |
| POST | /api/prompt-items/{id}/fork | 基于此 prompt 创建顶层 Item |
| POST | /api/prompt-items/{id}/upload-url | 生成图片上传预签名 URL |
| POST | /api/prompt-items/{id}/results | 创建子结果 |
| PUT | /api/prompt-items/{id}/results/{rid} | 更新子结果 |
| DELETE | /api/prompt-items/{id}/results/{rid} | 删除子结果 |
| POST | /api/prompt-items/{id}/images | 添加图片 |
| GET | /api/pre-prompts | 前置 Prompt 列表 |
| POST | /api/pre-prompts | 创建前置 Prompt |

---

## 7. 前端结构

```
apps/ranxin-tools/web/src/
├── components/
│   └── BaseSelect.vue              # 统一下拉选择组件（自定义箭头）
└── tools/SceneManager/
    ├── index.vue                   # 列表页（顶层 Item 网格）
    └── components/
        ├── SceneDialog.vue         # 新建/编辑 Item 弹窗
        └── PromptItemDetail.vue    # 详情页（当前 prompt + 子结果列表）
```

### 7.1 列表页（index.vue）
- 卡片网格展示顶层 PromptItem
- 每张卡片：名称、prompt 摘要、更新时间
- 操作：点击打开详情、编辑、fork、删除

### 7.2 详情页（PromptItemDetail.vue）
- **左栏（520px）**：当前 prompt 编辑框 + 保存按钮、复制有效 Prompt、fork、前置 Prompt 选择器、效果评价、新建结果按钮
- **右栏（flex-1）**：子结果列表，每张卡片展示 prompt（可折叠）、图片缩略图（input/output 分组）、备注、效果评价
- **新建结果弹窗**：prompt（可选，默认填入当前 prompt）、输入参考图（可选）、输出图片（可选多张）、效果评价（可选）、备注（可选）

---

## 8. 目录结构

```
apps/ranxin-tools/
├── docker-compose.yaml
├── .env.example
├── nginx/                    # Entry 入口反代
│   ├── Dockerfile
│   ├── nginx.conf
│   └── conf.d/default.conf
├── web/                      # Vue 3 前端
│   ├── Dockerfile
│   ├── nginx.conf
│   └── src/
│       ├── components/       # 通用组件（BaseSelect）
│       ├── tools/            # 各工具模块
│       └── composables/      # 全局 composable
└── server/                   # Rust 后端
    ├── Dockerfile
    ├── Cargo.toml
    └── src/
        ├── main.rs
        ├── cos.rs            # COS 预签名
        └── modules/
            ├── scene/        # 旧场景模块（保留）
            ├── pre_prompt/   # 前置 Prompt 模块
            └── prompt_item/  # Prompt 工作台模块（核心）
```

---

## 9. Docker Compose 配置

4 个容器：`web` + `server` + `nginx(entry)` + `postgres`

关键模式（与现有子系统对齐）：
- `restart: unless-stopped`
- `build: context: + dockerfile:` 完整格式
- `env_file: - ./server/.env`
- Server healthcheck: `bash -c "cat < /dev/tcp/localhost/80"`
- DB healthcheck: `pg_isready -U tools`
- Entry depends_on: server(healthy) + web(started)
- 网络: `default: name: ranxin-network, external: true`

---

## 10. 迁移历史

| 版本 | 文件 | 说明 |
|---|---|---|
| V__1.0.0 | `tools/V__1.0.0__init_schema.sql` | 初始 schema（scenes / scene_results / scene_images / pre_prompts） |
| V__1.1.0 | `tools/V__1.1.0__prompt_item_version_archive.sql` | 新增 prompt_items / prompt_versions / generation_runs（已被 V__1.2.0 取代） |
| V__1.2.0 | `tools/V__1.2.0__unify_prompt_workspace.sql` | 统一为 prompt_items 自引用模型 + prompt_item_images，旧表保留不删 |

**注意**：新增 migration 文件后必须在 `infra/ranxin-data/server/src/db.rs` 的 `BUSINESS_MIGRATIONS` 常量中注册，否则不会自动应用。

# AI 规则文件编写方法论 (How to Write AI Rules)

> 本文档定义 YouGuan 项目中 AI 规则文件（如 `AGENTS.md`、`docs/standards/*.md`）的编写方法论。
> 编写或迭代 `AGENTS.md` 时**必须**遵循本方法论。

---

## 1. 核心原则

### 1.1 主动式指令

- 用**祈使句**（"必须"、"禁止"、"应该"），不要用疑问句或建议
- 用**英文关键词**（`[NEVER]` / `[ALWAYS]` / `[PROHIBITED]`）标记红线
- 业务逻辑解释可用中文，但核心指令词必须英文，便于 AI 识别

```markdown
<!-- ✅ 主动式 -->
[ALWAYS] 所有 Tauri 命令必须 async，耗时操作必须 spawn_blocking。

<!-- ❌ 建议式（避免） -->
建议 Tauri 命令使用 async，耗时操作可以考虑 spawn_blocking。
```

### 1.2 强红线 + 标准工作流

- **Prime Directives**：绝对红线，用 `[NEVER]` / `[ALWAYS]` / `[PROHIBITED]` 强制约束
- **SOPs**：标准操作流程，按步骤执行，减少后续纠正成本
- **Lessons Learned**：自登记日志，遇到新问题**必须**追加

### 1.3 结构化优先于长篇大论

- 用 Markdown 层级、加粗、列表、表格表达
- 避免大段文字，每段不超过 3-5 行
- 用表格对比"正确 vs 错误"、"场景 vs 方案"

---

## 2. 文件结构模板

```markdown
# 🤖 项目名 — Global AI Rules

> 本文件是 XX 的**最高层级行为准则**。

## 👤 Role & Superpowers
（定义 AI 的角色与超能力，简短有力）

## 📚 Standards Compliance Matrix
（规范遵守矩阵，表格列出所有文档与遵守级别）

## 🚫 Prime Directives
（绝对红线，按层分组：架构 / Docker / 数据 / 安全 / 前端）

## 🗺️ System Topology
（子系统拓扑，表格列出已落地子系统）

## 🛠️ Workflow SOPs
（标准操作流程，按高频任务分组）

## 🧠 Lessons Learned
（自登记日志，表格形式，[AUTO-REGISTRATION] 触发器）

## 📌 文件维护守则
（活文档原则、自登记规则、结构化原则）
```

---

## 3. 指令词规范

| 指令词 | 含义 | 使用场景 |
|--------|------|----------|
| `[NEVER]` | 绝对禁止 | 架构退化、安全漏洞、数据丢失 |
| `[ALWAYS]` | 必须执行 | 工程规范、不变量、安全实践 |
| `[PROHIBITED]` | 严禁（同 NEVER） | 强调禁止性约定 |
| `[REQUIRED]` | 必须遵守 | 工作流程、代码风格 |
| `[PREFERRED]` | 推荐遵循 | 偏好、非强制 |
| `[REFERENCE]` | 参考型 | 历史文档、调研笔记 |
| `[MANDATORY]` | 绝对红线 | 同 NEVER/ALWAYS 的组合 |
| `[AUTO-REGISTRATION]` | 自动登记 | 自登记日志触发器 |

---

## 4. Lessons Learned 登记规范

### 4.1 触发条件

当本次会话中出现以下任一情况时，**必须**追加新记录：

- 排错耗时 > 10 分钟才定位根因的问题
- 违反直觉的 API 行为、库的隐式陷阱、环境差异导致的崩溃
- 用户主动指出的错误或纠正过你 2 次以上的点
- 触发 `卡死` / `资源泄漏` / `状态丢失` / `层级遮挡` / `Promise 永远 pending` 等非预期运行时状态

### 4.2 登记格式

```markdown
| <自增编号> | <一句话根因，含具体技术名词> | <一句话规避方式，可操作> |
```

### 4.3 登记原则

- **根因优先于现象**：写"`lodash.merge` 对数组按索引合并"，不写"图片置顶失效"
- **规避方式必须可执行**：写"用 `mergeWith` + 自定义合并器，数组字段直接替换"，不写"注意一下"
- **架构级问题升级**：若该教训属于架构级红线，登记后还须同步升级到 Prime Directives

### 4.4 登记示例

```markdown
| 10 | 右键菜单用裸 div，被困在 `IndexLayout` 的 `transform: translateZ(0)` 堆叠上下文内，z-index 失效被 Drawer 遮挡 | 函数式弹窗必须用 `n-modal` 或 `<Teleport to="body">` + z-index 99999 |
```

---

## 5. SOP 编写规范

### 5.1 结构

```markdown
### SOP N: 任务名称 (English task name)

> **必须先读** [`docs/standards/xxx.md`](docs/standards/xxx.md)（若有前置文档）

1. 步骤一
2. 步骤二
3. 步骤三
```

### 5.2 要点

- 每个步骤**必须**可执行，避免模糊描述
- 涉及前置文档时，**必须**在开头用 `> **必须先读**` 引用
- 步骤中**必须**包含验证环节（如"验证：xxx"）

---

## 6. 文档间引用规范

### 6.1 相对路径

文档间引用用相对路径，便于在 IDE 中点击跳转：

```markdown
详见 [`docs/standards/popup-system.md` §2](../standards/popup-system.md)
```

### 6.2 源码引用

引用源码时用相对路径 + 行号锚点：

```markdown
位于 [`src/layouts/IndexLayout.vue:8`](../../src/layouts/IndexLayout.vue)
```

### 6.3 章节锚点

引用其他文档的章节时，用 `§` 符号 + 锚点：

```markdown
详见 [`popup-system.md` §3.2](../standards/popup-system.md)
```

---

## 7. 维护守则

- **活文档**：发现 AI 反复在同一个地方犯错时，立即将该规则升级到 Prime Directives
- **同步更新**：新增子系统、新增规范文档时，同步更新 Standards Compliance Matrix
- **历史修复留痕**：历史问题修复完成后，**必须**在 `docs/spac/` 下留存修复方案文档
- **结构化优先**：用表格、列表、加粗表达，避免大段文字

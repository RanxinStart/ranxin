# 记忆力管理 (Memory)

## 简介
Memory 模块提供了一套基于本地存储的剪贴板快捷备忘录功能，支持将复制的文本存储为带键名的记忆片段，并在需要时通过模糊搜索快速找回并写入剪贴板。

## 命令列表

### 1. memory:set
从当前剪切板读取文本内容，并存储为指定名称的 memory。

**参数**：
- `name` (必填): memory 的名称。

**用法示例**：
```bash
# 复制一段文本后执行，将其保存为 my-note
rcli memory:set my-note
```

### 2. memory:get
从 memory 中模糊匹配对应的记录，并将找到的值复制到剪切板。

**参数**：
- `keyword` (可选): 模糊匹配关键词。如果不提供则列出所有供选择。

**用法示例**：
```bash
# 模糊搜索包含 note 的记忆，如果匹配多个会提供交互选择
rcli memory:get note
```

### 3. memory:remove
从 memory 中模糊匹配并删除指定的记录。

**参数**：
- `keyword` (可选): 模糊匹配关键词。如果不提供则列出所有供多选删除。

**用法示例**：
```bash
# 交互式多选删除匹配 note 的记忆
rcli memory:remove note
```

### 4. memory:clear
清空当前所有存储的 memory 记录。执行前需要手动输入 `yes` 确认。

**用法示例**：
```bash
rcli memory:clear
```

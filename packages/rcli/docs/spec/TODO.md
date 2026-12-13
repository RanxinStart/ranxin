# 开发想法与待办事项

## 待办事项

### [ ] 新增 `git log` 命令-用于提取多个 git 中指定条件的 log，合并输出

- **想法**：标记多个 repo，最终提取每个 repo 的 log，合并输出
- **实现思路**：
  - 新增 `git log` 命令，用于提取多个 git 中指定条件的 log，合并输出
  - 命令：`rcli git log add <repo>` 将`当前目录/指定目录`添加到 repo 列表
  - 命令：`rcli git log remove <repo>` 将`指定目录`从 repo 列表移除
  - 命令：`rcli git log list` 列出所有已添加的 repo
  - 命令：`rcli git log clear` 清空所有已添加的 repo
  - 命令：`rcli git log` 提取所有已添加 repo 的 log，合并输出
  - `log`命令运行会自动进入选项模式
  - 选项一: 提取日志时间：`近一周`, `近一月`, `今天~周一`, `上周`
  - 选项二: 提取日志作者：`当前用户`, `所有用户`, `更多用户`
  - 选项三: 仅提取`xxx: `开头的提交消息
  - 选项会记忆上次选择，下次运行时会默认选择上次选项，一直回车即可
  - 参数`--skip`,`-s`：跳过确认步骤，直接用记忆选项提取日志

### [ ] 新增 `memory` 命令-用于作为长期剪切板

- **想法**：新增 `memory` 命令，用于作为长期剪切板
- **实现思路**：
  - 新增 `memory` 命令
  - 命令：`rcli memory set <name>` 将剪切板的内容存储到`memory`
  - 命令：`rcli memory get <*name>` 从`memory`中的模糊匹配key中获取值并输出到控制台，如果匹配多个值则列出所有匹配项供选择(单选)，选完后将对应值输出到控制台
  - 命令：`rcli memory remove <*name>` 从`memory`中的模糊匹配key中删除对应项，如果匹配多个值则列出所有匹配项供选择(多选)，选完后将对应项从`memory`中删除
  - 命令：`rcli memory clear` 清空所有已存储的`memory`,提示用户输入yes确认
- **效果**：
  - 提供了一个方便的工具，用于存储一段长命令或参数，方便后续使用

### [ ] 新增 `models` 命令-用于管理和使用AI模型Api

- **想法**：新增 `models` 命令，用于管理和使用AI模型Api
- **实现思路**：
  - 新增 `models` 命令
  - 命令：`rcli models add <modelName> <apiUrl>` 添加一个模型和对应的API URL
  - 命令：`rcli models remove <modelName>` 移除一个模型
  - 命令：`rcli models list` 列出所有已添加的模型
  - 命令：`rcli models apply <modelName>` 弹出选项, 选择工具直接进行配置

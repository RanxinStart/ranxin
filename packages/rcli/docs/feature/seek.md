# 快捷寻路 (Seek)

## 简介
Seek 命令用于在当前工作区递归寻找特定目标文件/路径（例如 `package.json`），并快速生成对应的 `cd` 命令复制到剪切板，以便于终端快速跳转。

## 参数
- `target` (可选): 目标类型，目前仅支持 `pkg` (寻找 package.json)。默认值为 `pkg`。

## 用法示例
```bash
# 在当前目录下寻找 package.json，如果找到多个会提供交互选择
rcli seek

# 明确指定目标类型为 pkg
rcli seek pkg
```

*注意：命令执行完成后，`cd /path/to/target` 将会自动复制到剪切板，您可以直接在终端中粘贴执行完成跳转。*

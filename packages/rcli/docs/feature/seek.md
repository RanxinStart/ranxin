# 查找项目目录

`rcli seek` 和 `rcli seek pkg` 从当前目录向下查找含 package.json 的目录。找到多个项目时可交互选择，结果以带引号的 cd 命令复制到剪贴板，适用于 PowerShell 和 POSIX shell。

扫描跳过符号链接、目录联接、无权限或已消失的目录，以及 node_modules、.git、dist、build、target、.next 和 coverage。

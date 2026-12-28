# Git 工具

## 按提交差异备份

```sh
rcli git diff-get HEAD
rcli git diff-get HEAD~2 HEAD -o "my backup"
```

一个提交参数选择该次提交涉及的文件，两个参数比较两个提交。按仓库根目录保留相对路径，复制当前工作区中的普通文件，包括尚未提交的修改。重命名使用新路径，删除项不导出。默认目标为调用目录下的 backup，同名普通文件会被覆盖，其他文件保留。

## 多仓库日志

```sh
rcli git log add
rcli git log add "/path/to/repo"
rcli git log list
rcli git log
rcli git log --skip
rcli git log remove "/path/to/repo"
rcli git log clear
```

新增仓库使用绝对路径。清空列表保留筛选条件。交互式查询依次选择时间、作者、提交前缀，`--skip` 或 `-s` 复用上次选择。

- 近一周和近一月分别回溯 7 天和 30 天。本周从本地周一零点开始，上周截至上周日 23:59:59。
- 当前用户按仓库读取 Git 的 user.name。其他用户按输入的作者名匹配。所有用户不限制作者。旧版保存的具体用户名会转成自定义作者。
- 前缀不含冒号，填写 `fix` 匹配以 `fix:` 开头的提交消息行，留空不限。特殊字符按字面匹配。
- 单个仓库失败时继续查询其他仓库，末尾向标准错误汇总失败并返回非零退出码。

# 运行项目脚本

`rcli run` 交互式选择最近一层 package.json 中的脚本。内置命令优先，其余名称直接匹配该文件的 scripts。若指定的 start、dev 或 serve 不存在，按 start、dev、serve 的顺序查找替代项。

```sh
rcli run
rcli dev --port 3000
rcli build -- --env prod
```

额外参数传递给项目脚本，npm 参数分隔符只添加一次。子进程沿用当前终端和退出码。

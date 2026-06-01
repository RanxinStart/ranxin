# 占位文件 (Placeholder)

这个文件夹 `ranxinView` 是为你现有的 `ranxinView` 博客项目预留的存放位置。

## 后续处理方式：
你不需要去修改原来项目的任何代码，只需要用下面的任意一种方式把它放进来即可：

**方式 1：使用 Git Submodule（推荐）**
如果你希望大项目也能跟踪小项目的版本，可以在这个宇宙大目录 (`~/project/ranxin`) 下执行：
```bash
git submodule add https://gitee.com/RanxinStart/ranxinView.git ranxinView
```

**方式 2：直接把原文件夹挪过来**
如果你嫌 Submodule 麻烦，可以直接把外面的那个 `ranxinView` 文件夹剪切或复制到这个 `ranxin/` 文件夹下，然后在大项目的 `.gitignore` 里忽略掉它就行。

只要把它放进来了，并且在启动时加入了 `ranxin-network`，总网关就能自动识别并代理它的流量。

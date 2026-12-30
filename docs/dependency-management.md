# 统一依赖管理

业务前端与本地工作台使用根目录 `package.json` 中的 `workspaces.catalog` 定义依赖版本。各项目在自身的 `package.json` 中用 `catalog:` 引用版本，根目录 `bun.lock` 记录实际安装版本。

## 日常使用

在仓库根目录运行

```sh
bun install --frozen-lockfile
bun run deps:check
```

在工作台的「项目管理」打开「统一依赖」，可按项目和包名查看声明与锁定版本，并复制给代理处理的说明。页面只读。

本地启动工作台使用 `bun run workbench:dev`。工作区使用 Bun 1.4.4，安装源由根目录 `bunfig.toml` 配置。

## 更新版本

1. 核对官方稳定版本、对等依赖和项目的工具链要求。
2. 修改根 Catalog 中的版本。新增直接依赖时先核对[依赖白名单](standards/dependency-allowlist.md)，再在实际使用的项目中声明 `catalog:`。
3. 在根目录运行 `bun install` 更新 `bun.lock`，随后运行 `bun run deps:check`。
4. 在受影响项目执行类型检查和构建。提交时一起保留清单与锁文件。

独立桌面模板和其他独立项目保留各自的锁文件，避免导出后的项目依赖仓库根目录。工作区范围以根 `package.json` 为准。

升级时需要保留兼容约束。目前工作区 TypeScript 使用 6.0.3，Vue 类型检查工具和 TypeScript ESLint 对更高版本有兼容限制。历史 React 前端的 Pixi 与 Live2D 组合也需一起升级。桌面项目的 Rust 最低版本以各自 `Cargo.toml` 为准。

## 容器构建

业务前端的构建上下文是仓库根目录。各 Dockerfile 复制工作区清单和根锁文件后执行冻结安装，再复制目标前端并构建。例如

```sh
docker build -f apps/ranxin-control/web/Dockerfile .
```

Compose 中的前端构建上下文也指向仓库根目录。依赖由容器在目标平台安装，工作区的 `node_modules` 无需复制到容器。

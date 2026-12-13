# Ranxin V4 Checklist

> 2026-12-13 · V4 历史记录。当前工作区状态请另行核验。[返回归档索引](../README.md)

按原确认顺序保留 12 组、165 项。每项附实现、测试或验收记录入口。勾选表示已在本地工作区实现或按约定验证。视觉判断和代码审阅不计入自动测试数。范围、操作记录和未覆盖情形见 [验收报告](V4.md)。

在根目录运行 `bun run v4:verify --archify` 复核真实数据链路。该命令使用临时本机端口，要求已有 v3、v4 历史和本地分析报告。省略 `--archify` 可单独验证基础功能。

## 一、工作区统一管理 `P0`

- [x] 创建 v4 分支　[V4.md](V4.md)
- [x] 建立统一项目登记表　[projects.json](../../../projects.json)
- [x] 清理已核验的两个历史项目　[V4.md](V4.md)
- [x] 完善项目元数据、分类、状态、优先级　[projects.json](../../../projects.json)
- [x] 自动发现新增项目　[projects.js](../../../scripts/projects.js)
- [x] 识别项目技术栈、依赖、启动方式　[workspace.ts](../../../scripts/workspace.ts)
- [x] 统一项目生命周期管理　[workspace.ts](../../../scripts/workspace.ts)
- [x] 核验剩余外部项目，整理可安全迁移的内容　[V4.md](V4.md)
- [x] 检查重复项目、嵌套 Git、无效登记　[projects.test.js](../../../scripts/tests/projects.test.js)
- [x] 建立项目归档与恢复机制　[workspace.ts](../../../scripts/workspace.ts)

## 二、工作台整体升级 `P0`

- [x] 将创作工作台升级为综合开发工作台　[AppRoot.vue](../../../workbench/web/src/AppRoot.vue)
- [x] 重新设计首页与全局导航　[AppRoot.vue](../../../workbench/web/src/AppRoot.vue)
- [x] 项目总览　[HomeView.vue](../../../workbench/web/src/views/HomeView.vue)
- [x] 最近修改与开发动态　[HomeView.vue](../../../workbench/web/src/views/HomeView.vue)
- [x] 项目搜索、筛选、收藏　[HomeView.vue](../../../workbench/web/src/views/HomeView.vue)
- [x] 全局快捷搜索 `Ctrl + K`　[AppRoot.vue](../../../workbench/web/src/AppRoot.vue)
- [x] 项目快捷入口　[HomeView.vue](../../../workbench/web/src/views/HomeView.vue)
- [x] 保留现有创作空间　[WorkbenchView.vue](../../../workbench/web/src/views/WorkbenchView.vue)
- [x] 保留现有 AI 规则库　[RuleLibraryView.vue](../../../workbench/web/src/views/RuleLibraryView.vue)
- [x] 统一加载、空状态、异常与反馈体验　[HomeView.vue](../../../workbench/web/src/views/HomeView.vue)

## 三、全局架构可视化 `P0`

- [x] 基础项目地图　[MapView.vue](../../../workbench/web/src/views/MapView.vue)
- [x] 静态网关路由识别　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] Compose 容器识别　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] 完整四层架构拓扑　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] Host → Gateway → Entry → Service　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] 服务间 API 依赖关系　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] 统一认证依赖关系　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] 数据库依赖关系　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] MCP 服务关系　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] Docker 网络拓扑　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] 多种图层自由切换　[MapBoard.vue](../../../workbench/web/src/components/map/MapBoard.vue)
- [x] 平移、缩放、自动布局、视图复位　[MapCanvas.vue](../../../workbench/web/src/components/map/MapCanvas.vue)
- [x] 节点折叠与展开　[MapBoard.vue](../../../workbench/web/src/components/map/MapBoard.vue)
- [x] 悬停高亮关联路径　[MapCanvas.vue](../../../workbench/web/src/components/map/MapCanvas.vue)
- [x] 上下游依赖追踪　[MapInspector.vue](../../../workbench/web/src/components/map/MapInspector.vue)
- [x] 节点搜索与定位　[MapBoard.vue](../../../workbench/web/src/components/map/MapBoard.vue)
- [x] 全屏探索模式　[MapCanvas.vue](../../../workbench/web/src/components/map/MapCanvas.vue)
- [x] 图例与关系说明　[MapCanvas.vue](../../../workbench/web/src/components/map/MapCanvas.vue)
- [x] 配置依据和源码定位　[MapSource.vue](../../../workbench/web/src/components/map/MapSource.vue)
- [x] 区分静态声明、推断关系与真实运行状态　[JobsView.vue](../../../workbench/web/src/views/JobsView.vue)

## 四、单项目深度可视化 `P0`

每个项目都可以独立进入自己的可视化空间。

- [x] 项目内部架构图　[MapBoard.vue](../../../workbench/web/src/components/map/MapBoard.vue)
- [x] 目录结构树　[MapCatalog.vue](../../../workbench/web/src/components/map/MapCatalog.vue)
- [x] 前端页面与路由地图　[modules.ts](../../../workbench/server/src/modules/insights/modules.ts)
- [x] Vue / React 组件依赖图　[modules.ts](../../../workbench/server/src/modules/insights/modules.ts)
- [x] Rust 模块依赖图　[modules.ts](../../../workbench/server/src/modules/insights/modules.ts)
- [x] API 接口清单　[MapCatalog.vue](../../../workbench/web/src/components/map/MapCatalog.vue)
- [x] API 调用关系　[backend.ts](../../../workbench/server/src/modules/insights/backend.ts)
- [x] Handler → Service → 数据访问路径　[insights-depth.test.ts](../../../workbench/server/tests/insights-depth.test.ts)
- [x] MCP 工具及能力清单　[backend.ts](../../../workbench/server/src/modules/insights/backend.ts)
- [x] 数据库表与字段结构　[schema.ts](../../../workbench/server/src/modules/insights/schema.ts)
- [x] 数据库 ER 关系图　[MapBoard.vue](../../../workbench/web/src/components/map/MapBoard.vue)
- [x] 数据库迁移历史　[schema.ts](../../../workbench/server/src/modules/insights/schema.ts)
- [x] 技术栈及依赖版本　[health.ts](../../../workbench/server/src/modules/insights/health.ts)
- [x] 关键文件快速定位　[MapCatalog.vue](../../../workbench/web/src/components/map/MapCatalog.vue)
- [x] 代码只读预览及行号定位　[MapSource.vue](../../../workbench/web/src/components/map/MapSource.vue)

## 五、Git 变更可视化 `P0`

- [x] 当前工作区变更统计　[projects.js](../../../scripts/projects.js)
- [x] 按目录查看变更文件　[GitView.vue](../../../workbench/web/src/views/GitView.vue)
- [x] 新增、修改、删除、重命名分类　[GitView.vue](../../../workbench/web/src/views/GitView.vue)
- [x] 已暂存、未暂存、未跟踪区分　[git-jobs.test.ts](../../../workbench/server/tests/git-jobs.test.ts)
- [x] 文件级 Diff 查看器　[GitView.vue](../../../workbench/web/src/views/GitView.vue)
- [x] 行级增删统计　[mod.ts](../../../workbench/server/src/modules/git/mod.ts)
- [x] 提交历史时间线　[GitView.vue](../../../workbench/web/src/views/GitView.vue)
- [x] 分支关系图　[GitView.vue](../../../workbench/web/src/views/GitView.vue)
- [x] 任意两个提交对比　[GitView.vue](../../../workbench/web/src/views/GitView.vue)
- [x] v3 与 v4 架构对比　[compare.ts](../../../workbench/server/src/modules/insights/compare.ts)
- [x] 变更节点映射到架构图　[MapBoard.vue](../../../workbench/web/src/components/map/MapBoard.vue)
- [x] 直接修改与潜在影响区分　[MapBoard.vue](../../../workbench/web/src/components/map/MapBoard.vue)
- [x] 上下游影响范围分析　[MapInspector.vue](../../../workbench/web/src/components/map/MapInspector.vue)
- [x] 单个项目历史筛选　[mod.ts](../../../workbench/server/src/modules/git/mod.ts)
- [x] 本次 AI 任务变更摘要　[BaselinesView.vue](../../../workbench/web/src/views/BaselinesView.vue)

## 六、Archify 与代码分析 `P1`

- [x] 深入核验 Archify 源码、许可证与运行要求　[V4.md](V4.md)
- [x] 评估适合复用的模块　[archify.mjs](../../../scripts/archify.mjs)
- [x] 建立可替换的代码分析接口　[service.ts](../../../workbench/server/src/modules/insights/service.ts)
- [x] Rust 多 Cargo 项目独立分析　[archify.mjs](../../../scripts/archify.mjs)
- [x] TypeScript / JavaScript 分析　[archify.mjs](../../../scripts/archify.mjs)
- [x] Vue 单文件组件分析　[modules.ts](../../../workbench/server/src/modules/insights/modules.ts)
- [x] 跨项目分析结果聚合　[archify.ts](../../../workbench/server/src/modules/insights/archify.ts)
- [x] 依赖循环检测　[archify.ts](../../../workbench/server/src/modules/insights/archify.ts)
- [x] 高耦合模块识别　[archify.ts](../../../workbench/server/src/modules/insights/archify.ts)
- [x] 复杂度热点识别　[archify.ts](../../../workbench/server/src/modules/insights/archify.ts)
- [x] 架构漂移检测　[compare.ts](../../../workbench/server/src/modules/insights/compare.ts)
- [x] 分析结果与源文件关联　[archify.ts](../../../workbench/server/src/modules/insights/archify.ts)
- [x] 增量扫描及缓存　[files.ts](../../../workbench/server/src/modules/insights/files.ts)
- [x] 分析覆盖率与局限性展示　[MapHealth.vue](../../../workbench/web/src/components/map/MapHealth.vue)
- [x] 分析工具不可用时基础地图仍可运行　[insights-depth.test.ts](../../../workbench/server/tests/insights-depth.test.ts)

## 七、架构健康检查 `P1`

结合你已经建立的 AI 工程规则。

- [x] Gateway 越级代理检查　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] Entry 路由边界检查　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] Compose 网络声明检查　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] 容器命名冲突检查　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] 服务端口约定检查　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] 健康检查与依赖配置检查　[infrastructure.ts](../../../workbench/server/src/modules/insights/infrastructure.ts)
- [x] 集中数据库迁移登记检查　[schema.ts](../../../workbench/server/src/modules/insights/schema.ts)
- [x] 统一认证配置一致性检查　[health.ts](../../../workbench/server/src/modules/insights/health.ts)
- [x] 项目结构规范检查　[health.ts](../../../workbench/server/src/modules/insights/health.ts)
- [x] 依赖白名单检查　[health.ts](../../../workbench/server/src/modules/insights/health.ts)
- [x] AGENTS.md 覆盖检查　[health.ts](../../../workbench/server/src/modules/insights/health.ts)
- [x] 文档与实现一致性检查　[backend.ts](../../../workbench/server/src/modules/insights/backend.ts)
- [x] 问题严重程度分级　[MapHealth.vue](../../../workbench/web/src/components/map/MapHealth.vue)
- [x] 问题关联源码、规则和修复建议　[MapHealth.vue](../../../workbench/web/src/components/map/MapHealth.vue)
- [x] 明确区分已确认、疑似、无法判断　[MapHealth.vue](../../../workbench/web/src/components/map/MapHealth.vue)

## 八、工程自动化 `P1`

- [x] 统一项目命令入口　[package.json](../../../package.json)
- [x] 按项目启动开发环境　[engineering.mts](../../../scripts/engineering.mts)
- [x] 按项目执行构建　[engineering.mts](../../../scripts/engineering.mts)
- [x] 按项目执行测试　[engineering.mts](../../../scripts/engineering.mts)
- [x] 仅检查发生变化的项目　[workspace.ts](../../../scripts/workspace.ts)
- [x] 关联依赖项目检查　[workspace.ts](../../../scripts/workspace.ts)
- [x] 构建任务队列　[JobsView.vue](../../../workbench/web/src/views/JobsView.vue)
- [x] 任务进度与日志　[JobsView.vue](../../../workbench/web/src/views/JobsView.vue)
- [x] 历史执行记录　[JobsView.vue](../../../workbench/web/src/views/JobsView.vue)
- [x] 执行失败原因展示　[JobsView.vue](../../../workbench/web/src/views/JobsView.vue)
- [x] 本地运行状态展示　[JobsView.vue](../../../workbench/web/src/views/JobsView.vue)
- [x] 端口占用检查　[JobsView.vue](../../../workbench/web/src/views/JobsView.vue)

预期支持：

```bash
bun run project:list
bun run project:scan
bun run project:graph
bun run project:health

bun run dev tools
bun run build control
bun run test memory
bun run check:changed
```

## 九、AI 协作管理 `P1`

- [x] 优化根目录 AGENTS.md　[AGENTS.md](../../../AGENTS.md)
- [x] 完善分层项目规则　[AGENTS.md](../../../workbench/AGENTS.md)
- [x] AI 自动定位目标项目　[workspace.ts](../../../scripts/workspace.ts)
- [x] 自动生成项目上下文摘要　[workspace.ts](../../../scripts/workspace.ts)
- [x] 自动识别相关工程规范　[workspace.ts](../../../scripts/workspace.ts)
- [x] AI 任务开始前建立变更基线　[service.ts](../../../workbench/server/src/modules/baselines/service.ts)
- [x] AI 任务结束后生成变更报告　[BaselinesView.vue](../../../workbench/web/src/views/BaselinesView.vue)
- [x] 自动推荐受影响的验证命令　[BaselinesView.vue](../../../workbench/web/src/views/BaselinesView.vue)
- [x] 架构图与规则库双向关联　[RuleDocumentView.vue](../../../workbench/web/src/components/rules/RuleDocumentView.vue)
- [x] 项目知识与历史经验关联　[workspace.ts](../../../scripts/workspace.ts)
- [x] 降低 AI 重复扫描整个仓库的成本　[files.ts](../../../workbench/server/src/modules/insights/files.ts)

## 十、视觉设计与交互 `P0`

这一部分我建议重点投入，参考 Archify 的架构探索能力，并结合现有高可视化极简设计。

- [x] 桌面端优先设计　[AppRoot.vue](../../../workbench/web/src/AppRoot.vue)
- [x] 统一视觉语言　[AppRoot.vue](../../../workbench/web/src/AppRoot.vue)
- [x] 浅色与深色主题　[AppRoot.vue](../../../workbench/web/src/AppRoot.vue)
- [x] 统一图标、字体、间距、颜色体系　[AppRoot.vue](../../../workbench/web/src/AppRoot.vue)
- [x] 高质量拓扑连线　[MapCanvas.vue](../../../workbench/web/src/components/map/MapCanvas.vue)
- [x] 自适应节点布局　[mapLayout.ts](../../../workbench/web/src/lib/mapLayout.ts)
- [x] 流畅的缩放与平移动画　[useMapViewport.ts](../../../workbench/web/src/composables/useMapViewport.ts)
- [x] 节点选中与路径聚焦动效　[MapTile.vue](../../../workbench/web/src/components/map/MapTile.vue)
- [x] 右侧详情检查器　[MapInspector.vue](../../../workbench/web/src/components/map/MapInspector.vue)
- [x] 可收起侧边栏　[AppRoot.vue](../../../workbench/web/src/AppRoot.vue)
- [x] 大画布沉浸式浏览　[MapCanvas.vue](../../../workbench/web/src/components/map/MapCanvas.vue)
- [x] 键盘快捷操作　[AppRoot.vue](../../../workbench/web/src/AppRoot.vue)
- [x] 减少无意义装饰和重复卡片　[HomeView.vue](../../../workbench/web/src/views/HomeView.vue)
- [x] 避免所有页面同质化　[GitView.vue](../../../workbench/web/src/views/GitView.vue)
- [x] 不进行窄屏专项测试　[V4.md](V4.md)

## 十一、数据管理与性能 `P1`

- [x] 项目登记信息单一事实来源　[projects.json](../../../projects.json)
- [x] 统一架构关系数据模型　[insights.ts](../../../workbench/shared/insights.ts)
- [x] 文件变更增量扫描　[files.ts](../../../workbench/server/src/modules/insights/files.ts)
- [x] 扫描结果缓存与失效机制　[service.ts](../../../workbench/server/src/modules/insights/service.ts)
- [x] 大型目录自动排除　[files.ts](../../../workbench/server/src/modules/insights/files.ts)
- [x] 大文件按需读取　[mod.ts](../../../workbench/server/src/modules/git/mod.ts)
- [x] 后台分析不阻塞页面　[service.ts](../../../workbench/server/src/modules/insights/service.ts)
- [x] 历史快照管理　[BaselinesView.vue](../../../workbench/web/src/views/BaselinesView.vue)
- [x] 快照对比与清理　[workspace.ts](../../../scripts/workspace.ts)
- [x] 原始素材与代码分离　[AGENTS.md](../../../workbench/AGENTS.md)
- [x] 凭证及敏感内容隔离　[files.ts](../../../workbench/server/src/modules/insights/files.ts)
- [x] 防止任意路径读取与命令执行　[git-jobs.test.ts](../../../workbench/server/tests/git-jobs.test.ts)
- [x] 工作台继续仅限本机访问　[config.ts](../../../workbench/server/src/config.ts)

## 十二、验收与交付 `P0`

- [x] 全量类型检查　[package.json](../../../workbench/package.json)
- [x] Biome 检查　[biome.json](../../../workbench/biome.json)
- [x] 单元测试　[map.test.ts](../../../workbench/web/tests/map.test.ts)
- [x] 接口测试　[verify-v4.mjs](../../../scripts/verify-v4.mjs)
- [x] 关键边界与异常测试　[baselines.test.ts](../../../workbench/server/tests/baselines.test.ts)
- [x] 桌面端核心交互测试　[V4.md](V4.md)
- [x] 生产构建验证　[V4.md](V4.md)
- [x] Git 变更完整性检查　[V4.md](V4.md)
- [x] 原有工作台功能回归验证　[workflow.test.ts](../../../workbench/server/tests/workflow.test.ts)
- [x] AI 规则库回归验证　[rule-docs.test.js](../../../scripts/tests/rule-docs.test.js)
- [x] 更新 README 与使用说明　[README.md](../../../README.md)
- [x] 更新相关 AI 规则及可视化　[AGENTS.md](../../../workbench/AGENTS.md)
- [x] V4 最终验收报告　[V4.md](V4.md)
- [x] 遗留问题及限制清单　[V4.md](V4.md)

# Live2D Agent · 素材生产协议

## 当前入口

主方案为 [Live2D_Agent_Protocol_v2.md](attachments/material-production/Live2D_Agent_Protocol_v2.md)，文件名沿用用户要求，内容为审查后的 v2.1。先阅读协议与[审查结论](attachments/material-production/Live2D_Agent_Review_v2.md)；任务与产物均为 draft。

本方案仍是规划模板：175 个候选部件尚未确认角色适用性与几何。159 个栅格候选预留 27 页格位，另有 16 个 SVG 候选；可执行生图队列为空。取得角色母图、已有素材和实测锚点后，才能进入生产及接缝验收。

## 保留文件

| 文件 | 用途 |
| --- | --- |
| [attachments/material-production/Live2D_Agent_Protocol_v2.md](attachments/material-production/Live2D_Agent_Protocol_v2.md) | 当前生产协议，内容版本 v2.1 |
| [attachments/material-production/Live2D_Agent_Context_v2.md](attachments/material-production/Live2D_Agent_Context_v2.md) | 用户提供的当时讨论上下文，原文保留 |
| [attachments/material-production/Live2D_Agent_Review_v2.md](attachments/material-production/Live2D_Agent_Review_v2.md) | 问题、证据、修订结论与能力边界 |
| [attachments/material-production/live2d_asset_manifest.json](attachments/material-production/live2d_asset_manifest.json) | 权威候选清单与几何字段 |
| [attachments/material-production/live2d_asset_manifest.csv](attachments/material-production/live2d_asset_manifest.csv) | 派生盘点视图，包含 SVG 来源路径 |
| [attachments/material-production/live2d_generation_plan.json](attachments/material-production/live2d_generation_plan.json) | 栅格/SVG 候选及生图执行门槛 |
| [attachments/material-production/live2d_audit.mjs](attachments/material-production/live2d_audit.mjs) | 当前文件盘点与规范化 PNG 检查脚本 |
| [attachments/material-production/review.test.mjs](attachments/material-production/review.test.mjs) | 扫描器回归测试，仅依赖当前文件 |

## 来源与清理

来源为 ChatGPT 对话 [Live2D质量调研审查](https://chatgpt.com/c/6ae878d8-2688-83ec-bad9-62cef60a66dd) 及其 [分支](https://chatgpt.com/c/6ae8b677-4ea4-83ec-8b32-0efa2052e31c)，以及用户在 2026-11-03 提供的 `live2d_agent_spec_v2.zip` 和粘贴上下文。原始 ZIP 来源仍在用户下载目录；原素材清单的来源哈希保留在当前 JSON 的 origin 中。

按用户要求，工作台附件从 17 份精简为 8 份：移除被修订内容替代的旧版重复文件、原包副本、空示例扫描报告、一次性转换脚本和独立测试结果 JSON，当前 8 项同属 `attachments/material-production/` 自校验包；协议、数据、脚本按浏览用途分组。manifest.json 保留清理和路径调整事件；浏览页仅登记现存文件。

## 验证与使用

清理后重新运行 `node --test workbench/projects/live2d-agent-v2/attachments/material-production/review.test.mjs`：24 项通过，0 失败，0 跳过（Node.js 24.15.0）。测试使用临时合成素材，结果输出终端，不生成额外工作台文件。

清单、CSV 与计划覆盖相同的 175 个候选 ID；计划固定当前清单哈希。本地文档链接、工作台登记与文件完整性检查通过，浏览索引已更新。

脚本只覆盖文件和规范化 PNG 像素检查；真实角色几何、接缝、画风、PSD、Cubism 绑定和运行时性能尚未验收。

## 存储与备份

attachments 按既有规范默认不进入 Git，任务说明与清单可入库。当前 8 份附件均已落盘，无待落盘项；尚未指定外部备份位置，未另行备份。

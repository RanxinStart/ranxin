# Live2D Agent v2 · 素材生产协议

## 需求

将 Live2D Agent v2 素材生产方案及配套素材清单、格位计划、扫描脚本收录到当前项目工作台，并审查内容一致性与可执行性，按证据整理修订稿。原方案文件名保持为 `Live2D_Agent_Protocol_v2.md`；修订版单独保存。本任务不更新博客文章或正式工程规则。

## 当前方向

当前阅读入口为 [内容审查报告](attachments/review-v2.1/Live2D_Agent_Review_v2.md) 和 [v2.1 修订协议](attachments/review-v2.1/Live2D_Agent_Protocol_v2.1.md)。任务与产物均保持 draft。小部件使用 4×4（S4）预留格位，大部件使用 2×2（L2），超尺寸部件使用 XL1 兜底；这些配置需要真实角色和生成工具的实测结果才能变为执行计划。

已核对配套 JSON、CSV 与格位计划：包含 175 个唯一候选素材、28 页预留生图计划，其中 S4 为 112 个、L2 为 63 个，三份文件的素材 ID 集合一致。候选项全部为 unverified，不代表真实素材缺失或已生成。

## 来源与收录状态

来源为 ChatGPT 对话 [Live2D质量调研审查](https://chatgpt.com/c/6ae878d8-2688-83ec-bad9-62cef60a66dd) 及其 [分支 · Live2D质量调研审查](https://chatgpt.com/c/6ae8b677-4ea4-83ec-8b32-0efa2052e31c)，v2 回答消息 ID 为 `789d4efb-cb37-4f9a-b426-20ea19bebab7`。

2026-11-03 先从本机下载目录复制协议原件，保留内容及文件名；因当时无法取回云端配套附件，曾将四份配套文件登记为 pending。用户随后提供本机 `C:/Users/燃芯/Downloads/live2d_agent_spec_v2.zip` 与当时的粘贴上下文，现已补齐原件并将原 pending 记录更新为 saved，保留产物 ID、draft 状态及事件历史。

原始 ZIP 包含六个文件，其中协议与先前保存的版本 SHA-256 相同，不重复复制。ZIP 自带的扫描报告也原样收录，并明确标为历史示例。用户粘贴的上下文以 `Live2D_Agent_Context_v2.md` 保存，内容字节保持不变，仅整理文件名和扩展名；保留粘贴文本中的引用残片，作为方案来源资料。

| 附件路径 | 状态 | 用途 |
| --- | --- | --- |
| [attachments/Live2D_Agent_Protocol_v2.md](attachments/Live2D_Agent_Protocol_v2.md) | saved | 原始 v2 生产规划协议 |
| [attachments/live2d_asset_manifest.json](attachments/live2d_asset_manifest.json) | saved | 机器可读候选素材清单 |
| [attachments/live2d_asset_manifest.csv](attachments/live2d_asset_manifest.csv) | saved | 可人工查阅的素材清单 |
| [attachments/live2d_generation_plan.json](attachments/live2d_generation_plan.json) | saved | 4×4 / 2×2 预留格位计划 |
| [attachments/live2d_audit.mjs](attachments/live2d_audit.mjs) | saved | Node.js 文件级初步扫描脚本 |
| [attachments/live2d_audit_report.json](attachments/live2d_audit_report.json) | saved | 云端空示例目录的历史扫描报告 |
| [attachments/live2d_agent_spec_v2.zip](attachments/live2d_agent_spec_v2.zip) | saved | 用户提供的原始 ZIP，保留原目录结构 |
| [attachments/Live2D_Agent_Context_v2.md](attachments/Live2D_Agent_Context_v2.md) | saved | 用户提供的当时讨论上下文原文 |

以上八份原始附件逐项登记于 manifest.json，均已落盘，无待落盘项，内容保持不变。

## 内容审查与修订

2026-11-03 按用户要求补做内容审查。结论为：v2 的来源、坐标、无视觉能力边界等方向合理，但原扫描器存在伪 PNG 误判、SVG 短路最终 PNG 检查、覆盖同名报告、错误退出码、批准哈希不校验等问题；协议还存在几何字段并行、遮挡与父子关系混淆、蒙版目标缺失和候选拆分重叠等问题。全部几何未知是模板阶段的合理限制，不能臆造数据填满。

修订稿保存于 attachments/review-v2.1/，保留原 175 个 ID，增加适用性、来源哈希、统一几何及连接/互斥选择字段，原批量连接关系降为 hint；16 个 SVG 候选与 159 个栅格候选分开。27 页为栅格候选预留，可执行生图页为 0。未获得角色母图、尺寸、锚点和视觉证据前，不自动进入素材生产。

| 修订附件 | 用途 |
| --- | --- |
| [Live2D_Agent_Review_v2.md](attachments/review-v2.1/Live2D_Agent_Review_v2.md) | 内容审查结论、优先级、证据与官方资料核对 |
| [Live2D_Agent_Protocol_v2.1.md](attachments/review-v2.1/Live2D_Agent_Protocol_v2.1.md) | 完整修订协议与能力边界 |
| [live2d_asset_manifest.json](attachments/review-v2.1/live2d_asset_manifest.json) | 修订清单模板，175 个候选 ID 保留 |
| [live2d_asset_manifest.csv](attachments/review-v2.1/live2d_asset_manifest.csv) | 派生盘点视图，含 SVG 源路径 |
| [live2d_generation_plan.json](attachments/review-v2.1/live2d_generation_plan.json) | 栅格与 SVG 候选分离；实际生图队列为空 |
| [live2d_audit.mjs](attachments/review-v2.1/live2d_audit.mjs) | 修订的保守文件盘点脚本 |
| [prepare-review.mjs](attachments/review-v2.1/prepare-review.mjs) | 原模板的确定性处理步骤 |
| [review.test.mjs](attachments/review-v2.1/review.test.mjs) | 原问题复现与回归检查 |
| [review-validation.json](attachments/review-v2.1/review-validation.json) | Node.js 24.15.0 下 24 项通过、0 失败、0 跳过 |

这九份修订产物与八份原始附件均登记，合计 17 份。扫描器仍只做文件与规范化 PNG 像素检查，不实现几何抽取、接缝、PSD 或 Cubism 自动化。尚无真实角色输入可用于这些验收。

## 原始下载标识与使用说明

原聊天中的完整包下载标识为 `sandbox:/mnt/data/live2d_agent_spec_v2.zip`。单文件标识如下；这些 sandbox 路径只在原聊天的云端环境有效，不是本机路径：

```text
sandbox:/mnt/data/live2d_agent_spec/Live2D_Agent_Protocol_v2.md
sandbox:/mnt/data/live2d_agent_spec/live2d_asset_manifest.json
sandbox:/mnt/data/live2d_agent_spec/live2d_asset_manifest.csv
sandbox:/mnt/data/live2d_agent_spec/live2d_generation_plan.json
sandbox:/mnt/data/live2d_agent_spec/live2d_audit.mjs
```

协议原件内部存在简写 `generation_plan.json`，实际配套文件名为 `live2d_generation_plan.json`；本次收录保留原件。已检查扫描脚本源码：它读取传入项目根目录的 `live2d_asset_manifest.json`，按相对路径查找素材，并写出同目录下的 `live2d_audit_report.json`；不读取格位计划。

ZIP 自带报告的根目录为 `/mnt/data/live2d_agent_spec`，模型名为 `character_placeholder`，统计为 present=0、not_found=175、invalid=0。这是云端未放入真实素材的示例结果，不是本机或任何实际角色的素材盘点。收录阶段未运行扫描；内容审查阶段只在临时合成素材上复现原版问题并测试修订版，保留历史报告。后续真实角色应复制 v2.1 配套清单与脚本到独立工作目录，以该目录为参数运行。

## 收录验证

- 六份解包文件逐一核对 SHA-256，与用户 ZIP 内原始字节一致；原包与上下文的收录副本也核对来源文件哈希。
- JSON 与 CSV 均为 175 个素材；格位计划 28 页覆盖相同的 175 个唯一素材 ID，无重复或遗漏。
- 原脚本语法检查通过，内容审查又完成了原问题复现与修订版的 24 项行为测试；未对真实角色素材、接缝、PSD 或绑定作验收。
- 完成工作台完整性检查并重新生成索引；任务与全部产物保持 draft。

## 存储与备份

attachments 默认不进入 Git，任务说明与清单按现有规范保留。八份原始附件与九份修订产物均已本地保存；未指定外部备份位置，尚未另行备份。源文件不删除，不自动提交、推送或部署。

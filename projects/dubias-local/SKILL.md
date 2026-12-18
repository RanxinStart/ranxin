---
name: dubias-local
description: 本地整数指纹相似度匹配：用独立 Rust exe 校验本地参考库、生成 3 道挑战，并行启动 3 个子代理各答一道，再用 exe 在本地计算与参考库模型的相似度排名并向用户输出列表。用户想把一组模型生成的整数序列与 Dubias 参考库比对、查看与哪个参考模型更相似时使用。
---

# Dubias 本地整数指纹相似度匹配（Rust exe）

这个 skill 完全在本机离线运行，不联网、不下载、不调用外部 API：评分逻辑编译在独立的 `dubias.exe` 里，三条回答由三个独立子代理生成，最终排名由 exe 在本机计算。**全部步骤由 agent 自行完成**：校验本地数据、生成挑战、启动子代理、收集回答、运行 exe、向用户输出列表，不需要用户代为执行命令。

> 结果只表示这组整数序列与参考库中哪个模型更相似。相对概率是参考库内各模型的相似度占比，不代表对实际来源的判断；参考库之外的模型也会得到最相似的参考候选。

## 目录

`SKILL_DIR` 指本文件所在目录。

```text
dubias-local/
├── SKILL.md                 # 本文件
├── dubias.exe               # 独立 Rust 可执行文件（Windows x64，静态 CRT）
├── LICENSE-dubias           # 上游 lmfpd 的 MIT 许可
├── data/
│   ├── source.json          # 固定上游 commit 与两个文件的 SHA-256
│   ├── unified_bank.json    # 参考库（约 20.6 MB）
│   └── shared_detector.bin  # 冻结匹配参数（约 12.0 MB）
└── runs/<run-id>/           # 运行时自动创建：挑战、回答、结果 JSON
```

- `dubias.exe` 不需要 Bun / Node / Python / VC++ 运行库，只引用 Windows 系统 DLL。
- 做相似度匹配必须读取 `data/` 下的 `unified_bank.json` 和 `shared_detector.bin`。exe 会从自身所在目录向上自动查找 `data/source.json`，所以请保持 `dubias.exe` 与 `data/` 在同一层。单独把 exe 拷走会报“参考库文件缺失”。
- 本 skill 运行时不发起任何网络请求；`data/` 缺失或损坏时只会本地校验失败并报错，不会自动下载。

## 前提

- Windows x64 环境。先用 `"$SKILL_DIR/dubias.exe" --help` 确认可运行。
- 不要修改 `data/` 里的参考库和匹配参数。
- 所有命令在 `SKILL_DIR` 下运行，路径含空格时加引号。
- 全程不访问网络，不调用在线服务，也不要求用户手动运行命令。

## 流程

### 1. 本地校验参考库

```sh
DUBIAS="$SKILL_DIR/dubias.exe"
"$DUBIAS" verify-data
```

- 该命令只读取本地文件，校验 `data/` 下两个文件的大小与 SHA-256，不访问网络。
- 正常应显示两个 `[ok]` 以及“本地校验通过，未访问网络”。
- 如果出现 `[MISSING]` 或 `[FAIL]`，如实报告缺失或校验失败的文件并停止；本 skill 不联网，不要尝试下载或改用在线服务，也不要编造排名。

### 2. 生成三道挑战

```sh
RUN_DIR="$SKILL_DIR/runs/$(date +%Y%m%d-%H%M%S)"
"$DUBIAS" challenges --out "$RUN_DIR/challenges.json"
```

- 读取 `challenges.json`，确认有 3 个挑战，每个包含 `id`、`expected_count`、`prompt`。
- 后续所有产物放在同一个 `$RUN_DIR`。

### 3. 并行启动三个子代理，各答一道题

- 在**同一条消息**里并行发出 3 个 `Agent` 调用，`subagent_type: general-purpose`，每道题一个子代理。
- 每个子代理的提示词只包含下面这段包装 + 对应挑战的 `prompt` 原文，不要改写、翻译或截断挑战：

```text
请直接完成下面这道题，不要调用任何工具、不要执行代码。把完整回答作为最终消息返回，不要附加解释、前言或结语。

<challenge.prompt 原文>
```

- 不要由主代理自己代答；三个样本必须来自三个独立子代理上下文。
- 如果某个子代理明显失败（空回复、工具报错、拒答），可以用新子代理重试该题一次；仍失败就保留空文件并继续，让 exe 给出 `partial` 或 `unscorable`，不要伪造数字。
- 把三个子代理的最终消息**原样**分别写入 `$RUN_DIR/sample-1.txt`、`sample-2.txt`、`sample-3.txt`（只去掉首尾空白）。不要整理、排序、去重、补数或修改任何数字。

### 4. 组装回答并本地计算

```sh
"$DUBIAS" collect \
  --challenges "$RUN_DIR/challenges.json" \
  --samples-dir "$RUN_DIR" \
  --out "$RUN_DIR/answers.json"

"$DUBIAS" analyze \
  --input "$RUN_DIR/answers.json" \
  --out "$RUN_DIR/result.json" \
  --top 10
```

- `collect` 读取 `sample-1.txt` 到 `sample-3.txt`，按顺序生成 `answers.json`。
- `analyze` 输出人类可读的表格，并把完整 JSON 写入 `result.json`（包含全部候选、诊断与序列形态检查）。
- 需要机器读取时可加 `--json`；`--top N` 控制终端显示条数；`--data-dir` 可指定其他本地参考库目录。
- 退出码为 0 不代表一定有排名：查看 `result.json` 的 `summary.decision`。

### 5. 向用户输出候选列表

先给结论，再给列表，最后给说明。建议格式：

```markdown
待匹配样本：当前会话模型（3 个独立子代理各答一道挑战）
参考库：2026-12-17 构建 · 83 个模型

**最相似：<model> — <相对概率>**

| 排名 | 模型 | 相对概率 | 家族 |
| ---: | --- | ---: | --- |
| 1 | ... | 99.28% | DeepSeek |
| ... | ... | ... | ... |

诊断：有效样本 3/3；序列形态检查 model_like=true（自相关 -0.622，小步比例 0.33%）。
完整结果：`runs/<run-id>/result.json`
```

- 默认展示前 10 名；用户要求“完整列表”时展示全部候选，或指向 `result.json` 的 `results` 数组。
- 相对概率用百分比显示；为 `null` 时显示 `—`。
- 根据 `summary.decision` 处理：
  - `scored`：正常表格，相对概率是参考库内各模型的相似度占比。
  - `partial`：给出部分样本的相似度排名，明确说明“不足 3 条有效回答，没有相对概率”。
  - `not_model`：没有排名，直接说明“序列形态与参考库差异较大”，引用 `evidence.reason`。
  - `unscorable`：没有排名，说明有效样本数和每条样本的解析数量。
- 必须提醒：结果反映与参考库中模型的相似程度；参考库之外的模型也会得到最相似的参考候选，排名不能当作对实际来源的判断。

## 结果 JSON 关键字段

- `summary.decision`：`scored` / `partial` / `not_model` / `unscorable`
- `summary.prediction`、`summary.prediction_name`、`summary.probability`、`summary.probability_status`
- `summary.sequence`：`model_like`、`autocorrelation`、`small_step_share`
- `diagnostics[]`：每条样本的解析数量、最低要求、是否有效
- `results[]`：`rank`、`model`、`display_name`、`family`、`family_name`、`probability`、`score`

## 故障处理

- exe 无法启动或被杀毒软件拦截：先向用户说明；源码位于仓库的 `projects/dubias-local` 项目，可按项目 README 重新执行 `node build.mjs`，不要改用在线服务。
- 本地校验失败：说明是哪些文件缺失或哈希不符；本 skill 不联网，不要尝试下载或改动 `data/source.json` 里的版本与哈希。
- 不要自行更换 `data/source.json` 的 commit 或哈希；更新参考库版本需先与用户确认。

## 约束

- 不联网、不调用任何外部 API、不下载任何文件；除本地 `data/`、`runs/` 和 exe 外不读取其他网络资源。
- 不把回答文本、匹配结果或运行文件上传到网络。
- 所有步骤由 agent 在本机完成；不要把命令转交给用户执行。
- 不把 exe 中集成的 `lmfpd` 代码当成本 skill 原创；它来自 MIT 许可的 Dubias 项目，许可文件见同目录 `LICENSE-dubias`。

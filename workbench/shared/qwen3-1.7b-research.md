# Qwen3 1.7B 本地模型调研

核对日期：2026-12-30。工作台现已接入 Bun 本地文本对话适配器。

## 用途与发行版本

Qwen3-1.7B 是约 17 亿参数的文本生成模型，适合中文及多语言的简短对话、摘要、改写等任务；输入和输出都是文本，不支持直接输入图片或音频。模型支持思考和非思考模式，简单任务可考虑后者降低等待。它可能出错或编造事实，复杂推理与代码需人工核对。[Qwen 官方模型卡](https://huggingface.co/Qwen/Qwen3-1.7B)。

官方原始发行版为 Qwen/Qwen3-1.7B，Apache-2.0，固定版本 `70d244cc86ccca08cf5af4e1e306ecf908b1ad5e`，BF16 safetensors 分为两片。以下字节数和 SHA-256 来自 Hugging Face 文件元数据，并非本机下载后计算：

| 原始权重文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| model-00001-of-00002.safetensors | 3,441,185,608 | `169ad53ec313c3a34b06c0809216e4fc072cce444a5d4ff2b59690d064130ed5` |
| model-00002-of-00002.safetensors | 622,329,984 | `912becff8d60672aa8628ef08c05898d9adf17c2ad4ae3caf99b065622fdeff9` |

[固定版本文件及元数据](https://huggingface.co/api/models/Qwen/Qwen3-1.7B/revision/70d244cc86ccca08cf5af4e1e306ecf908b1ad5e?blobs=true)。运行原始权重还需配置、分词器等文件，上表仅为权重。

## 工作台登记版本和运行方式

为降低本地资源需求，清单登记的是第三方 ggml-org 从官方模型转换的 Q4_K_M GGUF，并非 Qwen 原始权重发行文件。[转换版模型卡](https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF)标注 Apache-2.0；固定版本 `daeb8e2d528a760970442092f6bf1e55c3b659eb`：

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| Qwen3-1.7B-Q4_K_M.gguf | 1,282,439,264 | `d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5` |

字节数及哈希来自[固定版本元数据](https://huggingface.co/api/models/ggml-org/Qwen3-1.7B-GGUF/revision/daeb8e2d528a760970442092f6bf1e55c3b659eb?blobs=true)。工作台通过现有 node-llama-cpp 本机绑定由 Bun 加载模型，支持 CPU 和 CUDA，无需额外推理服务；服务使用回环端口 23634。窗口保存当前对话上下文，关闭或选择新对话后清空。工作流支持纯文本单次输入和 JSON 多轮消息。

## 资源和耗电

- **估算，非实测**：Q4 权重本身约 1.28 GB；短上下文起步可预留约 3–4 GB 空闲内存，实际还要考虑运行时、KV 缓存和操作系统。GPU 运行的显存与 CPU/GPU 分层取决于设备和配置；长上下文会显著增加需求。原始 BF16 两片共 4,063,515,592 字节，不含运行开销。
- **示例估算，非型号功率**：假设整机推理时平均从插座取电 50 W，持续 1 小时约 0.05 kWh（度），持续 10 小时约 0.5 度。50 W 是计算假设，不是该模型或本机的实测值；实际功耗取决于整机、负载和运行时间。若需模型增加的耗电量，应测量推理与空闲状态的插座功率差后乘以运行时间。
- 模型已在本机下载并校验 SHA-256；显存/内存峰值和插座功率尚未实测。

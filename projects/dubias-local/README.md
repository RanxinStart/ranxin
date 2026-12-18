# dubias-local

本地运行的 Dubias 整数指纹相似度匹配 skill：把三条模型回答中的整数序列与本地参考库比较，给出与哪个参考模型更相似的排名。仓库里保留 Rust 源码，构建后把可直接使用的 skill 包放到 `dist/`。

## 结构

```text
projects/dubias-local/
├── SKILL.md                  # skill 说明（构建时复制到 dist）
├── README.md
├── Cargo.toml / Cargo.lock   # Rust CLI 工程
├── rust-toolchain.toml       # 固定 Rust 1.92.0
├── .cargo/config.toml        # 静态链接 MSVC CRT（+crt-static）
├── build.mjs                 # 构建与组装 dist
├── src/main.rs               # CLI：verify-data / challenges / collect / analyze
├── crates/lmfpd/             # vendored Dubias Rust SDK 0.3.0（MIT）
├── data/
│   ├── source.json           # 上游 commit 与文件 SHA-256（入库）
│   ├── unified_bank.json     # 参考库，约 20.6 MB（不入库）
│   └── shared_detector.bin   # 冻结匹配参数，约 12.0 MB（不入库）
└── dist/                     # 构建产物（不入库）
    ├── SKILL.md
    ├── dubias.exe
    ├── LICENSE-dubias
    └── data/
        ├── source.json
        ├── unified_bank.json
        └── shared_detector.bin
```

## 构建

要求：Windows x64、Rust 1.92.0（`rustup` 按 `rust-toolchain.toml` 自动选择）、Node.js 22+（仅构建脚本使用）。

```sh
node build.mjs
```

脚本会：

1. 检查 `data/` 两个参考库文件；仅在缺失或哈希不符时从 `data/source.json` 的固定 URL 补齐并校验（这是构建阶段，不属于 skill 运行）；
2. 执行 `cargo build --release`；
3. 清空并重新生成 `dist/`：复制 `SKILL.md`、`dubias.exe`、`LICENSE-dubias` 和 `data/` 里的三个文件；
4. 运行 `dist/dubias.exe verify-data` 做本地路径与哈希自检。

`dist/` 就是可直接复制到 `~/.workbuddy/skills/dubias-local/` 的 skill 包。

## 运行与离线边界

`dist/` 里的 skill 运行时不联网、不下载、不调用任何外部 API，也不需要 Node、Bun、Python 或 VC++ 运行库：

```sh
dist/dubias.exe verify-data
dist/dubias.exe challenges --out runs/challenges.json
dist/dubias.exe collect --challenges runs/challenges.json --samples-dir runs --out runs/answers.json
dist/dubias.exe analyze --input runs/answers.json --out runs/result.json --top 10
```

- `verify-data` 只校验本地 `data/` 文件存在性、大小和 SHA-256，不访问网络。
- `analyze` 只从本地 `data/` 读取参考库并计算，不发起网络请求。
- `dubias.exe` 必须与 `data/` 放在同一层；exe 会从自身目录向上查找 `data/source.json`。
- 完整流程（含三个子代理采样与结果输出）见 [SKILL.md](SKILL.md)。

## 来源与许可

- `crates/lmfpd` 来自 [Ikaleio/dubias](https://github.com/Ikaleio/dubias) 的 `sdk/rust`，固定在 commit `99c77bca4a9e07c9d17b9f3e44fd0c274e3356b7`，版本 0.3.0，MIT 许可。
- 仅将 `ureq` 的 TLS 后端改为 `native-tls`（Windows Schannel）以简化 Windows 构建；评分代码未改。

## 已验证

- 同一组三条回答（327 / 299 / 304 个整数）下，Rust exe 与 TypeScript 版 83 个候选顺序完全一致，最大相对概率差 `1.8e-17`，最大分数差 `1.4e-14`。
- 最相似候选为 `deepseek-v4.1-flash-1214`，相对概率 99.28%；参考库构建于 2026-12-17，共 83 个模型。
- `verify-data` 的本地校验路径与 `analyze` 的完整排名路径（合成序列冒烟测试）均通过。

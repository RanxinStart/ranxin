# Tauri 命令规范 (Tauri Commands Standards)

> 本文档定义 YouGuan 项目中 Tauri 2 命令的编写规范。所有 `src-tauri/src/**` 下的 Rust 代码与 `src/rust/*.ts` 下的封装**必须**遵守本规范。

---

## 1. 命令签名规范

### 1.1 必须 async + spawn_blocking

```rust
// ✅ 正确：async + spawn_blocking
#[tauri::command]
pub async fn read_game_file(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        std::fs::read_to_string(&path).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ❌ 错误：同步命令会阻塞 Tauri 主线程
#[tauri::command]
pub fn read_game_file_bad(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}
```

**[ALWAYS]** 所有命令**必须** `async`
**[ALWAYS]** 耗时操作（文件 IO、进程启动、网络、CDP）**必须** `tokio::task::spawn_blocking`
**[NEVER]** **禁止**在 Tauri 主线程执行同步 IO

### 1.2 错误处理

- **[ALWAYS]** 命令返回 `Result<T, String>`，错误转为 `String` 便于前端处理
- **[ALWAYS]** 前端调用处**必须** `try/catch`
- **[ALWAYS]** 错误通过 `useMessage().error()` 或 `usePopupWindowsDialog` 反馈

---

## 2. 超时规范

### 2.1 TCP 连接超时

```rust
use std::time::Duration;
use tokio::net::TcpStream;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

const CONNECT_TIMEOUT: Duration = Duration::from_millis(800);
const READ_WRITE_TIMEOUT: Duration = Duration::from_millis(1500);

pub async fn connect_with_timeout(addr: &str) -> Result<TcpStream, String> {
    let stream = tokio::time::timeout(CONNECT_TIMEOUT, TcpStream::connect(addr))
        .await
        .map_err(|_| format!("连接超时: {}", addr))?
        .map_err(|e| e.to_string())?;

    stream.set_nodelay(true).ok();
    Ok(stream)
}
```

**[ALWAYS]** TCP 连接**必须**配置 `800ms connect timeout` + `1500ms read/write timeout`
**[ALWAYS]** 超时必须返回明确错误，**禁止**无限等待

### 2.2 文件操作超时

- 一般文件读写：`1500ms` 超时
- 大文件复制：`5000ms` 超时
- 进程启动：`3000ms` 超时

---

## 3. 文件修改与备份回滚

### 3.1 游戏文件修改流程

修改游戏文件（`package.json`、`index.html` 等）**必须**遵循备份-修改-还原三段式：

```rust
const BAK_SUFFIX: &str = ".cirno.bak";

// 1. 备份
pub fn backup_file(path: &Path) -> Result<(), String> {
    let bak_path = format!("{}{}", path.to_string_lossy(), BAK_SUFFIX);
    if !bak_path.exists() {
        std::fs::copy(path, &bak_path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// 2. 修改（写入新内容）
pub fn modify_file(path: &Path, content: &str) -> Result<(), String> {
    std::fs::write(path, content).map_err(|e| e.to_string())
}

// 3. 还原（游戏关闭时调用）
pub fn restore_file(path: &Path) -> Result<(), String> {
    let bak_path = format!("{}{}", path.to_string_lossy(), BAK_SUFFIX);
    if Path::new(&bak_path).exists() {
        std::fs::copy(&bak_path, path).map_err(|e| e.to_string())?;
        std::fs::remove_file(&bak_path).map_err(|e| e.to_string())?;
    }
    Ok(())
}
```

**[ALWAYS]** 修改前**必须**备份为 `.cirno.bak`
**[ALWAYS]** 游戏关闭后**必须**还原原文件
**[ALWAYS]** 操作失败时**必须**回滚（恢复备份）

### 3.2 注入脚本规范

- **[ALWAYS]** 注入脚本**必须**通过外部 `cirno-mod.js` 文件链接到 `www/index.html`
- **[NEVER]** **禁止**内联 JavaScript 到 `index.html`
- **[ALWAYS]** 注入的 `<script>` 标签**必须**有明确标识（如 `data-cirno="true"`），便于后续清理
- **[ALWAYS]** 注入是**默认行为**：检测到 MV/MZ 结构就注入，不依赖用户开关；游戏退出（`onAfterEnd`）**必须**立即还原并删除 `cirno-mod.js`

---

## 4. 命令注册与封装

### 4.1 Rust 端注册

```rust
// src-tauri/src/lib.rs
use tauri::generate_handler;

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(generate_handler![
            fs_utils::read_game_file,
            fs_utils::write_game_file,
            fs_utils::start_program,
            cirno_mod::cdp::connect_cdp,
            // ... 所有命令必须在此注册
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

### 4.2 TypeScript 封装层

```typescript
// src/rust/fs.ts
import { invoke } from "@tauri-apps/api/core";

export async function readGameFile(path: string): Promise<string> {
  return invoke<string>("read_game_file", { path });
}

export async function removeFile(path: string): Promise<void> {
  return invoke<void>("remove_file", { path });
}
```

**[ALWAYS]** 前端**必须**通过 `src/rust/*.ts` 封装调用，**禁止**直接 `invoke`
**[ALWAYS]** 封装函数**必须**有明确 TypeScript 类型
**[ALWAYS]** 函数名用 camelCase，Rust 命令用 snake_case，Tauri 自动转换

---

## 5. 性能规范

### 5.1 序列化

- **[NEVER]** **禁止**在前端通过 `JSON.stringify` + `safeStr` 同步序列化大对象（会阻塞主线程）
- **[ALWAYS]** 大对象序列化**必须**用流式或分块处理
- **[ALWAYS]** Rust 端序列化用 `serde_json`，避免手动拼接

### 5.2 进程管理

- **[ALWAYS]** 启动游戏进程**必须**记录 PID，便于关闭
- **[ALWAYS]** 进程关闭**必须**通知前端更新 `GameItem.running` 状态
- **[ALWAYS]** 主程序退出时**必须**清理所有子进程

---

## 6. 相关文件

- [`src-tauri/src/lib.rs`](../../src-tauri/src/lib.rs)：命令注册入口
- [`src-tauri/src/utils/fs_utils.rs`](../../src-tauri/src/utils/fs_utils.rs)：文件系统命令实现
- [`src-tauri/src/tools/cirno_mod/`](../../src-tauri/src/tools/cirno_mod/)：Cirno 编辑器 CDP 命令
- [`src/rust/fs.ts`](../../src/rust/fs.ts)：前端封装层

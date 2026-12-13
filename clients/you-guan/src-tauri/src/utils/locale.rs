//! 以日语 locale 启动子进程（通过 LocaleEmulator 的 LeCreateProcess）。
//!
//! ## 当前方案：独立 jp_launcher.exe + LeCreateProcess
//! spawn 独立的 `jp_launcher.exe`（x86 binary），由它加载 LocaleEmulator 的
//! `LoaderDll.dll` 并调用 `LeCreateProcess` 启动游戏。这样：
//! 1. **避免 LE 污染主进程** —— `LeCreateProcess` 会在调用方进程中加载
//!    `LocaleEmulator.dll` 做 hook 初始化，直接在 Tauri 主进程调用会导致
//!    主进程被 LE 污染（locale hook、字体替换等副作用）。独立 binary 完成
//!    启动后立即等待游戏退出，污染隔离在子进程中。
//! 2. **架构匹配** —— LE 2.5.0.1 仅提供 x86 DLL，`jp_launcher.exe` 编译为
//!    x86 才能加载 `LoaderDll.dll` 并调用其导出函数。
//! 3. **patch 时序可靠** —— LE 内部通过 `NtCreateProcessEx` + 早期 hook 实现
//!    locale 模拟，patch 在子进程任何用户代码执行前生效，避免了自研 DLL
//!    注入方案的 `STATUS_DLL_NOT_FOUND (0xC0000137)` 闪退问题。
//!
//! ## 资源管理（嵌入 + 首次释放）
//! - `jp_launcher.exe`（build.rs 编译）/ `LoaderDll.dll` / `LocaleEmulator.dll`
//!   三文件通过 `include_bytes!` 在编译时嵌入主 exe（共 ~182KB）
//! - 首次运行时自动释放到 `YouGuan.exe` 同级目录
//! - 每次启动前比较嵌入字节与已释放文件，不一致时覆盖更新
//!   （jp_launcher.rs 源码改动后 build.rs 重新编译 → include_bytes! 内容变化 → 自动覆盖）
//! - 覆盖失败（文件被占用，如多个游戏同时运行）时跳过，沿用已有版本
//!
//! ## 历史方案（已废弃）
//! 1. ~~`PROC_THREAD_ATTRIBUTE_LOCALE_ID`~~ —— Windows 内核从未实现对该属性
//!    的支持，所有版本都返回 `ERROR_INVALID_PARAMETER (87)`。详见 AGENTS.md #22。
//! 2. ~~自研 DLL 注入~~ —— `CREATE_SUSPENDED` + `CreateRemoteThread(LoadLibraryW)`
//!    注入自研 DLL，DLL 内 inline patch 6 个 locale API。问题：ResumeThread 后
//!    到 patch 生效之间有短暂窗口，游戏代码可能在 patch 生效前调用 locale API
//!    加载资源 DLL，导致 `STATUS_DLL_NOT_FOUND (0xC0000137)` 闪退。
//! 3. ~~Tauri resources 打包~~ —— 三文件通过 `bundle.resources` 打包，运行时
//!    用 `BaseDirectory::Resource` 获取路径。已改为 include_bytes! 嵌入方案，
//!    消除对 resources/ 目录的运行时依赖，实现单 exe 分发。
//!
//! ## 架构约束
//! `#[tauri::command]` 必须放在顶层 wrapper 上而非 imp 子模块内，
//! 否则 `tauri::generate_handler!` 宏展开时找不到 `__cmd__xxx` 内部符号。
//! imp 子模块只提供纯 async fn 实现，由顶层 wrapper 委托调用。

use tauri::AppHandle;

/// 以日语 locale 启动子进程。
///
/// 通过 spawn `jp_launcher.exe` 调用 LocaleEmulator 的 `LeCreateProcess`，
/// 解决日文游戏在非日文系统下的乱码问题。仅 Windows 平台有效。
///
/// `locale_id` 参数保留以兼容前端调用签名，实际固定为日语（0x0411）。
#[tauri::command]
pub async fn fs_start_program_with_locale(
    app: AppHandle,
    path: String,
    args: Vec<String>,
    locale_id: u32,
) -> Result<(), String> {
    imp::fs_start_program_with_locale(app, path, args, locale_id).await
}

#[cfg(windows)]
mod imp {
    use std::path::{Path, PathBuf};

    use tauri::AppHandle;
    use tauri_plugin_fs::FsExt;

    // LE 资源嵌入主 exe（include_bytes! 在编译时嵌入）
    // jp_launcher.exe 由 build.rs 编译生成，两个 dll 为预编译二进制
    const JP_LAUNCHER_EXE: &[u8] = include_bytes!("../../resources/le/jp_launcher.exe");
    const LOADER_DLL: &[u8] = include_bytes!("../../resources/le/LoaderDll.dll");
    const LOCALE_EMULATOR_DLL: &[u8] = include_bytes!("../../resources/le/LocaleEmulator.dll");

    pub async fn fs_start_program_with_locale(
        app: AppHandle,
        path: String,
        args: Vec<String>,
        // 保留参数兼容前端，jp_launcher 内部已硬编码日语 locale
        _locale_id: u32,
    ) -> Result<(), String> {
        // 1. 路径校验 + 权限处理
        //    直接操作 fs_scope 而非调用 fs_utils::fs_add_permission：
        //    后者是 #[tauri::command] 包装层，直接调用会触发 Tauri 命令宏开销
        //    canonicalize 会同时验证路径存在，失败时给出友好错误
        let path_buf = PathBuf::from(&path);
        let normalized = match path_buf.canonicalize() {
            Ok(c) => c,
            Err(_) => return Err(format!("路径无效或不存在: {}", path)),
        };
        if !normalized.is_file() {
            return Err(format!("目标不是文件: {}", normalized.display()));
        }
        let scope = app.fs_scope();
        scope
            .allow_file(&normalized)
            .map_err(|e| format!("添加权限失败: {}", e))?;

        // 2. 确保 LE 资源已释放到 YouGuan.exe 同级目录
        //    首次运行时释放；jp_launcher.rs 源码更新后（build.rs 重新编译）
        //    嵌入字节变化，通过字节比较检测并覆盖更新
        let exe_dir = std::env::current_exe()
            .map_err(|e| format!("获取主程序路径失败: {}", e))?
            .parent()
            .ok_or("无法获取主程序所在目录")?
            .to_path_buf();
        let launcher_path = exe_dir.join("jp_launcher.exe");
        ensure_le_resources(&exe_dir, &launcher_path)?;

        // 3. 构建 spawn 命令
        //    命令行：jp_launcher.exe <game_path> [game_args...]
        //    jp_launcher 内部会：
        //      a. LoadLibraryW(LoaderDll.dll)
        //      b. GetProcAddress(LeCreateProcess)
        //      c. 配置 LEB（日文 locale：932/0x0411/SHIFTJIS_CHARSET/UTC+9）
        //      d. LeCreateProcess 启动游戏
        //      e. WaitForSingleObject 等待游戏退出
        //      f. 以游戏退出码退出
        let mut cmd = tokio::process::Command::new(&launcher_path);
        cmd.arg(&path);
        for arg in &args {
            cmd.arg(arg);
        }
        // 设置工作目录为 exe 同级目录（确保 LoadLibraryW 能找到 DLL）
        cmd.current_dir(&exe_dir);
        // 捕获 stderr（jp_launcher 错误信息会通过 stderr 输出，用于区分
        // launcher 错误和游戏崩溃）
        cmd.stderr(std::process::Stdio::piped());
        cmd.stdout(std::process::Stdio::null());
        cmd.stdin(std::process::Stdio::null());

        // 4. spawn jp_launcher.exe
        let child = cmd
            .spawn()
            .map_err(|e| format!("启动 jp_launcher.exe 失败 ({}): {}", launcher_path.display(), e))?;

        // 5. 等待 jp_launcher.exe 退出
        //    jp_launcher.exe 内部会等待游戏退出，所以这里实际上是等待游戏退出
        //    tokio::process::Child::wait_with_output 是 async 的，不阻塞 tokio runtime
        let output = child
            .wait_with_output()
            .await
            .map_err(|e| format!("等待 jp_launcher.exe 退出失败: {}", e))?;

        // 6. 处理退出码
        //    - 退出码 0：游戏正常退出
        //    - 退出码非 0 且有 stderr：jp_launcher 自身错误（DLL 加载失败等）
        //    - 退出码非 0 且无 stderr：游戏异常退出（jp_launcher 已成功启动游戏）
        match output.status.code() {
            Some(0) => Ok(()),
            Some(code) => {
                let stderr = String::from_utf8_lossy(&output.stderr);
                let stderr_trimmed = stderr.trim();
                if !stderr_trimmed.is_empty() {
                    // jp_launcher 自身错误（有 stderr 输出）
                    Err(format!(
                        "jp_launcher 启动失败 (exit={}): {}",
                        code, stderr_trimmed
                    ))
                } else {
                    // 游戏异常退出（无 stderr 输出，jp_launcher 已成功启动游戏）
                    Err(format!("游戏异常退出码: {}", code))
                }
            }
            None => Err("jp_launcher.exe 被信号终止（未获取到退出码）".to_string()),
        }
    }

    /// 确保 LE 三文件已释放到 exe 同级目录。
    ///
    /// - 文件不存在 → 释放（首次运行）
    /// - 文件存在但字节与嵌入版本不一致 → 覆盖更新（jp_launcher.rs 改动后）
    /// - 覆盖失败（文件被占用）→ 若旧版本已存在则跳过，沿用已有版本
    fn ensure_le_resources(exe_dir: &Path, launcher_path: &Path) -> Result<(), String> {
        let need_release = !launcher_path.exists()
            || std::fs::read(launcher_path)
                .map(|existing| existing.as_slice() != JP_LAUNCHER_EXE)
                .unwrap_or(true);

        if !need_release {
            return Ok(());
        }

        write_file_safely(launcher_path, JP_LAUNCHER_EXE)?;
        write_file_safely(&exe_dir.join("LoaderDll.dll"), LOADER_DLL)?;
        write_file_safely(&exe_dir.join("LocaleEmulator.dll"), LOCALE_EMULATOR_DLL)?;
        Ok(())
    }

    /// 写入文件，若目标已存在且被占用（游戏运行中）则忽略错误沿用旧版本。
    fn write_file_safely(path: &Path, data: &[u8]) -> Result<(), String> {
        match std::fs::write(path, data) {
            Ok(()) => Ok(()),
            Err(_) if path.exists() => Ok(()), // 已存在（可能被占用），沿用旧版本
            Err(e) => Err(format!("释放 LE 资源失败 ({}): {}", path.display(), e)),
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use tauri::AppHandle;

    pub async fn fs_start_program_with_locale(
        _app: AppHandle,
        _path: String,
        _args: Vec<String>,
        _locale_id: u32,
    ) -> Result<(), String> {
        Err("jp_locale 功能仅在 Windows 平台可用".to_string())
    }
}

//! YouGuan 引擎插件：Unity
//!
//! 只做一件事：**认目录**。Unity 的文件指纹很稳定，不需要启动游戏、不读引擎数据库：
//!
//! | 指纹 | 置信度 | 说明 |
//! |---|---|---|
//! | `UnityCrashHandler64.exe` | 0.98 | 用户指定的判据，64 位播放器自带的崩溃处理器 |
//! | `UnityCrashHandler32.exe` | 0.95 | 32 位播放器 |
//! | `UnityPlayer.dll` | 0.92 | 播放器本体，删掉崩溃处理器也还在 |
//! | `*_Data/globalgamemanagers` | 0.85 | 数据目录，导出工程也保留 |
//! | `GameAssembly.dll` | 0.80 | IL2CPP 后端（单独出现时仍可判定） |
//!
//! 能力上**只声明 `engine.probe`**：Unity 的资源在 assets / il2cpp 里，
//! 解包、取词、回写都还没实现。宿主会把「翻译」「编辑器」入口置灰并说明原因——
//! 这比假装支持、点进去报错要诚实。
//!
//! 已知边界：
//! - 只扫游戏目录与一层子目录。Unity 的启动文件永远和 exe 同级，
//!   再往下深挖只会把「合集包里塞了另一个 Unity 游戏」误判成本体。
//! - `*_Data` 必须带 `globalgamemanagers` 或 `resources.assets` 才算，
//!   空目录不算（避免把普通 `xxx_Data` 目录认成 Unity）。
//!
//! 【实测】3 个真实样本：
//! - 64 位 IL2CPP 包：`UnityCrashHandler64.exe` + `UnityPlayer.dll` + `GameAssembly.dll` → 0.98
//! - 32 位 Mono 包：`UnityCrashHandler32.exe` + `UnityPlayer.dll` + `*_Data/globalgamemanagers` → 0.95
//! - 同机的 RPG Maker MZ 包：`matched: false`，没有误判

use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use youguan_plugin_sdk as sdk;

const PLUGIN_ID: &str = "unity";
const ENGINE_ID: &str = "unity";
const DISPLAY_NAME: &str = "Unity";
const VERSION: &str = env!("CARGO_PKG_VERSION");

/// RPC 方法：只有探测。没有 unpack / collect / apply。
const CAPABILITIES: [&str; 1] = ["probe"];

fn main() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = stdout.lock();
    let mut lines = stdin.lock().lines();

    while let Some(Ok(line)) = lines.next() {
        let line = line.trim().to_string();
        if line.is_empty() {
            continue;
        }
        let req: sdk::RpcRequest = match serde_json::from_str(&line) {
            Ok(r) => r,
            Err(e) => {
                emit(
                    &mut out,
                    &sdk::RpcResponse::err(
                        0,
                        sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("请求不是合法 JSON: {e}")),
                    ),
                );
                continue;
            }
        };
        let stop = req.method == "shutdown";
        let resp = dispatch(req, &mut out);
        emit(&mut out, &resp);
        if stop {
            break;
        }
    }
}

fn emit<W: Write>(w: &mut W, r: &sdk::RpcResponse) {
    if let Ok(s) = serde_json::to_string(r) {
        let _ = writeln!(w, "{s}");
        let _ = w.flush();
    }
}

fn dispatch<W: Write>(req: sdk::RpcRequest, _out: &mut W) -> sdk::RpcResponse {
    let id = req.id;
    let res: Result<Value, sdk::RpcError> = match req.method.as_str() {
        "hello" => Ok(json!({
            "pluginId": PLUGIN_ID,
            "engineId": ENGINE_ID,
            "apiVersion": sdk::API_VERSION,
            "version": VERSION,
            "capabilities": CAPABILITIES,
        })),
        "probe" => cmd_probe(&req.params),
        "shutdown" => Ok(json!({ "ok": true })),
        other => Err(sdk::RpcError::new(
            sdk::E_UNKNOWN_METHOD,
            format!("未实现的能力: {other}（已实现: {CAPABILITIES:?}）"),
        )),
    };

    match res {
        Ok(v) => sdk::RpcResponse::ok(id, v),
        Err(e) => sdk::RpcResponse::err(id, e),
    }
}

fn param_str(params: &Value, key: &str) -> Result<String, sdk::RpcError> {
    params
        .get(key)
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("缺少参数 {key}")))
}

fn cmd_probe(params: &Value) -> Result<Value, sdk::RpcError> {
    let dir = PathBuf::from(param_str(params, "gameDir")?);
    if !dir.is_dir() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("gameDir 不是目录: {}", dir.display()),
        ));
    }
    probe(&dir)
}

/// 扫出来的 Unity 标志文件。全部是「找到就记下」，最终由 `probe` 决定置信度。
#[derive(Default)]
struct Marks {
    crash64: Option<PathBuf>,
    crash32: Option<PathBuf>,
    player_dll: Option<PathBuf>,
    game_assembly: Option<PathBuf>,
    /// `*_Data/globalgamemanagers`
    managers: Option<PathBuf>,
    /// `*_Data/resources.assets`（导出工程可能没有 globalgamemanagers）
    assets: Option<PathBuf>,
    /// `*_Data/Managed`（Mono 后端的脚本目录）
    managed: Option<PathBuf>,
}

/// 只扫 `dir` 与一层子目录。Unity 的启动文件永远和 exe 同级。
fn scan(dir: &Path, depth: usize, marks: &mut Marks) {
    if depth == 0 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };

        if file_type.is_dir() {
            let lower = name.to_ascii_lowercase();
            if lower.ends_with("_data") {
                // 只有带数据文件才算，空目录不算（避免把普通 xxx_Data 认成 Unity）
                let managers = path.join("globalgamemanagers");
                if managers.is_file() {
                    marks.managers.get_or_insert(managers);
                }
                let assets = path.join("resources.assets");
                if assets.is_file() {
                    marks.assets.get_or_insert(assets);
                }
                let managed = path.join("Managed");
                if managed.is_dir() {
                    marks.managed.get_or_insert(managed);
                }
            }
            scan(&path, depth - 1, marks);
            continue;
        }

        match name.to_ascii_lowercase().as_str() {
            "unitycrashhandler64.exe" => {
                marks.crash64.get_or_insert(path);
            }
            "unitycrashhandler32.exe" => {
                marks.crash32.get_or_insert(path);
            }
            "unityplayer.dll" => {
                marks.player_dll.get_or_insert(path);
            }
            "gameassembly.dll" => {
                marks.game_assembly.get_or_insert(path);
            }
            _ => {}
        }
    }
}

/// 把绝对路径压成相对 `root` 的可读形式，证据里不出现整条安装路径。
fn rel(root: &Path, p: &Path) -> String {
    p.strip_prefix(root)
        .unwrap_or(p)
        .to_string_lossy()
        .replace('\\', "/")
}

/// 按目录特征认 Unity。**只读结构，不执行游戏、不改任何文件。**
fn probe(game_dir: &Path) -> Result<Value, sdk::RpcError> {
    let mut marks = Marks::default();
    scan(game_dir, 2, &mut marks);

    let mut evidence: Vec<String> = Vec::new();
    let mut matched = false;
    let mut confidence = 0.0f32;

    if let Some(p) = &marks.crash64 {
        matched = true;
        confidence = 0.98;
        evidence.push(format!("找到 {}", rel(game_dir, p)));
    }
    if let Some(p) = &marks.crash32 {
        matched = true;
        confidence = confidence.max(0.95);
        evidence.push(format!("找到 {}", rel(game_dir, p)));
    }
    if let Some(p) = &marks.player_dll {
        matched = true;
        confidence = confidence.max(0.92);
        evidence.push(format!("找到 {}", rel(game_dir, p)));
    }
    if let Some(p) = &marks.managers {
        matched = true;
        confidence = confidence.max(0.85);
        evidence.push(format!("找到 {}", rel(game_dir, p)));
    }
    if let Some(p) = &marks.assets {
        matched = true;
        confidence = confidence.max(0.82);
        evidence.push(format!("找到 {}", rel(game_dir, p)));
    }
    if let Some(p) = &marks.game_assembly {
        matched = true;
        confidence = confidence.max(0.80);
        evidence.push(format!("找到 {}（IL2CPP 后端）", rel(game_dir, p)));
    }
    if let Some(p) = &marks.managed {
        evidence.push(format!("{}（Mono 脚本目录）", rel(game_dir, p)));
    }

    if !matched {
        return Ok(json!({
            "matched": false,
            "engineId": ENGINE_ID,
            "displayName": DISPLAY_NAME,
            "confidence": 0.0,
            "evidence": evidence,
            "reason": "没找到 Unity 标志文件（UnityCrashHandler64.exe / UnityPlayer.dll / *_Data/globalgamemanagers）",
        }));
    }

    // 后端变体：IL2CPP 看 GameAssembly.dll，Mono 看 Managed/ 或 resources.assets
    let variant = if marks.game_assembly.is_some() {
        Some("il2cpp")
    } else if marks.managed.is_some() || marks.assets.is_some() || marks.managers.is_some() {
        Some("mono")
    } else {
        None
    };
    if let Some(v) = variant {
        evidence.push(format!("脚本后端：{v}"));
    }

    let result = sdk::ProbeResult {
        matched,
        engine_id: ENGINE_ID.to_string(),
        display_name: DISPLAY_NAME.to_string(),
        confidence,
        evidence,
        variant: variant.map(|v| v.to_string()),
        reason: None,
    };
    serde_json::to_value(result)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化探测结果失败: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!(
            "yg_unity_{tag}_{}_{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn touch(p: &Path) {
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(p, b"x").unwrap();
    }

    fn probe_of(dir: &Path) -> Value {
        probe(dir).unwrap()
    }

    #[test]
    fn crash_handler_alone_is_enough() {
        let d = temp_dir("crash64");
        touch(&d.join("UnityCrashHandler64.exe"));
        let out = probe_of(&d);
        assert_eq!(out["matched"], true);
        assert!(out["confidence"].as_f64().unwrap() >= 0.98);
        assert!(out["evidence"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v.as_str().unwrap().contains("UnityCrashHandler64.exe")));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn crash_handler_32_also_matches() {
        let d = temp_dir("crash32");
        touch(&d.join("UnityCrashHandler32.exe"));
        let out = probe_of(&d);
        assert_eq!(out["matched"], true);
        assert!(out["confidence"].as_f64().unwrap() >= 0.94);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn player_dll_matches_without_crash_handler() {
        let d = temp_dir("player");
        touch(&d.join("UnityPlayer.dll"));
        let out = probe_of(&d);
        assert_eq!(out["matched"], true);
        assert!(out["confidence"].as_f64().unwrap() >= 0.9);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn data_folder_with_globalgamemanagers_matches() {
        let d = temp_dir("data");
        touch(&d.join("Demo_Data/globalgamemanagers"));
        let out = probe_of(&d);
        assert_eq!(out["matched"], true);
        assert_eq!(out["variant"], "mono");
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn empty_data_dir_is_not_enough() {
        let d = temp_dir("empty_data");
        fs::create_dir_all(d.join("Something_Data")).unwrap();
        let out = probe_of(&d);
        assert_eq!(out["matched"], false, "空 *_Data 目录不能当 Unity");
        assert!(out["reason"].as_str().unwrap().contains("没找到"));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn il2cpp_variant_detected() {
        let d = temp_dir("il2cpp");
        touch(&d.join("UnityCrashHandler64.exe"));
        touch(&d.join("GameAssembly.dll"));
        let out = probe_of(&d);
        assert_eq!(out["matched"], true);
        assert_eq!(out["variant"], "il2cpp");
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn nested_build_dir_is_scanned_one_level() {
        let d = temp_dir("nested");
        touch(&d.join("Build/UnityCrashHandler64.exe"));
        let out = probe_of(&d);
        assert_eq!(out["matched"], true);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn plain_directory_is_not_unity() {
        let d = temp_dir("plain");
        touch(&d.join("game.exe"));
        fs::create_dir_all(d.join("www")).unwrap();
        let out = probe_of(&d);
        assert_eq!(out["matched"], false);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn unmatched_reports_engine_identity() {
        let d = temp_dir("identity");
        let out = probe_of(&d);
        assert_eq!(out["engineId"], "unity");
        assert_eq!(out["displayName"], "Unity");
        let _ = fs::remove_dir_all(&d);
    }
}

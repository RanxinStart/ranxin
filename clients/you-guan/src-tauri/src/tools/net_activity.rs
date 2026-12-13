//! 网络活动：启动前拦截 + 会话记录 + 归因标签
//!
//! 职责边界（对应 docs/plans/network-activity.md）：
//! - **拦截与采集在辅助进程里**（`net_guard attach`），本模块只负责拉起、绑定 PID、读结果
//! - 游戏由柚罐自己以普通权限启动，辅助进程只旁观，因此游戏不会被连带提权
//! - 记录来自辅助进程写的 JSONL，本模块只读不写

#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::{Deserialize, Serialize};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// 辅助进程名。嵌入主 exe，运行时释放到同级目录（与 `le` 的做法一致）。
const HELPER: &str = "net_guard.exe";

/// 编译期嵌入。由 `build.rs` 负责编译并更新 `resources/net_guard/net_guard.exe`，
/// 因此这里的字节与源码始终同步，不存在"跑的是旧二进制"。
const NET_GUARD_EXE: &[u8] = include_bytes!("../../resources/net_guard/net_guard.exe");

fn app_data() -> PathBuf {
    let base = std::env::var("APPDATA").unwrap_or_else(|_| ".".into());
    PathBuf::from(base).join("com.you-guan.app")
}

pub fn activity_root() -> PathBuf {
    app_data().join("net-activity")
}

/// 与辅助进程的 `game_key` 保持一致：小写化路径的 FNV-1a。
fn game_key(path: &str) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in path.to_lowercase().as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{h:016x}")
}

/// 取（必要时释放）辅助进程路径。
///
/// 不再依赖"打包时把 exe 放在同级"这种约定：二进制就在主 exe 里，
/// 首次运行释放、嵌入字节变化时覆盖。无法更新时返回错误。
fn find_helper() -> Result<PathBuf, String> {
    #[cfg(debug_assertions)]
    if let Ok(p) = std::env::var("YOUGUAN_NET_GUARD") {
        let pb = PathBuf::from(p);
        if pb.is_file() {
            return Ok(pb);
        }
    }
    let exe = std::env::current_exe().map_err(|e| format!("取主程序路径失败: {e}"))?;
    let dir = exe.parent().ok_or("无法定位主程序目录")?;
    let path = dir.join(HELPER);
    let stale = match std::fs::read(&path) {
        Ok(b) => b.as_slice() != NET_GUARD_EXE,
        Err(_) => true,
    };
    if stale {
        std::fs::write(&path, NET_GUARD_EXE)
            .map_err(|e| format!("释放辅助进程失败（{}）: {e}", path.display()))?;
    }
    Ok(path)
}

/// 返回前端的结构体统一用 camelCase：serde 默认输出 snake_case，
/// 前端按 `readyFile`/`pidFile` 读会得到 undefined（绑定流程因此静默失效）。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockStatus {
    /// ready / denied / no-permission / timeout / unsupported
    pub state: String,
    pub message: String,
    pub pid_file: String,
    /// 状态文件。辅助进程绑上游戏进程后会改写它，宿主据此判断"规则生效"是否等于"拦到了"。
    pub ready_file: String,
    /// 取消信号文件。写入即要求辅助进程停止并撤销规则；helper 建规则前也会检查它。
    pub cancel_file: String,
    /// 结束回执。辅助进程撤销规则后写入，宿主据此确认"已清理"而不是"发过信号"。
    pub end_file: String,
    pub record_dir: String,
}

/// 绑定状态：规则建好 ≠ 绑上了游戏进程。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BindState {
    /// pending（还没绑） / bound（已绑定） / unbound（超时未找到） / gone（状态文件已不存在）
    pub state: String,
    pub pid: Option<u32>,
    /// 进程创建时间（Unix 毫秒）。与绑定时刻一起核对，才能排除"绑到同路径旧实例"。
    pub created: Option<u128>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub id: String,
    pub file: String,
    pub started_at: String,
    pub records: u32,
    pub dropped: u32,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct NetRecord {
    pub t: String,
    pub event: String,
    pub proto: String,
    pub remote: String,
    pub port: u16,
    pub app: String,
    pub result: String,
    #[serde(default)]
    pub domain: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default)]
    pub confidence: Option<String>,
    /// 归因标签，读时由 rules 填充，不落盘
    #[serde(default)]
    pub usage: Option<String>,
}

/// 启动前拦截：拉起辅助进程并等它就绪。
///
/// 就绪之前不返回，调用方必须在拿到 `ready` 后才启动游戏，否则首包会漏拦。
#[tauri::command]
pub async fn net_block_begin(exe: String, use_pid_file: bool) -> Result<BlockStatus, String> {
    tokio::task::spawn_blocking(move || net_block_begin_blocking(exe, use_pid_file))
        .await
        .map_err(|e| e.to_string())?
}

fn net_block_begin_blocking(exe: String, use_pid_file: bool) -> Result<BlockStatus, String> {
    if !cfg!(windows) {
        return Ok(BlockStatus {
            state: "unsupported".into(),
            message: "仅支持 Windows".into(),
            pid_file: String::new(),
            ready_file: String::new(),
            cancel_file: String::new(),
            end_file: String::new(),
            record_dir: String::new(),
        });
    }
    let helper = find_helper()?;
    if !Path::new(&exe).is_file() {
        return Err(format!("目标程序不存在: {exe}"));
    }

    let ctl = activity_root().join(".ctl");
    std::fs::create_dir_all(&ctl).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let ready = ctl.join(format!("{stamp}.ready"));
    let pid_file = ctl.join(format!("{stamp}.pid"));
    let cancel_file = ctl.join(format!("{stamp}.cancel"));
    let end_file = ctl.join(format!("{stamp}.end"));
    let log_file = ctl.join(format!("{stamp}.log"));
    let _ = std::fs::remove_file(&ready);
    let _ = std::fs::remove_file(&pid_file);
    let _ = std::fs::remove_file(&cancel_file);
    let _ = std::fs::remove_file(&end_file);
    let _ = std::fs::remove_file(&log_file);

    let record_dir = activity_root().to_string_lossy().to_string();
    std::fs::create_dir_all(&record_dir).map_err(|e| e.to_string())?;

    let mut cmd = Command::new(&helper);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.arg("attach")
        .arg("--elevate")
        .arg("--exe")
        .arg(&exe)
        .arg("--out")
        .arg(&record_dir)
        .arg("--ready")
        .arg(&ready)
        // 会话 id 由宿主生成：界面、JSONL 文件名、这局启动记录用同一个值，
        // 否则事后没法把「这一局的记录」和「这次启动」对上。
        .arg("--session-id")
        .arg(stamp.to_string())
        // 只有普通启动能拿到真实 PID。JP 时区走 jp_launcher，它写的是启动器 PID，
        // 不是游戏 PID——那种情况不传 pidfile，让辅助进程退回按路径 + 创建时间绑定，
        // 并在界面上按"绑定可能不精确"处理。
        .args(if use_pid_file {
            vec!["--pidfile".to_string(), pid_file.to_string_lossy().to_string()]
        } else {
            Vec::new()
        })
        .arg("--max-sec")
        .arg("21600")
        .arg("--bind-timeout")
        .arg("60")
        .arg("--parent-pid")
        .arg(std::process::id().to_string())
        .arg("--cancel-file")
        .arg(&cancel_file)
        .arg("--end-file")
        .arg(&end_file)
        .arg("--log")
        .arg(&log_file)
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let mut child = cmd.spawn().map_err(|e| format!("拉起辅助进程失败: {e}"))?;

    // 等就绪文件。**UAC 的确认时间也算在这个窗口里**——用户看一眼、找鼠标、
    // 点"是"，很容易超过 8 秒；那就变成了"授权了但还是超时"。给 30 秒。
    let started = std::time::Instant::now();
    let mut last = String::new();
    // 辅助进程在写 ready 之前就退出了（缺依赖、被杀软拦、参数错），
    // 原实现会一直等到 30 秒，把"根本没起来"报成"等待超时"。
    let mut early_exit: Option<i32> = None;
    while started.elapsed().as_millis() < 30_000 {
        if let Ok(txt) = std::fs::read_to_string(&ready) {
            last = txt.trim().to_string();
            if last.starts_with("ready") {
                return Ok(BlockStatus {
                    state: "ready".into(),
                    message: "规则已生效".into(),
                    pid_file: pid_file.to_string_lossy().to_string(),
                    ready_file: ready.to_string_lossy().to_string(),
                    cancel_file: cancel_file.to_string_lossy().to_string(),
                    end_file: end_file.to_string_lossy().to_string(),
                    record_dir,
                });
            }
            if last.starts_with("error") || last == "denied" {
                break;
            }
        }
        // 退出码 0 表示"已把提权请求发出去、原进程按设计退出"，提权后的进程还在跑，
        // 必须继续等 ready；只有非 0 退出才是真的没起来。
        if early_exit.is_none() {
            if let Ok(Some(st)) = child.try_wait() {
                let code = st.code().unwrap_or(-1);
                if code != 0 {
                    early_exit = Some(code);
                    break;
                }
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }

    // 没就绪就先取消。含 UAC 还没点、用户可能稍后点"是"的情况：
    // helper 建规则前会检查这个文件，因此不会出现"迟到生效的规则"。
    let _ = std::fs::write(&cancel_file, "cancel");

    // 超时最有用的信息是"辅助进程停在哪一步"，把它带进消息里，
    // 否则用户只能看到"超时"，我们只能猜。
    let mut tail = String::new();
    if let Ok(txt) = std::fs::read_to_string(&log_file) {
        let lines: Vec<&str> = txt.lines().collect();
        let from = lines.len().saturating_sub(6);
        tail = lines[from..].join(" | ");
    }
    if tail.is_empty() {
        tail = "辅助进程没有留下任何日志（可能未启动或被拦截）".to_string();
    }

    let state = if last == "denied" {
        "denied"
    } else if last.contains("partial") {
        "partial"
    } else if last.contains("no-permission") {
        "no-permission"
    } else if last.contains("elevate") {
        "elevate-failed"
    } else if early_exit.is_some() {
        "helper-exit"
    } else {
        "timeout"
    };
    let message = match state {
        "denied" => "提权被取消，规则未生效".to_string(),
        "partial" => "只有一层规则建立成功（IPv6 可能未覆盖），这一局可能仍有连接出网".to_string(),
        "no-permission" => "权限不足，规则未生效".to_string(),
        // ready 里带的是具体原因（UAC 拒绝 / 提权进程秒退的退出码），直接展示
        "elevate-failed" => format!(
            "提权没有生效，规则未建立（{}）",
            last.trim_start_matches("error:").trim_start_matches("elevate:")
        ),
        "helper-exit" => format!(
            "辅助进程启动后立即退出（退出码 {}），规则未建立（{tail}）",
            early_exit.unwrap_or(-1)
        ),
        _ => format!("等待辅助进程就绪超时，规则未生效（{tail}）"),
    };
    Ok(BlockStatus {
        state: state.into(),
        message,
        pid_file: pid_file.to_string_lossy().to_string(),
        ready_file: ready.to_string_lossy().to_string(),
        cancel_file: cancel_file.to_string_lossy().to_string(),
        end_file: end_file.to_string_lossy().to_string(),
        record_dir,
    })
}

/// 读取辅助进程的绑定状态。
///
/// 启动游戏后延迟几秒查一次：如果返回 `unbound`，说明规则只覆盖了配置里的 exe，
/// 实际联网的可能是启动器起的另一个进程，这一局不会被拦。
#[tauri::command]
pub async fn net_block_bind_state(ready_file: String) -> Result<BindState, String> {
    tokio::task::spawn_blocking(move || {
        let Ok(txt) = std::fs::read_to_string(&ready_file) else {
            return BindState {
                state: "gone".into(),
                pid: None,
                created: None,
            };
        };
        let txt = txt.trim().to_string();
        // 状态格式：`ready:2 bind:<pid>:<created_ms>`，字段用冒号分隔
        if let Some(rest) = txt.split("bind:").nth(1) {
            let token = rest.split_whitespace().next().unwrap_or("");
            let mut parts = token.split(':');
            let pid = parts.next().and_then(|v| v.parse::<u32>().ok());
            let created = parts.next().and_then(|v| v.parse::<u128>().ok());
            return BindState {
                state: "bound".into(),
                pid,
                created,
            };
        }
        if txt.contains("unbound") {
            return BindState {
                state: "unbound".into(),
                pid: None,
                created: None,
            };
        }
        BindState {
            state: "pending".into(),
            pid: None,
            created: None,
        }
    })
    .await
    .map_err(|e| e.to_string())
}

/// 显式取消一次拦截会话。
///
/// 用户选择「取消启动」时调用。不调用也能靠主进程存活绑定回收，
/// 但那要等到柚罐退出，这段时间规则会一直挂着。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EndStatus {
    /// confirmed：收到回执且规则计数为 0；timeout：等到上限仍无回执；no-helper：没有结束文件路径
    pub state: String,
    pub detail: String,
}

/// 取消一次拦截会话，并确认规则真的撤销了。
///
/// 只写信号文件是不够的：写入成功只代表"请求已发出"，不代表辅助进程收到了、
/// 更不代表规则已经删掉。这里等 aux 的回执，把"已清理"变成可确认的事实。
/// 等不到回执时如实返回 timeout，由界面提示用户，而不是静默认为已恢复。
#[tauri::command]
pub async fn net_block_end(cancel_file: String, end_file: String) -> Result<EndStatus, String> {
    tokio::task::spawn_blocking(move || {
        if cancel_file.is_empty() {
            return Err("缺少取消文件路径".to_string());
        }
        let _ = std::fs::remove_file(&end_file);
        std::fs::write(&cancel_file, "cancel").map_err(|e| e.to_string())?;
        if end_file.is_empty() {
            return Ok(EndStatus {
                state: "no-helper".into(),
                detail: "没有结束回执路径，无法确认规则是否撤销".into(),
            });
        }
        // 最多等 6 秒：辅助进程收到信号后要等待事件排队、删规则、写记录。
        for _ in 0..60 {
            std::thread::sleep(std::time::Duration::from_millis(100));
            if let Ok(txt) = std::fs::read_to_string(&end_file) {
                return Ok(EndStatus {
                    state: "confirmed".into(),
                    detail: txt.trim().to_string(),
                });
            }
        }
        Ok(EndStatus {
            state: "timeout".into(),
            detail: "6 秒内未收到辅助进程回执，规则可能仍在".into(),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 一份 JSONL 的头部信息。会话列表与全局汇总共用同一套解析，
/// 避免两处统计口径不一致（比如一处算「拒绝」、一处算「全部记录」）。
struct SessionMeta {
    started: String,
    game: String,
    records: u32,
    denied: u32,
    dropped: u32,
}

fn read_session_meta(path: &Path) -> SessionMeta {
    let text = std::fs::read_to_string(path).unwrap_or_default();
    let mut meta = SessionMeta {
        started: String::new(),
        game: String::new(),
        records: 0,
        denied: 0,
        dropped: 0,
    };
    for line in text.lines() {
        let v: serde_json::Value = match serde_json::from_str(line) {
            Ok(v) => v,
            Err(_) => continue,
        };
        match v.get("kind").and_then(|k| k.as_str()) {
            Some("session") => {
                meta.started = v
                    .get("startedAt")
                    .and_then(|s| s.as_str())
                    .unwrap_or("")
                    .to_string();
                meta.game = v
                    .get("game")
                    .and_then(|s| s.as_str())
                    .unwrap_or("")
                    .to_string();
            }
            Some("record") => {
                meta.records += 1;
                if v.get("result").and_then(|r| r.as_str()) == Some("拒绝") {
                    meta.denied += 1;
                }
            }
            Some("summary") => {
                meta.dropped = v.get("dropped").and_then(|d| d.as_u64()).unwrap_or(0) as u32;
            }
            _ => {}
        }
    }
    meta
}

/// 列出某个游戏的历史会话（新到旧）。
#[tauri::command]
pub async fn net_activity_sessions(game_exe: String) -> Result<Vec<SessionInfo>, String> {
    tokio::task::spawn_blocking(move || {
        let dir = activity_root().join(game_key(&game_exe));
        let mut out = Vec::new();
        let rd = match std::fs::read_dir(&dir) {
            Ok(r) => r,
            Err(_) => return Ok(out),
        };
        for entry in rd.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            let meta = read_session_meta(&p);
            out.push(SessionInfo {
                id: p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_string(),
                file: p.to_string_lossy().to_string(),
                started_at: meta.started,
                records: meta.records,
                dropped: meta.dropped,
            });
        }
        out.sort_by(|a, b| b.started_at.cmp(&a.started_at));
        out.truncate(10);
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 全局汇总里的一局。带游戏路径，因为汇总页不再由「当前游戏」限定。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalSession {
    pub id: String,
    pub file: String,
    pub started_at: String,
    /// 游戏 exe 全路径；老记录可能为空
    pub game: String,
    /// 取自路径的文件名，避免前端再切一次字符串
    pub game_name: String,
    pub records: u32,
    pub denied: u32,
    pub dropped: u32,
}

fn exe_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_string()
}

/// 全部游戏的会话汇总（新到旧）。
///
/// 只扫 `net-activity` 下形如 16 位十六进制 game_key 的子目录，
/// `.ctl`（握手文件）和 `rules.json`（归因规则）不会被误当成记录。
#[tauri::command]
pub async fn net_activity_overview(limit: usize) -> Result<Vec<GlobalSession>, String> {
    tokio::task::spawn_blocking(move || {
        let limit = limit.clamp(1, 1000);
        let root = activity_root();
        let mut out: Vec<GlobalSession> = Vec::new();
        let Ok(rd) = std::fs::read_dir(&root) else {
            return Ok(out);
        };
        for entry in rd.flatten() {
            let dir = entry.path();
            if !dir.is_dir() {
                continue;
            }
            let is_key = dir
                .file_name()
                .and_then(|s| s.to_str())
                .map(|s| s.len() == 16 && s.chars().all(|c| c.is_ascii_hexdigit()))
                .unwrap_or(false);
            if !is_key {
                continue;
            }
            let Ok(files) = std::fs::read_dir(&dir) else {
                continue;
            };
            for f in files.flatten() {
                let p = f.path();
                if p.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                    continue;
                }
                let meta = read_session_meta(&p);
                out.push(GlobalSession {
                    id: p
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_string(),
                    file: p.to_string_lossy().to_string(),
                    started_at: meta.started,
                    game_name: exe_name(&meta.game),
                    game: meta.game,
                    records: meta.records,
                    denied: meta.denied,
                    dropped: meta.dropped,
                });
            }
        }
        out.sort_by(|a, b| b.started_at.cmp(&a.started_at));
        out.truncate(limit);
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 清空全部游戏的历史记录。`net_block_*` 的握手文件在 `.ctl`，不在删除范围内。
#[tauri::command]
pub async fn net_activity_clear_all() -> Result<u32, String> {
    tokio::task::spawn_blocking(move || {
        let root = activity_root();
        let mut n = 0u32;
        let Ok(rd) = std::fs::read_dir(&root) else {
            return Ok(n);
        };
        for entry in rd.flatten() {
            let dir = entry.path();
            if !dir.is_dir() {
                continue;
            }
            let is_key = dir
                .file_name()
                .and_then(|s| s.to_str())
                .map(|s| s.len() == 16 && s.chars().all(|c| c.is_ascii_hexdigit()))
                .unwrap_or(false);
            if !is_key {
                continue;
            }
            if let Ok(files) = std::fs::read_dir(&dir) {
                for f in files.flatten() {
                    let p = f.path();
                    if p.extension().and_then(|e| e.to_str()) == Some("jsonl")
                        && std::fs::remove_file(&p).is_ok()
                    {
                        n += 1;
                    }
                }
            }
        }
        Ok(n)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 分页读取一条会话的记录。分页默认 100 条，避免把整份文件推给前端。
#[tauri::command]
pub async fn net_activity_records(
    file: String,
    offset: usize,
    limit: usize,
) -> Result<Vec<NetRecord>, String> {
    tokio::task::spawn_blocking(move || {
        let limit = limit.clamp(1, 500);
        let rules = load_rules();
        let text = std::fs::read_to_string(&file).map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        let mut seen = 0usize;
        for line in text.lines() {
            let v: serde_json::Value = match serde_json::from_str(line) {
                Ok(v) => v,
                Err(_) => continue,
            };
            if v.get("kind").and_then(|k| k.as_str()) != Some("record") {
                continue;
            }
            if seen < offset {
                seen += 1;
                continue;
            }
            if out.len() >= limit {
                break;
            }
            seen += 1;
            let mut rec: NetRecord = match serde_json::from_value(v) {
                Ok(r) => r,
                Err(_) => continue,
            };
            rec.usage = rec.domain.as_deref().and_then(|d| label_for(&rules, d));
            out.push(rec);
        }
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 清空某个游戏的全部历史。只删本功能自己写的 jsonl，不动目录里的其他东西。
#[tauri::command]
pub async fn net_activity_clear(game_exe: String) -> Result<u32, String> {
    tokio::task::spawn_blocking(move || {
        let dir = activity_root().join(game_key(&game_exe));
        let mut n = 0u32;
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for entry in rd.flatten() {
                let p = entry.path();
                if p.extension().and_then(|e| e.to_str()) == Some("jsonl") {
                    if std::fs::remove_file(&p).is_ok() {
                        n += 1;
                    }
                }
            }
        }
        Ok(n)
    })
    .await
    .map_err(|e| e.to_string())?
}

// ─── 阶段 3：归因标签 ──────────────────────────────────────────────────────

#[derive(Deserialize)]
struct RuleFile {
    rules: Vec<Rule>,
}

#[derive(Deserialize)]
struct Rule {
    suffix: String,
    usage: String,
    #[serde(default)]
    source: String,
    #[serde(default)]
    confidence: String,
}

/// 内置规则：只做「这是什么」的解释，不做善恶判定。
const BUILTIN: &[(&str, &str)] = &[
    ("unity3d.com", "Unity 引擎服务"),
    ("unity.com", "Unity 引擎服务"),
    ("sentry.io", "崩溃上报"),
    ("crashlytics.com", "崩溃上报"),
    ("google-analytics.com", "统计"),
    ("googletagmanager.com", "统计"),
    ("steamcommunity.com", "平台服务"),
    ("steampowered.com", "平台服务"),
    ("dlsite.com", "授权校验"),
    ("epicgames.com", "平台服务"),
];

fn rules_path() -> PathBuf {
    activity_root().join("rules.json")
}

fn load_rules() -> Vec<Rule> {
    if let Ok(text) = std::fs::read_to_string(rules_path()) {
        if let Ok(f) = serde_json::from_str::<RuleFile>(&text) {
            return f.rules;
        }
    }
    BUILTIN
        .iter()
        .map(|(s, u)| Rule {
            suffix: (*s).to_string(),
            usage: (*u).to_string(),
            source: "内置".into(),
            confidence: "低".into(),
        })
        .collect()
}

/// 最长后缀匹配。域名是线索不是判据，所以只返回用途标签。
fn label_for(rules: &[Rule], domain: &str) -> Option<String> {
    let d = domain.to_lowercase();
    let mut best: Option<&Rule> = None;
    for r in rules {
        let s = r.suffix.to_lowercase();
        if d == s || d.ends_with(&format!(".{s}")) {
            if best.map_or(true, |b| s.len() > b.suffix.len()) {
                best = Some(r);
            }
        }
    }
    best.map(|r| r.usage.clone())
}

//! VX Ace 文件桥 → 本地 HTTP 代理
//!
//! RGSS3 内嵌的 Ruby 起不了可用的 HTTP 服务，桥只能走
//! `<game>/.youguan/req.txt` ↔ `resp.txt`（见 `plugins/vxace/bridge/youguan_bridge.rb`）。
//!
//! 但前端 9 个编辑器页签全都通过 `cirno_*` 命令请求 `127.0.0.1:9223`。
//! 与其改 40 多个命令和 9 个页签，不如在宿主里开一个只监听回环的迷你 HTTP
//! 服务，把请求翻译成文件桥 —— 前端一行不用改，`cirno_connect` 也照常工作。
//!
//! 生命周期：第一次 `vxace_bridge_connect` 时绑定端口（优先 9223），之后常驻；
//! 每次连接更新要访问的游戏目录。游戏退出后请求会在 5 秒后超时并返回错误。
//!
//! `vxace_bridge_probe` 是给编辑器页轮询用的轻量探测：只问一句 `/ping`，
//! 600ms 就放弃。它不启动代理、不改连接状态 —— 「游戏有没有起来」不该让
//! 界面等满 5 秒。

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU16, AtomicU64, Ordering};
use std::sync::{OnceLock, RwLock};
use std::time::Duration;

use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Mutex;

/// 默认端口与前端 `useCirnoData` 的默认值一致；占用时向后找
const DEFAULT_PORT: u16 = 9223;
const PORT_SCAN_END: u16 = 9330;
/// 单个请求等待游戏回应的上限。tick 每 6 帧一次，60fps 下约 100ms。
const REPLY_TIMEOUT_MS: u64 = 5_000;
/// 存活探测的超时。编辑器页每 2 秒探一次，必须很快有结论。
const PROBE_TIMEOUT_MS: u64 = 600;

static NEXT_ID: AtomicU64 = AtomicU64::new(1);
static PROXY_PORT: AtomicU16 = AtomicU16::new(0);

struct Shared {
    /// 当前游戏目录（每次 connect 更新）
    dir: RwLock<PathBuf>,
    /// 请求必须串行：桥上只有一个 req.txt，并发写会互相覆盖
    lock: Mutex<()>,
}

fn shared() -> &'static Shared {
    static SHARED: OnceLock<Shared> = OnceLock::new();
    SHARED.get_or_init(|| Shared {
        dir: RwLock::new(PathBuf::new()),
        lock: Mutex::new(()),
    })
}

/// 进程通道的连接入口：校验桥目录 → ping 一次 → 确保代理已启动。
///
/// 返回代理端口。只有 `game_session` 会调它，所以「游戏没起来时不许连」
/// 这条判定只有一处。
pub(crate) async fn connect_channel(game_dir: &str) -> Result<u16, String> {
    let root = PathBuf::from(game_dir);
    let dir = root.join(".youguan");
    if !dir.is_dir() {
        return Err(
            "游戏里没有 .youguan 目录：可能还没安装桥，或游戏尚未启动".to_string(),
        );
    }
    if let Ok(mut cur) = shared().dir.write() {
        *cur = dir;
    }

    // 先 ping：代理起来但游戏没响应，前端会显示"已连接"却每个请求都超时
    let pong = bridge_call("GET", "/ping", b"").await?;
    if pong.as_str() != Some("pong") {
        return Err(format!("桥的 /ping 返回了意外内容: {pong}"));
    }

    ensure_proxy().await
}

/// 轻量存活探测：游戏里的桥是否已经起来了。
///
/// 不启动代理、不改连接状态。前端在编辑器页每 2 秒调一次，用来等「游戏启动」；
/// 游戏没起来时只花一个 `Path::is_dir` 的时间。
pub(crate) async fn probe_channel(game_dir: &Path) -> Result<Value, String> {
    let dir = game_dir.join(".youguan");
    if !dir.is_dir() {
        return Ok(json!({
            "alive": false,
            "reason": "没有 .youguan：游戏还没启动，或没装过编辑器桥"
        }));
    }
    match bridge_call_in(&dir, "GET", "/ping", b"", PROBE_TIMEOUT_MS).await {
        Ok(v) if v.as_str() == Some("pong") => Ok(json!({ "alive": true })),
        Ok(v) => Ok(json!({
            "alive": false,
            "reason": format!("桥的 /ping 返回了意外内容: {v}")
        })),
        Err(e) => Ok(json!({ "alive": false, "reason": e })),
    }
}

/// 供前端在设置页展示/排查
#[tauri::command]
pub async fn vxace_bridge_status() -> Result<Value, String> {
    let port = PROXY_PORT.load(Ordering::Relaxed);
    let dir = shared()
        .dir
        .read()
        .map(|d| d.to_string_lossy().to_string())
        .unwrap_or_default();
    Ok(json!({ "running": port != 0, "port": port, "dir": dir }))
}

async fn ensure_proxy() -> Result<u16, String> {
    let existing = PROXY_PORT.load(Ordering::Relaxed);
    if existing != 0 {
        return Ok(existing);
    }
    for port in DEFAULT_PORT..=PORT_SCAN_END {
        let listener = match TcpListener::bind(("127.0.0.1", port)).await {
            Ok(l) => l,
            Err(_) => continue,
        };
        PROXY_PORT.store(port, Ordering::Relaxed);
        tokio::spawn(async move {
            loop {
                match listener.accept().await {
                    Ok((stream, _)) => {
                        tokio::spawn(async move {
                            let _ = handle(stream).await;
                        });
                    }
                    Err(_) => tokio::time::sleep(Duration::from_millis(50)).await,
                }
            }
        });
        return Ok(port);
    }
    Err(format!(
        "端口 {DEFAULT_PORT}-{PORT_SCAN_END} 都被占用，无法启动桥代理"
    ))
}

async fn handle(mut stream: TcpStream) -> Result<(), String> {
    let mut buf: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 4096];
    let head_end = loop {
        if let Some(i) = find_head_end(&buf) {
            break i;
        }
        let n = stream.read(&mut chunk).await.map_err(|e| e.to_string())?;
        if n == 0 {
            return Ok(());
        }
        buf.extend_from_slice(&chunk[..n]);
        if buf.len() > 64 * 1024 {
            return Err("请求头过大".to_string());
        }
    };

    let head = String::from_utf8_lossy(&buf[..head_end]).to_string();
    let mut lines = head.split("\r\n");
    let request_line = lines.next().unwrap_or_default();
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_string();
    let path = parts.next().unwrap_or("/").to_string();

    let mut content_len = 0usize;
    for line in lines {
        if let Some(v) = line.to_ascii_lowercase().strip_prefix("content-length:") {
            content_len = v.trim().parse().unwrap_or(0);
        }
    }

    let mut body = buf[(head_end + 4).min(buf.len())..].to_vec();
    while body.len() < content_len {
        let n = stream.read(&mut chunk).await.map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..n]);
    }
    body.truncate(content_len);

    let payload = match bridge_call(&method, &path, &body).await {
        Ok(v) => json!({ "ok": true, "value": v }),
        Err(e) => json!({ "ok": false, "error": e }),
    };
    let bytes = serde_json::to_vec(&payload).unwrap_or_else(|_| b"{\"ok\":false}".to_vec());
    let header = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        bytes.len()
    );
    let _ = stream.write_all(header.as_bytes()).await;
    let _ = stream.write_all(&bytes).await;
    let _ = stream.shutdown().await;
    Ok(())
}

fn find_head_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

async fn bridge_call(method: &str, path: &str, body: &[u8]) -> Result<Value, String> {
    let dir = shared()
        .dir
        .read()
        .map(|d| d.clone())
        .map_err(|_| "桥目录锁损坏".to_string())?;
    if dir.as_os_str().is_empty() {
        return Err("还没有连接过游戏目录".to_string());
    }
    bridge_call_in(&dir, method, path, body, REPLY_TIMEOUT_MS).await
}

/// 向指定桥目录发一次请求。`timeout_ms` 由调用方决定：
/// 正式请求等 5 秒（游戏可能在加载），存活探测只等 600ms。
async fn bridge_call_in(
    dir: &Path,
    method: &str,
    path: &str,
    body: &[u8],
    timeout_ms: u64,
) -> Result<Value, String> {
    let shared = shared();
    // 桥上只有一个 req.txt，请求必须串行：并发写会互相覆盖
    let _guard = shared.lock.lock().await;
    if !dir.is_dir() {
        return Err(format!("桥目录不存在: {}", dir.display()));
    }

    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let text = format!(
        "id={id}\nmethod={method}\npath={path}\n{}",
        String::from_utf8_lossy(body)
    );
    let req = dir.join("req.txt");
    let tmp = dir.join("req.tmp");
    std::fs::write(&tmp, text.as_bytes()).map_err(|e| format!("写请求失败: {e}"))?;
    // 游戏那边读的是一个完整文件，先写临时名再改名，避免读到半截
    let _ = std::fs::remove_file(&req);
    std::fs::rename(&tmp, &req).map_err(|e| format!("提交请求失败: {e}"))?;

    let resp = dir.join("resp.txt");
    let steps = (timeout_ms / 50).max(1);
    for _ in 0..steps {
        if resp.is_file() {
            let raw = std::fs::read(&resp).unwrap_or_default();
            let _ = std::fs::remove_file(&resp);
            // 上一次超时之后才落盘的响应：id 对不上就丢掉，别当成自己的结果
            if response_id(&raw) != Some(id) {
                continue;
            }
            return parse_response(&raw);
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    // 超时：把没被消费的请求撤掉，避免下一次请求拿到旧 id
    let _ = std::fs::remove_file(&req);
    Err("游戏没有响应（桥未加载、游戏已退出，或还在加载中）".to_string())
}

/// 响应首行的请求号。用于把「上一轮迟到的回包」和本次请求区分开。
fn response_id(raw: &[u8]) -> Option<u64> {
    let text = String::from_utf8_lossy(raw);
    text.lines().next()?.strip_prefix("id=")?.trim().parse().ok()
}

fn parse_response(raw: &[u8]) -> Result<Value, String> {
    let text = String::from_utf8_lossy(raw);
    let mut lines = text.splitn(3, '\n');
    let _id = lines.next().unwrap_or_default();
    let ok = lines.next().unwrap_or_default();
    let payload = lines.next().unwrap_or_default().trim();

    if !ok.starts_with("ok=1") {
        return Err(if payload.is_empty() {
            "桥返回了失败，但没有错误信息".to_string()
        } else {
            payload.to_string()
        });
    }
    if payload.is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str(payload).map_err(|e| format!("桥返回的不是合法 JSON: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn response_id_matches_first_line_only() {
        assert_eq!(response_id(b"id=7\nok=1\n\"pong\""), Some(7));
        assert_eq!(response_id(b"id=12\r\nok=1\r\n"), Some(12));
        // 没有 id 行（旧版本桥或半截文件）不能被误认成本次响应
        assert_eq!(response_id(b"ok=1\n"), None);
        assert_eq!(response_id(b""), None);
        assert_eq!(response_id(b"id=\nok=1\n"), None);
    }

    #[test]
    fn parse_response_surfaces_bridge_error() {
        let err = parse_response("id=1\nok=0\n游戏里没有这个角色".as_bytes()).unwrap_err();
        assert_eq!(err, "游戏里没有这个角色");
    }

    #[test]
    fn parse_response_reads_json_payload() {
        let v = parse_response(b"id=2\nok=1\n{\"title\":\"x\"}").unwrap();
        assert_eq!(v["title"], "x");
    }

    fn temp_bridge(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("yg-bridge-{}-{tag}", std::process::id()));
        let bridge = dir.join(".youguan");
        std::fs::create_dir_all(&bridge).unwrap();
        bridge
    }

    /// 探测超时必须很快返回，并且不能把自己的请求留在游戏目录里 ——
    /// 留下的 req.txt 会被下一轮当成新请求，读到错位的结果。
    #[test]
    fn probe_times_out_fast_without_leaving_request() {
        let bridge = temp_bridge("timeout");
        let started = std::time::Instant::now();
        let r = tauri::async_runtime::block_on(bridge_call_in(
            &bridge,
            "GET",
            "/ping",
            b"",
            PROBE_TIMEOUT_MS,
        ));
        assert!(r.is_err());
        assert!(
            started.elapsed() < Duration::from_millis(3_000),
            "探测不该等满正式请求的 5 秒"
        );
        assert!(!bridge.join("req.txt").exists(), "超时后必须撤掉请求");
        std::fs::remove_dir_all(bridge.parent().unwrap()).ok();
    }

    /// 上一轮超时后才落盘的响应（id 对不上）不能被当成这次的结果。
    /// 编辑器页每 2 秒探一次，这个错位很容易发生。
    #[test]
    fn stale_response_is_ignored() {
        let bridge = temp_bridge("stale");
        std::fs::write(bridge.join("resp.txt"), b"id=999\nok=1\n\"stale\"").unwrap();

        let game = bridge.clone();
        std::thread::spawn(move || {
            for _ in 0..200 {
                if let Ok(text) = std::fs::read_to_string(game.join("req.txt")) {
                    let id = text.lines().next().unwrap_or_default().trim_start_matches("id=");
                    let _ = std::fs::remove_file(game.join("req.txt"));
                    let _ = std::fs::write(
                        game.join("resp.txt"),
                        format!("id={id}\nok=1\n\"pong\""),
                    );
                    return;
                }
                std::thread::sleep(Duration::from_millis(10));
            }
        });

        let v = tauri::async_runtime::block_on(bridge_call_in(
            &bridge,
            "GET",
            "/ping",
            b"",
            3_000,
        ))
        .unwrap();
        assert_eq!(v, json!("pong"));
        std::fs::remove_dir_all(bridge.parent().unwrap()).ok();
    }
}

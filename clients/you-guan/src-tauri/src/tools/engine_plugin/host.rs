//! 插件调用器：NDJSON over stdio，一次调用一个进程。
//!
//! 为什么不做常驻长连接：插件崩溃会污染宿主、超时后残留子进程难清理、
//! 状态机复杂度远高于收益。单次调用的启动成本（约 5~20ms）对这个场景可以忽略。

use std::process::Stdio;
use std::time::Duration;

use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;

use super::PluginRecord;
use youguan_plugin_sdk as sdk;

/// 默认超时。解包大型归档可能久，命令层会传更大的值。
pub const DEFAULT_TIMEOUT_MS: u64 = 120_000;

#[derive(Debug, Clone)]
pub struct InvokeOutcome {
    pub result: Value,
    /// 插件在返回结果前发出的 progress / log 通知
    pub notices: Vec<Value>,
}

fn truncate(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let cut: String = s.chars().take(max).collect();
    format!("{cut}…")
}

pub async fn invoke(
    rec: &PluginRecord,
    method: &str,
    params: Value,
    timeout_ms: u64,
) -> Result<InvokeOutcome, String> {
    const REQ_ID: u64 = 1;

    let req = sdk::RpcRequest { id: REQ_ID, method: method.to_string(), params };

    let mut cmd = Command::new(&rec.exe);
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("启动插件失败（{}）: {e}", rec.exe.display()))?;

    let mut stdin = child.stdin.take().ok_or("无法获取插件 stdin")?;
    let stdout = child.stdout.take().ok_or("无法获取插件 stdout")?;
    let mut stderr = child.stderr.take().ok_or("无法获取插件 stderr")?;

    // 单独任务读 stderr，避免管道写满导致子进程阻塞
    let stderr_task = tokio::spawn(async move {
        let mut buf = String::new();
        let _ = stderr.read_to_string(&mut buf).await;
        buf
    });

    let line = serde_json::to_string(&req).map_err(|e| format!("序列化请求失败: {e}"))?;
    stdin
        .write_all(format!("{line}\n").as_bytes())
        .await
        .map_err(|e| format!("写入插件 stdin 失败: {e}"))?;
    let _ = stdin.flush().await;
    drop(stdin); // 关掉 stdin，插件读完即自然退出

    let read = tokio::time::timeout(Duration::from_millis(timeout_ms), async move {
        let mut reader = BufReader::new(stdout).lines();
        let mut notices: Vec<Value> = Vec::new();
        while let Ok(Some(l)) = reader.next_line().await {
            let l = l.trim();
            if l.is_empty() {
                continue;
            }
            let v: Value = match serde_json::from_str(l) {
                Ok(v) => v,
                Err(_) => continue, // 插件往 stdout 打了非协议内容，忽略
            };
            if v.get("method").is_some() && v.get("id").is_none() {
                notices.push(v);
                continue;
            }
            if v.get("id").and_then(|x| x.as_u64()) == Some(REQ_ID) {
                return (Some(v), notices);
            }
        }
        (None, notices)
    })
    .await;

    let (payload, notices) = match read {
        Err(_) => {
            let _ = child.kill().await;
            return Err(format!("插件调用超时（{timeout_ms}ms）：{method}"));
        }
        Ok(v) => v,
    };

    let _ = tokio::time::timeout(Duration::from_secs(3), child.wait()).await;
    let stderr_text = stderr_task.await.unwrap_or_default();

    let payload = payload.ok_or_else(|| {
        let err = stderr_text.trim();
        if err.is_empty() {
            format!("插件未返回响应：{method}")
        } else {
            format!("插件未返回响应：{method}（stderr: {}）", truncate(err, 400))
        }
    })?;

    if let Some(err) = payload.get("error") {
        if !err.is_null() {
            let code = err.get("code").and_then(|v| v.as_str()).unwrap_or("UNKNOWN");
            let msg = err.get("message").and_then(|v| v.as_str()).unwrap_or("");
            return Err(format!("[{code}] {msg}"));
        }
    }

    let result = payload.get("result").cloned().unwrap_or(Value::Null);
    Ok(InvokeOutcome { result, notices })
}

#[cfg(test)]
mod tests {
    //! 打通「宿主 → 子进程插件 → 响应」这条真实链路。
    //! 只依赖仓库内的插件目录，不碰任何游戏文件。

    use super::*;
    use serde_json::json;
    use std::path::PathBuf;

    fn plugins_root() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../plugins")
    }

    /// cirno-js 现在也是普通插件：能从 plugins/ 发现、有独立 exe、channel = live
    fn cirno() -> PluginRecord {
        let (plugins, rejected) = crate::tools::engine_plugin::discover(Some(plugins_root()));
        plugins
            .into_iter()
            .find(|p| p.id() == "cirno-js")
            .unwrap_or_else(|| {
                panic!("未发现 cirno-js 插件（是否已 npm run plugins:build？）rejected = {rejected:?}")
            })
    }

    fn vxace() -> PluginRecord {
        let (plugins, rejected) = crate::tools::engine_plugin::discover(Some(plugins_root()));
        if plugins.is_empty() {
            panic!("没有发现任何插件，rejected = {rejected:?}");
        }
        plugins
            .into_iter()
            .find(|p| p.id() == "vxace")
            .expect("未发现 vxace 插件（是否已 cargo build？）")
    }

    #[test]
    fn discover_finds_vxace_and_resolves_exe() {
        let p = vxace();
        assert!(p.exe.is_file(), "插件入口不存在: {}", p.exe.display());
        assert!(p.supports("probe"));
        assert!(p.supports("unpack"));
        assert!(p.supports("collect"));
        assert!(p.supports("apply"));
    }

    #[test]
    fn cirno_is_a_normal_live_channel_plugin() {
        let p = cirno();
        assert!(p.exe.is_file(), "插件入口不存在: {}", p.exe.display());
        assert_eq!(p.manifest.channel(), "live");
        assert!(p.supports("probe"), "识别必须由插件进程做");

        // 对外能力：运行时翻译 + 编辑器全套；不声明文件翻译（那是另一条路）
        let provides = crate::tools::engine_plugin::resolve_provides(&p.manifest);
        for id in ["engine.probe", "translate.live", "editor.maps", "editor.shortcuts"] {
            assert!(provides.contains(&id.to_string()), "缺少能力 {id}");
        }
        assert!(!provides.contains(&"translate.file".to_string()));
    }

    #[tokio::test]
    async fn cirno_probes_mz_layout_through_rpc() {
        let p = cirno();
        let dir = std::env::temp_dir().join(format!("yg_cirno_rpc_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("js")).unwrap();
        std::fs::write(dir.join("index.html"), b"<!doctype html>").unwrap();
        std::fs::write(dir.join("js/rmmz_core.js"), b"//").unwrap();

        let out = invoke(&p, "probe", json!({ "gameDir": dir.to_string_lossy() }), 15_000)
            .await
            .expect("probe 调用失败");
        assert_eq!(out.result["matched"], true);
        assert_eq!(out.result["engineId"], "rpgmaker-mz");
        assert_eq!(out.result["variant"], "rmmz");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn hello_roundtrip() {
        let p = vxace();
        let out = invoke(&p, "hello", json!({}), 15_000).await.expect("hello 调用失败");
        assert_eq!(out.result["pluginId"], "vxace");
        assert_eq!(out.result["engineId"], "rpgmaker-vxace");
        assert_eq!(out.result["apiVersion"], 1);
    }

    #[tokio::test]
    async fn probe_non_game_dir_is_not_matched() {
        let p = vxace();
        let dir = plugins_root().to_string_lossy().to_string();
        let out = invoke(&p, "probe", json!({ "gameDir": dir }), 15_000)
            .await
            .expect("probe 调用失败");
        assert_eq!(out.result["matched"], false);
    }

    #[tokio::test]
    async fn collect_on_non_game_dir_reports_clear_error() {
        let p = vxace();
        let dir = plugins_root().to_string_lossy().to_string();
        let err = invoke(&p, "collect", json!({ "gameDir": dir }), 20_000)
            .await
            .expect_err("没有归档应当报错");
        assert!(err.contains("INVALID_FORMAT"), "错误应带结构化错误码，实际: {err}");
    }

    #[tokio::test]
    async fn unknown_method_returns_structured_error() {
        let p = vxace();
        // 插件侧对未实现的方法一律回 UNKNOWN_METHOD；能力门禁本身在命令层，
        // 这里验的是"插件不会假装自己能做"。
        let err = invoke(&p, "frobnicate", json!({}), 15_000).await.expect_err("应当报错");
        assert!(err.contains("UNKNOWN_METHOD"), "错误应带结构化错误码，实际: {err}");
    }

    #[tokio::test]
    async fn apply_requires_translation_table() {
        let p = vxace();
        let dir = plugins_root().to_string_lossy().to_string();
        let err = invoke(
            &p,
            "apply",
            json!({ "gameDir": dir, "outDir": std::env::temp_dir().join("youguan-apply-x") }),
            20_000,
        )
        .await
        .expect_err("缺翻译表应当报错");
        assert!(err.contains("BAD_PARAMS"), "错误应带结构化错误码，实际: {err}");
    }
}

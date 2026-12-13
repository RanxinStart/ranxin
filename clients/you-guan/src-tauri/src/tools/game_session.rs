//! 游戏启动生命周期：detect → prepare → attach → detach
//!
//! 设计约束（和插件契约一致）：
//! - **插件**只回答「怎么改这个引擎」：`probe` 认出引擎，`prepare` 产出工件与安装计划
//! - **宿主**负责「动这个游戏」：落盘、备份、清单、还原，以及按 `channel` 建通道
//!
//! 每一步都能单独缺席：没有 `prepare` 的插件（unity）启动流程直接跳过；
//! `lifecycle: manual` 的插件（vxace）不会被自动安装或自动还原。
//!
//! 为什么通道类型取「安装清单」而不是每次重新探测引擎：`game_channel_probe` 会被
//! 编辑器页每 2 秒调一次，重新探测要 spawn 9 个插件进程，成本完全不成比例。
//! 清单在安装时就写好了 `pluginId`，查一次目录即可。

use std::path::{Component, Path, PathBuf};

use serde_json::{json, Value};

use super::engine_plugin::install::{self, InstallManifest};
use super::engine_plugin::{commands, host};
use super::vxace_bridge;

/// 游戏内 HTTP 服务的固定端口（`cirno-mod.js` 起的就是这个）
const LIVE_PORT: u16 = 9223;
/// prepare 要读整个归档/脚本文件，给足时间
const PREPARE_TIMEOUT_MS: u64 = 120_000;

/// 启动前准备：让插件生成工件，宿主落盘。
///
/// 幂等：已有安装清单就直接返回，不会重复注入。
#[tauri::command]
pub async fn game_session_prepare(
    app: tauri::AppHandle,
    game_dir: String,
    assets: Option<Value>,
) -> Result<Value, String> {
    let dir = PathBuf::from(&game_dir);
    if !dir.is_dir() {
        return Err(format!("游戏目录不存在: {game_dir}"));
    }

    // 幂等：已装过就直接返回，连引擎都不探测。上次异常退出留下的清单也走这条 ——
    // 注入还在，游戏能正常跑，退出时的 detach 会把它还原。
    if let Some(m) = install::read_manifest(&dir) {
        return Ok(json!({
            "prepared": false,
            "alreadyInstalled": true,
            "pluginId": m.plugin_id,
        }));
    }

    let resolved = commands::resolve_game(&app, &game_dir).await?;
    if resolved.get("matched").and_then(Value::as_bool) != Some(true) {
        return Ok(json!({
            "prepared": false,
            "reason": resolved.get("reason").cloned().unwrap_or(Value::Null),
        }));
    }
    let provider = resolved.get("provider").cloned().unwrap_or(Value::Null);
    let plugin_id = provider
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let lifecycle = provider
        .get("lifecycle")
        .and_then(Value::as_str)
        .unwrap_or("manual");
    let channel = provider
        .get("channel")
        .and_then(Value::as_str)
        .unwrap_or("process");

    // manual：补丁归用户管（例如要替换几十 MB 的归档），启动流程不碰
    if lifecycle != "managed" {
        return Ok(json!({
            "prepared": false,
            "pluginId": plugin_id,
            "channel": channel,
            "needsUserAction": true,
            "reason": "这个引擎的补丁需要用户手动启用",
        }));
    }

    let (plugins, _) = commands::load_plugins(&app).await?;
    let rec = plugins
        .iter()
        .find(|p| p.id() == plugin_id)
        .ok_or_else(|| format!("命中的插件 {plugin_id} 已不可用"))?;
    if !rec.supports("prepare") {
        return Ok(json!({
            "prepared": false,
            "pluginId": plugin_id,
            "channel": channel,
            "reason": "插件声明由宿主托管，但没有实现 prepare",
        }));
    }

    let out_dir = work_dir(&dir);
    std::fs::create_dir_all(&out_dir).map_err(|e| format!("创建工作目录失败: {e}"))?;

    let params = json!({
        "gameDir": game_dir,
        "outDir": out_dir.to_string_lossy(),
        "assets": assets.unwrap_or_else(|| json!({})),
    });
    let out = host::invoke(rec, "prepare", params, PREPARE_TIMEOUT_MS).await?;
    let artifact = out.result;
    let mut plan = artifact
        .get("plan")
        .cloned()
        .ok_or_else(|| format!("插件 {plugin_id} 的 prepare 没有返回 plan"))?;
    // 标记这次是宿主托管的：退出时据此决定要不要自动还原
    if let Value::Object(ref mut m) = plan {
        m.insert("managedByHost".into(), Value::Bool(true));
    }

    let apply_dir = dir.clone();
    let apply_plan = plan.clone();
    let report =
        tokio::task::spawn_blocking(move || install::install_plan(&apply_dir, &apply_plan))
            .await
            .map_err(|e| format!("安装任务失败: {e}"))??;

    // 装好之后再清旧机制留下的文件（例如前端硬编码时代留下的 index.html.cirno.bak）
    let removed = cleanup(&dir, &plan);

    Ok(json!({
        "prepared": true,
        "pluginId": plugin_id,
        "channel": channel,
        "mode": artifact.get("mode"),
        "installed": report,
        "removed": removed,
    }))
}

/// 退出后撤销：只还原「宿主托管」的补丁。
///
/// 判定用清单里的 `managedByHost`，不去重新探测引擎 —— 退出阶段目录可能已经不可访问，
/// 而清单自带还原所需的全部信息。
#[tauri::command]
pub async fn game_session_detach(game_dir: String) -> Result<Value, String> {
    let dir = PathBuf::from(&game_dir);
    let Some(manifest) = install::read_manifest(&dir) else {
        return Ok(json!({ "restored": false }));
    };
    if !manifest.managed_by_host {
        return Ok(json!({
            "restored": false,
            "pluginId": manifest.plugin_id,
            "reason": "手动安装的补丁不自动还原",
        }));
    }
    let report = tokio::task::spawn_blocking(move || install::restore(&dir))
        .await
        .map_err(|e| format!("还原任务失败: {e}"))??;
    Ok(json!({ "restored": report.restored, "report": report }))
}

/// 通道是否可用。`channel` 取自安装清单里的 pluginId。
#[tauri::command]
pub async fn game_channel_probe(
    app: tauri::AppHandle,
    game_dir: String,
) -> Result<Value, String> {
    let dir = PathBuf::from(&game_dir);
    let Some(manifest) = install::read_manifest(&dir) else {
        return Ok(json!({
            "alive": false,
            "channel": "none",
            "reason": "没有安装记录：游戏还没启动过，或补丁没装",
        }));
    };
    let channel = match channel_of(&app, &manifest, &dir).await {
        Ok(c) => c,
        Err(e) => {
            return Ok(json!({ "alive": false, "channel": "none", "reason": e }));
        }
    };

    if channel == "live" {
        let alive = live_ping().await;
        return Ok(json!({
            "alive": alive,
            "channel": "live",
            "port": LIVE_PORT,
            "reason": if alive { Value::Null } else { json!("游戏里的 HTTP 服务没有响应") },
        }));
    }

    let mut v = vxace_bridge::probe_channel(&dir).await?;
    if let Value::Object(ref mut m) = v {
        m.insert("channel".into(), json!("process"));
    }
    Ok(v)
}

/// 建立通道，返回端口。前端拿到端口后统一调 `cirno_connect`。
#[tauri::command]
pub async fn game_channel_connect(
    app: tauri::AppHandle,
    game_dir: String,
) -> Result<Value, String> {
    let dir = PathBuf::from(&game_dir);
    let Some(manifest) = install::read_manifest(&dir) else {
        return Err("没有安装记录：先在游戏详情页启用编辑器，或从应用里启动一次游戏".to_string());
    };
    let channel = channel_of(&app, &manifest, &dir).await?;

    if channel == "live" {
        if !live_ping().await {
            return Err(
                "游戏里的 HTTP 服务没有响应：确认游戏已启动，且启动前注入成功".to_string(),
            );
        }
        return Ok(json!({ "channel": "live", "port": LIVE_PORT }));
    }

    let port = vxace_bridge::connect_channel(&game_dir).await?;
    Ok(json!({ "channel": "process", "port": port }))
}

/// 判断该走哪条通道。
///
/// 优先用清单里的 `pluginId`（安装时写的，最可靠）。旧版手动安装的计划没有
/// 这个字段，此时回落到一次引擎解析 —— 只在 pluginId 为空时发生，不影响 2 秒轮询。
async fn channel_of(
    app: &tauri::AppHandle,
    manifest: &InstallManifest,
    dir: &Path,
) -> Result<String, String> {
    let (plugins, _) = commands::load_plugins(app).await?;
    if let Some(rec) = plugins.iter().find(|p| p.id() == manifest.plugin_id) {
        return Ok(rec.manifest.channel().to_string());
    }
    let resolved = commands::resolve_game(app, &dir.to_string_lossy()).await?;
    if resolved.get("matched").and_then(Value::as_bool) != Some(true) {
        return Err(format!(
            "安装时用的插件 {} 已不可用，也认不出这个目录",
            manifest.plugin_id
        ));
    }
    Ok(resolved
        .get("provider")
        .and_then(|p| p.get("channel"))
        .and_then(Value::as_str)
        .unwrap_or("process")
        .to_string())
}

async fn live_ping() -> bool {
    use crate::tools::cirno_mod::cdp::CirnoClient;
    tokio::task::spawn_blocking(|| {
        CirnoClient::new(LIVE_PORT)
            .get_value("/ping")
            .map(|v| v.as_str() == Some("pong"))
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false)
}

/// 工件目录：与详情页「启用编辑器」用的默认工作目录一致。
fn work_dir(game_dir: &Path) -> PathBuf {
    let parent = game_dir.parent().unwrap_or_else(|| Path::new("."));
    let parent = if parent.as_os_str().is_empty() {
        Path::new(".")
    } else {
        parent
    };
    let name = game_dir
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "game".to_string());
    parent.join("youguan-work").join(name)
}

/// 删除计划里 `cleanup` 列出的相对路径。装好之后才删，避免装失败把原件也弄没了。
fn cleanup(game_dir: &Path, plan: &Value) -> Vec<String> {
    let mut removed = Vec::new();
    let Some(list) = plan.get("cleanup").and_then(Value::as_array) else {
        return removed;
    };
    for item in list {
        let Some(rel) = item.as_str() else { continue };
        let Some(safe) = safe_rel(rel) else { continue };
        let p = game_dir.join(safe);
        if p.is_file() && std::fs::remove_file(&p).is_ok() {
            removed.push(rel.to_string());
        }
    }
    removed
}

/// 只接受游戏目录里的普通相对路径：拒绝绝对路径、盘符、`..`
fn safe_rel(rel: &str) -> Option<PathBuf> {
    let normalized = rel.replace('\\', "/");
    if normalized.starts_with('/') || normalized.contains(':') {
        return None;
    }
    let p = PathBuf::from(&normalized);
    if p.components().all(|c| matches!(c, Component::Normal(_))) {
        Some(p)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_rel_rejects_escape_attempts() {
        assert!(safe_rel("www/index.html").is_some());
        assert!(safe_rel("index.html").is_some());
        assert!(safe_rel("/etc/passwd").is_none());
        assert!(safe_rel("C:/Windows/x").is_none());
        assert!(safe_rel("../outside").is_none());
        assert!(safe_rel("www/../../x").is_none());
    }

    #[test]
    fn work_dir_sits_next_to_game_dir() {
        let d = work_dir(Path::new("E:/Games/Demo"));
        assert_eq!(d, PathBuf::from("E:/Games/youguan-work/Demo"));
    }

    #[test]
    fn cleanup_only_touches_listed_files() {
        let root = std::env::temp_dir().join(format!("yg_cleanup_{}", std::process::id()));
        let game = root.join("game");
        std::fs::create_dir_all(game.join("www")).unwrap();
        std::fs::write(game.join("www/index.html.cirno.bak"), b"x").unwrap();
        std::fs::write(game.join("www/keep.txt"), b"x").unwrap();

        let plan = json!({ "cleanup": ["www/index.html.cirno.bak", "../escape", "www/missing"] });
        let removed = cleanup(&game, &plan);

        assert_eq!(removed, vec!["www/index.html.cirno.bak"]);
        assert!(!game.join("www/index.html.cirno.bak").exists());
        assert!(game.join("www/keep.txt").exists());
        std::fs::remove_dir_all(&root).ok();
    }
}

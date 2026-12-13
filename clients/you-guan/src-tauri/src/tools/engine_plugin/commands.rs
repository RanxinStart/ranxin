//! 引擎插件的 Tauri 命令层
//!
//! 全部 async + spawn_blocking（插件扫描是文件 IO），单次调用的超时由调用方指定，
//! 未指定时用 `host::DEFAULT_TIMEOUT_MS`。错误统一转 String 便于前端处理。

use std::path::{Path, PathBuf};

use serde_json::{json, Value};

use super::host;
use super::install;
use super::PluginRecord;

fn app_plugins_dir(app: &tauri::AppHandle) -> Option<PathBuf> {
    use tauri::Manager;
    app.path().app_data_dir().ok().map(|d| d.join("plugins"))
}

pub(crate) async fn load_plugins(
    app: &tauri::AppHandle,
) -> Result<(Vec<PluginRecord>, Vec<Value>), String> {
    let dir = app_plugins_dir(app);
    tokio::task::spawn_blocking(move || super::discover(dir))
        .await
        .map_err(|e| format!("插件扫描任务失败: {e}"))
}

/// 列出所有可用插件（含 MV/MZ 的运行时通道插件），以及被拒绝的插件（附带原因），外加能力目录
#[tauri::command]
pub async fn engine_plugin_list(app: tauri::AppHandle) -> Result<Value, String> {
    let (plugins, rejected) = load_plugins(&app).await?;
    Ok(json!({
        "plugins": plugins.iter().map(|p| p.to_json()).collect::<Vec<_>>(),
        "rejected": rejected,
        "features": super::feature_catalog(),
    }))
}

/// 对给定游戏目录跑一遍所有插件的 probe
pub(crate) async fn probe_all(
    app: &tauri::AppHandle,
    game_dir: &str,
) -> Result<Vec<Value>, String> {
    let (plugins, _rejected) = load_plugins(app).await?;
    let mut reports: Vec<Value> = Vec::new();

    for p in plugins.iter().filter(|p| p.supports("probe")) {
        match host::invoke(p, "probe", json!({ "gameDir": game_dir }), 20_000).await {
            Ok(out) => {
                let mut v = out.result;
                if let Value::Object(ref mut m) = v {
                    m.insert("pluginId".to_string(), Value::String(p.id().to_string()));
                }
                reports.push(v);
            }
            Err(e) => reports.push(json!({
                "pluginId": p.id(),
                "matched": false,
                "reason": e,
            })),
        }
    }

    Ok(reports)
}

/// 对给定游戏目录跑一遍所有插件的 probe，返回各插件的判定结果
#[tauri::command]
pub async fn engine_plugin_probe(app: tauri::AppHandle, game_dir: String) -> Result<Value, String> {
    let reports = probe_all(&app, &game_dir).await?;
    Ok(json!({ "reports": reports }))
}

/// 解析「这个游戏由谁负责」——UI 只调这一个命令就能知道该亮哪些入口。
///
/// 返回命中最可信的提供者 + 它的能力清单；都没命中时 `matched: false`，
/// UI 应把所有引擎相关入口置灰。
///
/// 没有再区分"内置/外部"：MV/MZ 的运行时插件也只是清单里的一条，靠 `channel`
/// 表明能力由谁执行。
#[tauri::command]
pub async fn engine_resolve(app: tauri::AppHandle, game_dir: String) -> Result<Value, String> {
    resolve_game(&app, &game_dir).await
}

/// `engine_resolve` 的实现体。生命周期模块需要复用同一套判定，
/// 避免「详情页显示 A、启动流程用 B」这种两套口径。
pub(crate) async fn resolve_game(
    app: &tauri::AppHandle,
    game_dir: &str,
) -> Result<Value, String> {
    let (plugins, _rejected) = load_plugins(app).await?;
    if plugins.is_empty() {
        return Ok(json!({
            "matched": false,
            "gameDir": game_dir,
            "reason": "没有加载到任何插件。先在仓库根目录执行 npm run plugins:build（插件是独立进程，必须构建后才能被识别）",
            "reports": [],
        }));
    }
    let reports = probe_all(app, game_dir).await?;

    let best = reports
        .iter()
        .filter(|r| r.get("matched").and_then(|v| v.as_bool()).unwrap_or(false))
        .max_by(|a, b| {
            let ca = a.get("confidence").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let cb = b.get("confidence").and_then(|v| v.as_f64()).unwrap_or(0.0);
            ca.partial_cmp(&cb).unwrap_or(std::cmp::Ordering::Equal)
        });

    let Some(best) = best else {
        return Ok(json!({
            "matched": false,
            "gameDir": game_dir,
            "reason": "没有插件认得这个目录",
            "reports": reports,
        }));
    };

    let plugin_id = best.get("pluginId").and_then(|v| v.as_str()).unwrap_or("");

    let provider = match plugins.iter().find(|p| p.id() == plugin_id) {
        Some(p) => p.to_json(),
        None => {
            return Ok(json!({
                "matched": false,
                "gameDir": game_dir,
                "reason": format!("命中的插件 {plugin_id} 已不可用"),
                "reports": reports,
            }))
        }
    };

    Ok(json!({
        "matched": true,
        "gameDir": game_dir,
        "engineId": best.get("engineId"),
        "displayName": best.get("displayName"),
        "variant": best.get("variant"),
        "confidence": best.get("confidence"),
        "evidence": best.get("evidence").cloned().unwrap_or_else(|| json!([])),
        "provider": provider,
        "reports": reports,
    }))
}

/// 调用某个插件的某个能力。只允许调用清单里声明过的能力（能力门禁）。
#[tauri::command]
pub async fn engine_plugin_invoke(
    app: tauri::AppHandle,
    plugin_id: String,
    method: String,
    params: Option<Value>,
    timeout_ms: Option<u64>,
) -> Result<Value, String> {
    let (plugins, _rejected) = load_plugins(&app).await?;
    let p = plugins
        .iter()
        .find(|p| p.id() == plugin_id)
        .ok_or_else(|| format!("未找到插件: {plugin_id}"))?;

    // live 通道的插件只为识别与「启动前准备」而存在：读写由游戏内 HTTP 服务执行。
    // 这不是"内置特例"，任何声明 channel=live 的插件都走这条说明。
    // prepare 是准入例外：它产出的工件由宿主落盘，本来就不经过运行时通道。
    if p.manifest.channel() == "live"
        && method != "probe"
        && method != "hello"
        && method != "prepare"
    {
        return Err(format!(
            "{} 的能力由游戏内运行时通道提供，不走插件 RPC（{method}）；请使用 /game 与 /translate 系列命令",
            plugin_id
        ));
    }

    if method != "hello" && !p.supports(&method) {
        return Err(format!(
            "插件 {} 未声明能力 {method}（已声明: {:?}）",
            plugin_id, p.manifest.capabilities
        ));
    }

    let out = host::invoke(
        p,
        &method,
        params.unwrap_or_else(|| json!({})),
        timeout_ms.unwrap_or(host::DEFAULT_TIMEOUT_MS),
    )
    .await?;

    Ok(json!({ "result": out.result, "notices": out.notices }))
}

// ── 安装 / 还原 ─────────────────────────────────────────────────────
//
// 这一层是宿主唯一会写游戏目录的地方。插件产出的工件到这里才"生效"，
// 并且一定伴随 `.youguan-install.json` 清单 + `Game.ini.youguan.bak` 备份，
// 保证任何时刻都能一键还原。

/// 安装补丁：把插件产出的工件落到游戏目录，并把 `Game.ini` 的 `Scripts=` 指过去
#[tauri::command]
pub async fn engine_plugin_install(
    game_dir: String,
    artifact: String,
    trs_file: String,
    script_value: Option<String>,
) -> Result<Value, String> {
    let value = script_value.unwrap_or_else(|| "Data\\Cirno.rvdata2".to_string());
    let report = tokio::task::spawn_blocking(move || {
        install::install(
            Path::new(&game_dir),
            Path::new(&artifact),
            Path::new(&trs_file),
            &value,
        )
    })
    .await
    .map_err(|e| format!("安装任务失败: {e}"))??;

    serde_json::to_value(report).map_err(|e| format!("序列化安装结果失败: {e}"))
}

/// 通用安装：直接消费插件 `apply` 返回的 `plan`。
/// 与 RGSS 专用安装共存，新的引擎插件都走这一条。
#[tauri::command]
pub async fn engine_plugin_install_plan(
    game_dir: String,
    plan: serde_json::Value,
) -> Result<Value, String> {
    let report = tokio::task::spawn_blocking(move || {
        super::install::install_plan(Path::new(&game_dir), &plan)
    })
    .await
    .map_err(|e| format!("安装任务失败: {e}"))??;

    serde_json::to_value(report).map_err(|e| format!("序列化安装结果失败: {e}"))
}

/// 还原：备份覆盖回 `Game.ini`，删掉补丁文件与清单。**幂等**，重复调用不会报错
#[tauri::command]
pub async fn engine_plugin_restore(game_dir: String) -> Result<Value, String> {
    let report = tokio::task::spawn_blocking(move || install::restore(Path::new(&game_dir)))
        .await
        .map_err(|e| format!("还原任务失败: {e}"))??;

    serde_json::to_value(report).map_err(|e| format!("序列化还原结果失败: {e}"))
}

/// 查询安装状态：UI 用它决定显示"安装"还是"还原"
#[tauri::command]
pub async fn engine_plugin_install_state(game_dir: String) -> Result<Value, String> {
    let dir = PathBuf::from(&game_dir);
    let manifest = install::read_manifest(&dir);
    let files = manifest
        .as_ref()
        .map(|m| {
            m.files
                .iter()
                .map(|rel| {
                    json!({
                        "path": rel,
                        "exists": dir.join(rel).is_file(),
                    })
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    Ok(json!({
        "installed": manifest.is_some(),
        "manifest": manifest,
        "files": files,
        "iniBackupExists": dir.join(install::INI_BACKUP).is_file(),
    }))
}

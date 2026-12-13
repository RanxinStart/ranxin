// 琪露诺修改器 Tauri commands
// 暴露给前端调用的接口：连接/断开/状态 + 金币/玩家/角色/背包/地图/穿墙/瞬移
// 通信方式：HTTP 调用游戏内注入的脚本（端口 9223）
// 所有命令都是 async + spawn_blocking，避免阻塞 webview 主线程

use std::sync::Mutex;

use serde_json::Value;
use tauri::State;

use super::cdp::{check_port, scan_ports, CirnoClient};

const DEFAULT_PORT: u16 = 9223;

/// 琪露诺修改器全局状态：持有可选的 HTTP 客户端 + 端口 + 运行日志
pub struct CirnoState {
    client: Mutex<Option<CirnoClient>>,
    port: Mutex<u16>,
    logs: Mutex<Vec<String>>,
}

impl Default for CirnoState {
    fn default() -> Self {
        Self {
            client: Mutex::new(None),
            port: Mutex::new(DEFAULT_PORT),
            logs: Mutex::new(Vec::new()),
        }
    }
}

impl CirnoState {
    pub fn push_log(&self, msg: impl Into<String>) {
        if let Ok(mut logs) = self.logs.lock() {
            use std::time::{SystemTime, UNIX_EPOCH};
            let secs = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let h = ((secs / 3600 + 8) % 24) as u32;
            let m = ((secs / 60) % 60) as u32;
            let s = (secs % 60) as u32;
            logs.push(format!("[{:02}:{:02}:{:02}] {}", h, m, s, msg.into()));
            if logs.len() > 200 {
                let drain_to = logs.len() - 200;
                logs.drain(0..drain_to);
            }
        }
    }

    pub fn get_logs(&self) -> Vec<String> {
        self.logs
            .lock()
            .map(|l| l.clone())
            .unwrap_or_default()
    }

    /// 获取当前客户端的克隆（CirnoClient 是廉价的，只持有 port）
    fn client_clone(&self) -> Result<CirnoClient, String> {
        let guard = self.client.lock().map_err(|e| format!("锁失败: {}", e))?;
        guard.as_ref().map(|c| CirnoClient::new(c.port())).ok_or_else(|| "未连接到游戏".to_string())
    }
}

// ─── 连接管理 ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cirno_connect(state: State<'_, CirnoState>, port: Option<u16>) -> Result<(), String> {
    let port = port.unwrap_or(DEFAULT_PORT);
    state.push_log(format!("cirno_connect(port={}) 开始", port));

    // 在 blocking 线程池里做 TCP 连接，避免阻塞 webview
    let result = tokio::task::spawn_blocking(move || {
        let client = CirnoClient::new(port);
        let r = client.get_value("/ping")?;
        // 返回客户端（重新构造，因为 CirnoClient 是廉价的）
        Ok::<_, String>((client, r))
    })
    .await
    .map_err(|e| format!("任务失败: {}", e))?;

    match result {
        Ok((_client, v)) => {
            state.push_log(format!("cirno_connect(port={}) 成功，ping 返回: {}", port, v));
            let mut p = state.port.lock().map_err(|e| format!("锁失败: {}", e))?;
            *p = port;
            let mut guard = state.client.lock().map_err(|e| format!("锁失败: {}", e))?;
            *guard = Some(CirnoClient::new(port));
            Ok(())
        }
        Err(e) => {
            state.push_log(format!("cirno_connect(port={}) 失败: {}", port, e));
            Err(e)
        }
    }
}

#[tauri::command]
pub async fn cirno_disconnect(state: State<'_, CirnoState>) -> Result<(), String> {
    let mut guard = state.client.lock().map_err(|e| format!("锁失败: {}", e))?;
    *guard = None;
    state.push_log("cirno_disconnect");
    Ok(())
}

#[tauri::command]
pub async fn cirno_status(state: State<'_, CirnoState>) -> Result<bool, String> {
    let guard = state.client.lock().map_err(|e| format!("锁失败: {}", e))?;
    Ok(guard.is_some())
}

/// 检查游戏 HTTP 服务是否在线（不建立持久连接）
#[tauri::command]
pub async fn cirno_ping(state: State<'_, CirnoState>, port: Option<u16>) -> Result<bool, String> {
    let port = port.unwrap_or(DEFAULT_PORT);
    let result = tokio::task::spawn_blocking(move || {
        let client = CirnoClient::new(port);
        client.get_value("/ping")
    })
    .await
    .map_err(|e| format!("任务失败: {}", e))?;

    match result {
        Ok(_) => {
            state.push_log(format!("cirno_ping(port={}) 成功", port));
            Ok(true)
        }
        Err(e) => {
            state.push_log(format!("cirno_ping(port={}) 失败: {}", port, e));
            Ok(false)
        }
    }
}

// ─── 内部辅助：在 blocking 线程跑一个调用，避免阻塞 webview ──────────────────────

async fn call_sync<T, F>(state: State<'_, CirnoState>, f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce(&CirnoClient) -> Result<T, String> + Send + 'static,
{
    let client = state.client_clone()?;
    tokio::task::spawn_blocking(move || f(&client))
        .await
        .map_err(|e| format!("任务失败: {}", e))?
}

// ─── 通用执行 ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cirno_eval(state: State<'_, CirnoState>, expression: String) -> Result<Value, String> {
    call_sync(state, move |c| {
        let body = c.post_body("/eval", &expression)?;
        let v: Value = serde_json::from_str(&body).map_err(|e| format!("解析 JSON 失败: {}", e))?;
        if v.get("ok").and_then(|o| o.as_bool()) == Some(true) {
            Ok(v.get("value").cloned().unwrap_or(Value::Null))
        } else {
            Err(v.get("error")
                .and_then(|e| e.as_str())
                .unwrap_or("unknown error")
                .to_string())
        }
    })
    .await
}

// ─── 金币 ──────────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cirno_get_gold(state: State<'_, CirnoState>) -> Result<i64, String> {
    let v = call_sync(state, |c| c.get_value("/gold")).await?;
    v.as_i64().ok_or_else(|| format!("金币值不是整数: {}", v))
}

#[tauri::command]
pub async fn cirno_set_gold(state: State<'_, CirnoState>, value: i64) -> Result<(), String> {
    call_sync(state, move |c| c.post_value(&format!("/gold?value={}", value))).await?;
    Ok(())
}

// ─── 玩家位置/穿墙/瞬移 ─────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cirno_get_player(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/player")).await
}

#[tauri::command]
pub async fn cirno_teleport(
    state: State<'_, CirnoState>,
    map_id: i32,
    x: i32,
    y: i32,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/teleport?mapId={}&x={}&y={}", map_id, x, y))
    })
    .await?;
    Ok(())
}

#[tauri::command]
pub async fn cirno_set_through(state: State<'_, CirnoState>, on: bool) -> Result<(), String> {
    call_sync(state, move |c| c.post_value(&format!("/through?on={}", on))).await?;
    Ok(())
}

// ─── 地图列表 ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cirno_get_maps(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/maps")).await
}

// ─── 角色列表与属性 ──────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cirno_get_actors(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/actors")).await
}

#[tauri::command]
pub async fn cirno_patch_actor(
    state: State<'_, CirnoState>,
    id: i32,
    patch: Value,
) -> Result<(), String> {
    let body = serde_json::to_string(&patch).map_err(|e| format!("序列化 patch 失败: {}", e))?;
    call_sync(state, move |c| c.post_body_value(&format!("/actor?id={}", id), &body)).await?;
    Ok(())
}

// ─── 背包 ──────────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn cirno_get_items(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/items")).await
}

#[tauri::command]
pub async fn cirno_set_item(
    state: State<'_, CirnoState>,
    id: i32,
    kind: String,
    count: i32,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/item?id={}&kind={}&count={}", id, kind, count))
    })
    .await?;
    Ok(())
}

// ─── 调试 ──────────────────────────────────────────────────────────────────────

/// 调试：扫描本地端口范围，找出哪些端口在监听
#[tauri::command]
pub async fn cirno_scan_ports(state: State<'_, CirnoState>, from: u16, to: u16) -> Result<Vec<u16>, String> {
    let ports = tokio::task::spawn_blocking(move || scan_ports(from, to))
        .await
        .map_err(|e| format!("任务失败: {}", e))?;
    state.push_log(format!("cirno_scan_ports({}-{}) = {:?}", from, to, ports));
    Ok(ports)
}

/// 调试：检查指定端口是否在监听
#[tauri::command]
pub async fn cirno_check_port(_state: State<'_, CirnoState>, port: u16) -> Result<bool, String> {
    Ok(tokio::task::spawn_blocking(move || check_port(port))
        .await
        .map_err(|e| format!("任务失败: {}", e))?)
}

/// 调试：读取后端运行日志（不依赖前端 console）
#[tauri::command]
pub async fn cirno_get_logs(state: State<'_, CirnoState>) -> Result<Vec<String>, String> {
    Ok(state.get_logs())
}

// ─── 计时器 ────────────────────────────────────────────────────────────────────

/// 获取所有计时器
#[tauri::command]
pub async fn cirno_get_timers(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/timers")).await
}

/// 设置某个计时器的秒数/工作状态/可见性
/// working 和 visible 是可选的，没传就不附加到 URL
#[tauri::command]
pub async fn cirno_set_timer(
    state: State<'_, CirnoState>,
    id: i32,
    seconds: i32,
    working: Option<bool>,
    visible: Option<bool>,
) -> Result<(), String> {
    call_sync(state, move |c| {
        // 拼接 query string，可选参数未传则不附加
        let mut path = format!("/timer?id={}&seconds={}", id, seconds);
        if let Some(w) = working {
            path.push_str(&format!("&working={}", w));
        }
        if let Some(v) = visible {
            path.push_str(&format!("&visible={}", v));
        }
        c.post_value(&path)
    })
    .await?;
    Ok(())
}

// ─── 系统 ──────────────────────────────────────────────────────────────────────

/// 获取系统设置（音量等）
#[tauri::command]
pub async fn cirno_get_system(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/system")).await
}

/// 设置某种音量（kind: bgm/bgs/me/se）
#[tauri::command]
pub async fn cirno_set_volume(
    state: State<'_, CirnoState>,
    kind: String,
    volume: i32,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/system/volume?kind={}&volume={}", kind, volume))
    })
    .await?;
    Ok(())
}

// ─── 变量与开关批量 ──────────────────────────────────────────────────────────────

/// 批量获取所有变量 [{id, name, value}, ...]
#[tauri::command]
pub async fn cirno_get_variables_batch(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/variables")).await
}

/// 设置单个变量的值
#[tauri::command]
pub async fn cirno_set_variable(
    state: State<'_, CirnoState>,
    id: i32,
    value: i32,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/variable?id={}&value={}", id, value))
    })
    .await?;
    Ok(())
}

/// 批量获取所有开关
#[tauri::command]
pub async fn cirno_get_switches_batch(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/switches")).await
}

/// 设置单个开关的值
#[tauri::command]
pub async fn cirno_set_switch(
    state: State<'_, CirnoState>,
    id: i32,
    value: bool,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/switch?id={}&value={}", id, value))
    })
    .await?;
    Ok(())
}

// ─── 角色技能/装备/状态 ──────────────────────────────────────────────────────────

/// 获取角色已学技能列表
#[tauri::command]
pub async fn cirno_get_actor_skills(
    state: State<'_, CirnoState>,
    id: i32,
) -> Result<Value, String> {
    call_sync(state, move |c| c.get_value(&format!("/actor/skills?id={}", id))).await
}

/// 添加/移除角色技能（action: add | remove）
#[tauri::command]
pub async fn cirno_set_actor_skill(
    state: State<'_, CirnoState>,
    actor_id: i32,
    skill_id: i32,
    action: String,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!(
            "/actor/skill?actorId={}&skillId={}&action={}",
            actor_id, skill_id, action
        ))
    })
    .await?;
    Ok(())
}

/// 获取角色装备列表
#[tauri::command]
pub async fn cirno_get_actor_equips(
    state: State<'_, CirnoState>,
    id: i32,
) -> Result<Value, String> {
    call_sync(state, move |c| c.get_value(&format!("/actor/equips?id={}", id))).await
}

/// 设置角色某槽位装备（slot: weapon/shield/head/body/accessory，itemId=0 表示卸下）
#[tauri::command]
pub async fn cirno_set_actor_equip(
    state: State<'_, CirnoState>,
    actor_id: i32,
    slot: String,
    item_id: i32,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!(
            "/actor/equip?actorId={}&slot={}&itemId={}",
            actor_id, slot, item_id
        ))
    })
    .await?;
    Ok(())
}

/// 获取角色附加状态列表
#[tauri::command]
pub async fn cirno_get_actor_states(
    state: State<'_, CirnoState>,
    id: i32,
) -> Result<Value, String> {
    call_sync(state, move |c| c.get_value(&format!("/actor/states?id={}", id))).await
}

/// 添加/移除角色状态（action: add | remove）
#[tauri::command]
pub async fn cirno_set_actor_state(
    state: State<'_, CirnoState>,
    actor_id: i32,
    state_id: i32,
    action: String,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!(
            "/actor/state?actorId={}&stateId={}&action={}",
            actor_id, state_id, action
        ))
    })
    .await?;
    Ok(())
}

// ─── 数据库全量 ──────────────────────────────────────────────────────────────────

/// 获取数据库物品列表
#[tauri::command]
pub async fn cirno_get_data_items(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/data/items")).await
}

/// 获取数据库武器列表
#[tauri::command]
pub async fn cirno_get_data_weapons(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/data/weapons")).await
}

/// 获取数据库防具列表
#[tauri::command]
pub async fn cirno_get_data_armors(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/data/armors")).await
}

/// 获取数据库技能列表
#[tauri::command]
pub async fn cirno_get_data_skills(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/data/skills")).await
}

// ─── 翻译：导出 / 导入 / 中间件 ──────────────────────────────────────────────────

/// 导出游戏内可翻译文本
/// scope: "current" 仅当前地图 | "all" 全部地图（读 MapXXX.json）
#[tauri::command]
pub async fn cirno_translate_export(
    state: State<'_, CirnoState>,
    scope: Option<String>,
) -> Result<Value, String> {
    let scope = scope.unwrap_or_else(|| "all".to_string());
    let path = format!("/translate/export?scope={}", scope);
    call_sync(state, move |c| c.get_value(&path)).await
}

/// （新增）导出可翻译文本 + P0/P1/P2 分级
/// 返回 { text: {原文:""}, priority: {原文:"P0"|"P1"|"P2"}, counts: {P0,P1,P2}, total }
/// names: true 时把变量名/开关名一起收集（默认 false）
#[tauri::command]
pub async fn cirno_translate_export_detail(
    state: State<'_, CirnoState>,
    scope: Option<String>,
    names: Option<bool>,
) -> Result<Value, String> {
    let scope = scope.unwrap_or_else(|| "all".to_string());
    let names = if names.unwrap_or(false) { "1" } else { "0" };
    let path = format!("/translate/export/detail?scope={}&names={}", scope, names);
    call_sync(state, move |c| c.get_value(&path)).await
}

/// 导入翻译文本（覆盖游戏内存中的文本数据）
#[tauri::command]
pub async fn cirno_translate_import(
    state: State<'_, CirnoState>,
    translations: String,
) -> Result<Value, String> {
    call_sync(state, move |c| c.post_body_value("/translate/import", &translations)).await
}

/// 文本处理中间件：传入文本与规则，返回处理后的文本
/// body 形如 {"text":"...", "rules":[...]}，rules 省略时用游戏内已存储规则
#[tauri::command]
pub async fn cirno_translate_process(
    state: State<'_, CirnoState>,
    payload: String,
) -> Result<Value, String> {
    call_sync(state, move |c| c.post_body_value("/translate/process", &payload)).await
}

/// 读取已存储的文本处理规则
#[tauri::command]
pub async fn cirno_translate_get_rules(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/translate/rules")).await
}

/// 设置文本处理规则
#[tauri::command]
pub async fn cirno_translate_set_rules(
    state: State<'_, CirnoState>,
    rules: String,
) -> Result<Value, String> {
    call_sync(state, move |c| c.post_body_value("/translate/rules", &rules)).await
}

/// 获取中间件处理日志
#[tauri::command]
pub async fn cirno_translate_get_logs(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/translate/logs")).await
}

/// 清空实时文本捕获日志
#[tauri::command]
pub async fn cirno_translate_clear_logs(state: State<'_, CirnoState>) -> Result<(), String> {
    call_sync(state, |c| c.post_value("/translate/clearLogs")).await?;
    Ok(())
}

/// 切换实时替换开关（开启后游戏内显示处理后的文本）
#[tauri::command]
pub async fn cirno_translate_toggle_capture(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.post_value("/translate/capture/toggle")).await
}

/// 获取捕获配置（liveReplace 状态 + 日志数量）
#[tauri::command]
pub async fn cirno_translate_get_capture_config(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/translate/capture/config")).await
}

/// 清除已存储的翻译（取消地图加载后的自动重新应用）
#[tauri::command]
pub async fn cirno_translate_clear(state: State<'_, CirnoState>) -> Result<(), String> {
    call_sync(state, |c| c.post_value("/translate/clear")).await?;
    Ok(())
}

/// 获取游戏目录路径（供前端文件对话框默认目录使用）
#[tauri::command]
pub async fn cirno_get_game_path(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/game/path")).await
}

/// 获取翻译状态（是否已存储翻译 + 条目数）
#[tauri::command]
pub async fn cirno_translate_get_status(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/translate/status")).await
}

/// 获取快捷键配置
#[tauri::command]
pub async fn cirno_get_shortcuts(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/shortcuts")).await
}

/// 设置快捷键配置（穿墙/截图/加速/胜利/失败/自动对话）
/// 快捷键值做 URL 编码：组合键含 '+'（如 'Ctrl+1'），裸拼进 query 会被
/// 游戏端 querystring 解码成空格（'Ctrl 1'）导致组合键永远无法匹配
#[tauri::command]
pub async fn cirno_set_shortcuts(
    state: State<'_, CirnoState>,
    through: Option<String>,
    screenshot: Option<String>,
    speed: Option<String>,
    win: Option<String>,
    lose: Option<String>,
    auto_dialog: Option<String>,
) -> Result<Value, String> {
    fn encode_query_value(s: &str) -> String {
        let mut out = String::with_capacity(s.len());
        for &b in s.as_bytes() {
            match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                    out.push(b as char)
                }
                _ => out.push_str(&format!("%{:02X}", b)),
            }
        }
        out
    }
    let mut parts: Vec<String> = Vec::new();
    if let Some(t) = &through {
        parts.push(format!("through={}", encode_query_value(t)));
    }
    if let Some(s) = &screenshot {
        parts.push(format!("screenshot={}", encode_query_value(s)));
    }
    if let Some(s) = &speed {
        parts.push(format!("speed={}", encode_query_value(s)));
    }
    if let Some(w) = &win {
        parts.push(format!("win={}", encode_query_value(w)));
    }
    if let Some(l) = &lose {
        parts.push(format!("lose={}", encode_query_value(l)));
    }
    if let Some(a) = &auto_dialog {
        parts.push(format!("autoDialog={}", encode_query_value(a)));
    }
    let query = format!("/shortcuts?{}", parts.join("&"));
    call_sync(state, move |c| c.post_value(&query)).await
}

/// 设置游戏加速配置（倍率 + 模式）
#[tauri::command]
pub async fn cirno_set_speed(
    state: State<'_, CirnoState>,
    mult: i32,
    mode: String,
) -> Result<Value, String> {
    call_sync(state, move |c| c.post_value(&format!("/speed/set?mult={}&mode={}", mult, mode))).await
}

/// 查询加速状态
#[tauri::command]
pub async fn cirno_get_speed_status(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/speed/status")).await
}

/// 设置自动对话配置（间隔秒数 + 开关）
#[tauri::command]
pub async fn cirno_set_auto_dialog(
    state: State<'_, CirnoState>,
    interval: Option<i32>,
    on: Option<bool>,
) -> Result<Value, String> {
    let mut parts: Vec<String> = Vec::new();
    if let Some(i) = interval {
        parts.push(format!("interval={}", i));
    }
    if let Some(o) = on {
        parts.push(format!("on={}", o));
    }
    let query = if parts.is_empty() {
        "/autodialog/set".to_string()
    } else {
        format!("/autodialog/set?{}", parts.join("&"))
    };
    call_sync(state, move |c| c.post_value(&query)).await
}

/// 查询自动对话状态
#[tauri::command]
pub async fn cirno_get_auto_dialog_status(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/autodialog/status")).await
}

/// 切换自动对话开关
#[tauri::command]
pub async fn cirno_auto_dialog_toggle(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.post_value("/autodialog/toggle")).await
}

/// 切换加速开关
#[tauri::command]
pub async fn cirno_speed_toggle(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.post_value("/speed/toggle")).await
}

/// 强制关闭加速
#[tauri::command]
pub async fn cirno_speed_off(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.post_value("/speed/off")).await
}

/// 战斗立即胜利
#[tauri::command]
pub async fn cirno_battle_win(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.post_value("/battle/win")).await
}

/// 战斗立即失败
#[tauri::command]
pub async fn cirno_battle_lose(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.post_value("/battle/lose")).await
}

/// 手动触发截图，返回 base64 数据
#[tauri::command]
pub async fn cirno_take_screenshot(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.post_value("/screenshot/take")).await
}

/// 获取待处理截图列表
#[tauri::command]
pub async fn cirno_get_screenshots(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/screenshot/list")).await
}

/// 清空待处理截图列表
#[tauri::command]
pub async fn cirno_clear_screenshots(state: State<'_, CirnoState>) -> Result<(), String> {
    call_sync(state, |c| c.post_value("/screenshot/clear")).await?;
    Ok(())
}

// ─── 地图网格 ────────────────────────────────────────────────────────────────────

/// 获取指定地图的网格信息（路径参数 map_id 需要嵌入 URL）
#[tauri::command]
pub async fn cirno_get_map_grid(
    state: State<'_, CirnoState>,
    map_id: i32,
) -> Result<Value, String> {
    // 闭包要 move，path 先在闭包外构造好
    let path = format!("/maps/{}/grid", map_id);
    call_sync(state, move |c| c.get_value(&path)).await
}

/// 获取指定地图的不可通行格子列表 [{x, y}, ...]
/// 仅当 map_id === 当前地图时返回有效数据，其他返回空数组
#[tauri::command]
pub async fn cirno_get_map_blocked(
    state: State<'_, CirnoState>,
    map_id: i32,
) -> Result<Value, String> {
    let path = format!("/maps/{}/blocked", map_id);
    call_sync(state, move |c| c.get_value(&path)).await
}

// ─── 存档备份/恢复 ────────────────────────────────────────────────────────────────

/// 备份当前存档，返回备份标识（路径或 id）
#[tauri::command]
pub async fn cirno_backup_save(state: State<'_, CirnoState>) -> Result<String, String> {
    let v = call_sync(state, |c| c.post_value("/save/backup")).await?;
    v.as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| format!("备份返回值不是字符串: {}", v))
}

/// 从备份标识恢复存档
#[tauri::command]
pub async fn cirno_restore_save(
    state: State<'_, CirnoState>,
    backup_id: String,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/save/restore?id={}", backup_id))
    })
    .await?;
    Ok(())
}

// ─── 操作日志（前端推送） ────────────────────────────────────────────────────────

/// 前端推送一条操作日志到后端运行日志
/// level: INFO | WARN | ERROR
/// 格式化为 [LEVEL] action - target - result
#[tauri::command]
pub async fn cirno_push_log(
    state: State<'_, CirnoState>,
    level: String,
    action: String,
    target: String,
    result: String,
) -> Result<(), String> {
    // 不走 HTTP，直接写入 state.logs（push_log 内部会加时间戳前缀）
    state.push_log(format!("[{}] {} - {} - {}", level, action, target, result));
    Ok(())
}

// ─── 事件管理 ──────────────────────────────────────────────────────────────────

/// 获取当前地图事件列表（含运行时状态）
#[tauri::command]
pub async fn cirno_get_current_events(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/events/current")).await
}

/// 获取公共事件列表
#[tauri::command]
pub async fn cirno_get_common_events(state: State<'_, CirnoState>) -> Result<Value, String> {
    call_sync(state, |c| c.get_value("/events/common")).await
}

/// 启动当前地图事件
#[tauri::command]
pub async fn cirno_start_event(state: State<'_, CirnoState>, event_id: i32) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/event/start?eventId={}", event_id))
    })
    .await?;
    Ok(())
}

/// 预约公共事件
#[tauri::command]
pub async fn cirno_start_common_event(state: State<'_, CirnoState>, id: i32) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/event/common/start?id={}", id))
    })
    .await?;
    Ok(())
}

/// 擦除事件（临时禁用）
#[tauri::command]
pub async fn cirno_erase_event(state: State<'_, CirnoState>, event_id: i32) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/event/erase?eventId={}", event_id))
    })
    .await?;
    Ok(())
}

/// 刷新事件（重新读取页面条件）
#[tauri::command]
pub async fn cirno_refresh_events(state: State<'_, CirnoState>) -> Result<(), String> {
    call_sync(state, |c| c.post_value("/event/refresh")).await?;
    Ok(())
}

/// 获取事件自开关状态
#[tauri::command]
pub async fn cirno_get_self_switches(state: State<'_, CirnoState>, event_id: i32) -> Result<Value, String> {
    call_sync(state, move |c| c.get_value(&format!("/event/selfswitches?eventId={}", event_id))).await
}

/// 设置事件自开关
#[tauri::command]
pub async fn cirno_set_self_switch(
    state: State<'_, CirnoState>,
    event_id: i32,
    key: String,
    value: bool,
) -> Result<(), String> {
    call_sync(state, move |c| {
        c.post_value(&format!("/event/selfswitch?eventId={}&key={}&value={}", event_id, key, value))
    })
    .await?;
    Ok(())
}

// ─── Windows 系统 Toast 通知 ──────────────────────────────────────────────────

/// 显示 Windows 系统 Toast 通知（超高层级，即使游戏聚焦也能看到）
/// 通过 PowerShell 调用 Windows Runtime ToastNotification，无需额外 Rust 依赖
#[tauri::command]
pub async fn cirno_show_system_toast(title: String, message: String) -> Result<(), String> {
    // 转义单引号（PowerShell 字符串用单引号包裹）
    let title_esc = title.replace('\'', "''");
    let message_esc = message.replace('\'', "''");

    // PowerShell 脚本：调用 Windows Runtime ToastNotification
    // 使用 BurntToast 模块（若未安装则回退到气球通知）
    let script = format!(
        r#"
        $ErrorActionPreference = 'SilentlyContinue'
        $title = '{title}'
        $msg = '{message}'
        try {{
            # 尝试使用 Windows Runtime Toast（Win10+ 原生 Toast）
            [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
            [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
            $template = @"
<toast>
    <visual>
        <binding template="ToastGeneric">
            <text>$title</text>
            <text>$msg</text>
        </binding>
    </visual>
    <audio src="ms-winsoundevent:Notification.Default"/>
</toast>
"@
            $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
            $xml.LoadXml($template)
            $toast = New-Object Windows.UI.Notifications.ToastNotification $xml
            $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Cirno Mod')
            $notifier.Show($toast)
        }} catch {{
            # 回退：写入事件日志（不使用 MessageBox —— 模态框会阻塞到用户点击，无法超时回收）
            Write-EventLog -LogName Application -Source 'Application Error' -EventId 1 -EntryType Information -Message "$title: $msg" 2>$null
        }}
        "#,
        title = title_esc,
        message = message_esc
    );

    // 子进程必须带超时：Toast 路径不可用时 PowerShell 可能长时间不退出。
    // kill_on_drop 保证超时后子进程被回收，不会永久占用线程。
    let mut child = tokio::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("PowerShell 执行失败: {}", e))?;

    tokio::time::timeout(std::time::Duration::from_secs(5), child.wait())
        .await
        .map_err(|_| "系统通知超时（5s）".to_string())?
        .map_err(|e| format!("PowerShell 执行失败: {}", e))?;

    Ok(())
}

//! YouGuan 引擎插件：SRPG Studio
//!
//! 【无真实样本，按公开结构规范实现，未真机验证】
//! - MTool 逆向结论：SRPG Studio 工程常见 `Game.exe` + `Data/`，数据文件是 `.db`
//!   （自定义二进制，不是 SQLite）或 `.srpgdata`；脚本文本在工程源码里是
//!   `.txt` / `.json` 风格，运行时打包。MTool 用 `SRPGHook.dll`（ATL COM + doEvals）
//!   在运行时 patch；本项目只做**文件通道**。
//! - 只处理可识别的文本 / 弱结构数据；`.db` / `.srpgdata` 的字节布局未知，
//!   绝不猜测字节偏移改写二进制，遇到不认识的二进制明确报 `UNSUPPORTED_VARIANT`。
//! - `probe` / `unpack` / `collect` / `apply` 的实现与统计口径对齐 vxace / krkr 插件；
//!   `apply` 只产出补丁文件与通用 plan，安装/还原由宿主执行。
//! - 单测全部使用手工构造的合成夹具，不冒充真实样本验证。

mod data;
mod trs;

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use youguan_plugin_sdk as sdk;

const PLUGIN_ID: &str = "srpg";
const ENGINE_ID: &str = "srpg-studio";
const DISPLAY_NAME: &str = "SRPG Studio";
const VERSION: &str = env!("CARGO_PKG_VERSION");
const CAPABILITIES: [&str; 4] = ["probe", "unpack", "collect", "apply"];
const SUGGESTED_FONT: &str = "Microsoft YaHei|SimHei|MS Gothic";

/// 通用 plan 的假设说明：唯一未验证的运行时前提写在这里，由宿主展示给用户。
const ASSUMPTION: &str = "【无真实样本，按公开结构规范实现，未真机验证】SRPG Studio 工程据 MTool 逆向结论为 Game.exe + Data/，数据文件为 .db/.srpgdata 自定义二进制或运行时打包的 .txt/.json 脚本。本补丁把改写后的文本写到 outDir 的同相对路径（plan.copy 的 to 为游戏内相对路径），期望宿主安装时以松散文件覆盖 Data/ 下原文；该覆盖行为未在本机真实样本上验证。.db/.srpgdata 的具体字节布局未知，插件只保守识别连续的长度前缀字符串段用于取词，绝不猜测字节偏移改写二进制；遇到不认识的二进制返回 UNSUPPORTED_VARIANT。";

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

fn notice<W: Write>(w: &mut W, method: &str, params: Value) {
    let n = sdk::RpcNotice { method: method.to_string(), params };
    if let Ok(s) = serde_json::to_string(&n) {
        let _ = writeln!(w, "{s}");
        let _ = w.flush();
    }
}

fn dispatch<W: Write>(req: sdk::RpcRequest, out: &mut W) -> sdk::RpcResponse {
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
        "unpack" => cmd_unpack(&req.params, out),
        "collect" => cmd_collect(&req.params, out),
        "apply" => cmd_apply(&req.params, out),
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

fn abs_path(p: &Path) -> PathBuf {
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_default().join(p)
    }
}

/// 工作目录绝不能落在游戏目录里（防污染游戏文件）。
/// 先词典规范化（目标可能还不存在），再补一次 canonicalize（符号链接 / 8.3 短名）。
fn guard_out_dir(game_dir: &Path, out_dir: &Path) -> Result<(), sdk::RpcError> {
    let normalize = |p: &Path| -> PathBuf {
        let p = abs_path(p);
        let mut out = PathBuf::new();
        for c in p.components() {
            match c {
                std::path::Component::ParentDir => { out.pop(); }
                std::path::Component::CurDir => {}
                other => out.push(other.as_os_str()),
            }
        }
        out
    };
    let g = normalize(game_dir);
    let o = normalize(out_dir);
    let inside = o.starts_with(&g)
        || match (game_dir.canonicalize(), out_dir.canonicalize()) {
            (Ok(gc), Ok(oc)) => oc.starts_with(&gc),
            _ => false,
        };
    if inside {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("outDir 不能位于游戏目录内: {}", o.display()),
        ));
    }
    Ok(())
}

/// 工程文件线索：SRPG Studio 项目文件扩展名（按公开资料，未真机核对大小写）。
fn project_files(dir: &Path) -> Vec<String> {
    let mut out = Vec::new();
    if let Ok(rd) = fs::read_dir(dir) {
        for item in rd.flatten() {
            let p = item.path();
            if !p.is_file() {
                continue;
            }
            let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            if matches!(ext.as_str(), "srpgproj" | "sproj" | "srpg" | "proj") {
                out.push(p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default());
            }
        }
    }
    out.sort();
    out
}

fn variant_label(game_dir: &Path, sources: &[data::Source]) -> String {
    let weak: Vec<&data::Source> = sources.iter().filter(|s| s.kind == data::DataKind::WeakBinary).collect();
    if weak.iter().any(|s| s.rel.to_lowercase().ends_with(".srpgdata")) {
        "srpgdata".to_string()
    } else if !weak.is_empty() {
        "db".to_string()
    } else if game_dir.join("srpg.ini").is_file() {
        "srpg-ini".to_string()
    } else if !project_files(game_dir).is_empty() {
        "project".to_string()
    } else if sources.iter().any(|s| s.kind != data::DataKind::WeakBinary) {
        "loose-text".to_string()
    } else {
        "unknown".to_string()
    }
}

// ── probe ──────────────────────────────────────────────────────────

fn cmd_probe(params: &Value) -> Result<Value, sdk::RpcError> {
    let dir = PathBuf::from(param_str(params, "gameDir")?);
    if !dir.is_dir() {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("gameDir 不是目录: {}", dir.display())));
    }

    let mut evidence: Vec<String> = Vec::new();
    let has_exe = dir.join("Game.exe").is_file() || dir.join("game.exe").is_file();
    if has_exe {
        evidence.push("Game.exe 存在".to_string());
    }
    // 其它引擎的强特征优先。原来「Game.exe + Data/ + 任意文本」会把 RGSS 散装、
    // MV/MZ 工程都认成 SRPG Studio —— Data/ 是公共目录名，不能单独当证据。
    let foreign = [
        dir.join("Game.rgss3a"), dir.join("Game.rgss2a"), dir.join("Game.rgssad"),
        dir.join("www").join("index.html"), dir.join("index.html"),
        dir.join("data.xp3"), dir.join("game"),
    ];
    let rgss_ini = dir.join("Game.ini").is_file()
        && fs::read_to_string(dir.join("Game.ini")).unwrap_or_default().contains("Scripts=");
    let has_wolf_data = dir.join("Data").is_dir()
        && std::fs::read_dir(dir.join("Data")).ok()
            .map(|rd| rd.filter_map(Result::ok).any(|e| {
                e.path().extension().and_then(|x| x.to_str())
                    .map(|x| x.eq_ignore_ascii_case("wolf")).unwrap_or(false)
            })).unwrap_or(false);
    if foreign.iter().any(|p| p.exists()) || rgss_ini || has_wolf_data {
        evidence.push("发现其它引擎的强特征（RGSS / MV / KiriKiri / Ren'Py），让位".to_string());
        let result = sdk::ProbeResult {
            matched: false,
            engine_id: ENGINE_ID.to_string(),
            display_name: DISPLAY_NAME.to_string(),
            confidence: 0.0,
            evidence,
            variant: None,
            reason: Some("当前目录更符合其它引擎特征".to_string()),
        };
        return Ok(serde_json::to_value(result).unwrap_or(serde_json::Value::Null));
    }

    let data_dir = dir.join("Data");
    let has_data = data_dir.is_dir();
    if has_data {
        evidence.push("Data/ 目录存在".to_string());
    }

    let mut failed = Vec::new();
    let sources = data::discover(&dir, &mut failed);
    let weak: Vec<&data::Source> = sources.iter().filter(|s| s.kind == data::DataKind::WeakBinary).collect();
    let texts: Vec<&data::Source> = sources.iter().filter(|s| s.kind != data::DataKind::WeakBinary).collect();
    if !weak.is_empty() {
        evidence.push(format!(
            "找到 {} 个 .db/.srpgdata 数据文件（如 {}）",
            weak.len(), weak[0].rel
        ));
    }
    if !texts.is_empty() {
        evidence.push(format!("找到 {} 个可识别文本（如 {}）", texts.len(), texts[0].rel));
    }
    let has_ini = dir.join("srpg.ini").is_file();
    if has_ini {
        evidence.push("存在 srpg.ini".to_string());
    }
    let projects = project_files(&dir);
    if !projects.is_empty() {
        evidence.push(format!("存在工程文件 {}", projects[0]));
    }

    let (matched, confidence, reason) = if has_exe && has_data && !weak.is_empty() {
        (
            true,
            0.95f32,
            Some("引擎识别成功；.db/.srpgdata 字节布局未知，只走文本/弱结构通道，不猜测字节偏移改写二进制".to_string()),
        )
    } else if has_ini || !projects.is_empty() {
        (true, 0.80f32, None)
    } else if has_exe && has_data && !texts.is_empty() {
        (true, 0.70f32, None)
    } else if has_exe && has_data {
        (
            true,
            0.55f32,
            Some("Game.exe + Data/ 命中，但未找到可识别的 .db/.srpgdata 或文本，能力受限".to_string()),
        )
    } else {
        (
            false,
            0.0f32,
            Some("缺少 Game.exe + Data/，且无 srpg.ini/工程文件".to_string()),
        )
    };

    let result = sdk::ProbeResult {
        matched,
        engine_id: ENGINE_ID.to_string(),
        display_name: DISPLAY_NAME.to_string(),
        confidence,
        evidence,
        variant: Some(variant_label(&dir, &sources)),
        reason,
    };
    serde_json::to_value(result).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化探测结果失败: {e}")))
}

// ── unpack ─────────────────────────────────────────────────────────

fn cmd_unpack<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    if !game_dir.is_dir() {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("gameDir 不是目录: {}", game_dir.display())));
    }
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let filter = params.get("filter").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
    }

    let mut failed = Vec::new();
    let sources = data::discover(&game_dir, &mut failed);
    if sources.is_empty() {
        failed.push("未找到可识别的数据文件或文本".to_string());
    }
    let variant = variant_label(&game_dir, &sources);
    let total = sources.len();
    let mut catalog: Vec<sdk::ArchiveEntry> = Vec::new();
    let mut written = 0usize;

    for (i, s) in sources.iter().enumerate() {
        if !filter.is_empty() && !s.rel.to_lowercase().contains(&filter.to_lowercase()) {
            continue;
        }
        if limit > 0 && written >= limit {
            break;
        }
        catalog.push(sdk::ArchiveEntry { path: s.rel.clone(), size: s.bytes.len() as u64, offset: 0 });

        if let Some(od) = &out_dir {
            let Some(dest) = data::safe_join(od, &s.rel) else {
                failed.push(format!("{}: 写出路径被拒绝", s.rel));
                continue;
            };
            if let Some(parent) = dest.parent() {
                if let Err(e) = fs::create_dir_all(parent) {
                    failed.push(format!("{}: 建目录失败 {e}", s.rel));
                    continue;
                }
            }
            match fs::write(&dest, &s.bytes) {
                Ok(_) => written += 1,
                Err(e) => failed.push(format!("{}: 写入失败 {e}", s.rel)),
            }
        }
        if i % 50 == 0 {
            notice(out, "progress", json!({ "stage": "unpack", "done": i + 1, "total": total }));
        }
    }

    let result = sdk::UnpackResult { variant, total, written, skipped: failed, entries: catalog };
    serde_json::to_value(result).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化解包结果失败: {e}")))
}

// ── collect ────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy)]
enum CollectPlan {
    Text,
    Json,
    Lp,
    All,
}

fn parse_mode(mode: &str) -> Result<CollectPlan, sdk::RpcError> {
    match mode {
        "all" | "" => Ok(CollectPlan::All),
        "text" | "scripts" => Ok(CollectPlan::Text),
        "json" => Ok(CollectPlan::Json),
        "lp" | "data" | "binary" => Ok(CollectPlan::Lp),
        other => Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("未知 mode: {other}（可选 all / text / json / lp）"),
        )),
    }
}

fn cmd_collect<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    if !game_dir.is_dir() {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("gameDir 不是目录: {}", game_dir.display())));
    }
    let mode = params.get("mode").and_then(|v| v.as_str()).unwrap_or("all").to_string();
    let plan = parse_mode(&mode)?;
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let include_texts = params.get("includeTexts").and_then(|v| v.as_bool()).unwrap_or(false);
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
        fs::create_dir_all(od).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;
    }

    let mut failed = Vec::new();
    let sources = data::discover(&game_dir, &mut failed);
    let targets: Vec<&data::Source> = sources
        .iter()
        .filter(|s| match (plan, s.kind) {
            (CollectPlan::All, _) => true,
            (CollectPlan::Text, data::DataKind::Text) => true,
            (CollectPlan::Text, data::DataKind::Json) => true,
            (CollectPlan::Json, data::DataKind::Json) => true,
            (CollectPlan::Lp, data::DataKind::WeakBinary) => true,
            _ => false,
        })
        .collect();
    let files_total = targets.len();

    let mut items: Vec<data::TextItem> = Vec::new();
    let mut by_file: Vec<Value> = Vec::new();
    let mut files_parsed = 0usize;

    for (i, s) in targets.iter().enumerate() {
        let before = items.len();
        match s.kind {
            data::DataKind::Text | data::DataKind::Json => {
                let Some(decoded) = data::decode_text(&s.bytes) else {
                    failed.push(format!("UNSUPPORTED_VARIANT: {} 无法解码为 UTF-8/UTF-16/Shift-JIS", s.rel));
                    continue;
                };
                if s.kind == data::DataKind::Json && serde_json::from_str::<Value>(&decoded.text).is_err() {
                    failed.push(format!("{}: .json 不是严格 JSON，已按字符串字面量保守取词", s.rel));
                }
                let mut got = data::extract_items(&decoded.text, &s.label, s.kind);
                items.append(&mut got);
                files_parsed += 1;
            }
            data::DataKind::WeakBinary => {
                let found = data::scan_lp_strings(&s.bytes);
                if found.is_empty() {
                    failed.push(format!("UNSUPPORTED_VARIANT: {} 未识别到连续长度前缀字符串段（不猜测字节偏移）", s.rel));
                } else {
                    for seg in found {
                        items.push(data::TextItem {
                            key: seg.text,
                            field: "lp-string".to_string(),
                            source: s.label.clone(),
                        });
                    }
                }
                files_parsed += 1;
            }
        }
        let got = items.len() - before;
        if got > 0 {
            by_file.push(json!({ "file": s.label, "count": got }));
        }
        if i % 25 == 0 {
            notice(out, "progress", json!({
                "stage": "collect", "done": i + 1, "total": files_total, "items": items.len()
            }));
        }
        if limit > 0 && items.len() >= limit {
            items.truncate(limit);
            break;
        }
    }

    let mut by_code: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_field: BTreeMap<String, usize> = BTreeMap::new();
    let mut unique: HashSet<&str> = HashSet::new();
    for it in &items {
        *by_code.entry("0".to_string()).or_insert(0) += 1;
        *by_field.entry(it.field.clone()).or_insert(0) += 1;
        unique.insert(it.key.as_str());
    }
    let texts: Vec<&str> = if include_texts {
        let mut seen: HashSet<&str> = HashSet::new();
        items.iter().map(|i| i.key.as_str()).filter(|t| seen.insert(t)).collect()
    } else {
        Vec::new()
    };

    let mut output: Option<String> = None;
    if let Some(od) = &out_dir {
        let p = od.join("collected.jsonl");
        let mut buf = String::new();
        for it in &items {
            if let Ok(line) = serde_json::to_string(&json!({
                "key": it.key, "code": 0, "field": it.field, "source": it.source
            })) {
                buf.push_str(&line);
                buf.push('\n');
            }
        }
        fs::write(&p, buf).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写结果失败: {e}")))?;
        output = Some(p.to_string_lossy().to_string());
    }

    let sample: Vec<Value> = items.iter().take(30).map(|it| {
        json!({ "code": 0, "field": it.field, "text": it.key, "source": it.source })
    }).collect();
    let mode_name = match plan {
        CollectPlan::All => "all",
        CollectPlan::Text => "text",
        CollectPlan::Json => "json",
        CollectPlan::Lp => "lp",
    };

    Ok(json!({
        "mode": mode_name,
        "files": files_parsed,
        "filesTotal": files_total,
        "total": items.len(),
        "unique": unique.len(),
        "byCode": by_code,
        "byField": by_field,
        "byFile": by_file,
        "output": output,
        "failed": failed,
        "sample": sample,
        "texts": texts,
    }))
}

// ── apply ──────────────────────────────────────────────────────────

fn encode_text(decoded: &data::DecodedText, text: &str) -> Vec<u8> {
    match decoded.encoding {
        "utf-8" => {
            let mut b = Vec::new();
            if decoded.had_bom {
                b.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            }
            b.extend_from_slice(text.as_bytes());
            b
        }
        "utf-16le" => {
            let mut b = vec![0xFF, 0xFE];
            for u in text.encode_utf16() {
                b.extend_from_slice(&u.to_le_bytes());
            }
            b
        }
        "utf-16be" => {
            let mut b = vec![0xFE, 0xFF];
            for u in text.encode_utf16() {
                b.extend_from_slice(&u.to_be_bytes());
            }
            b
        }
        "shift_jis" => {
            let (cow, _, unrepresentable) = encoding_rs::SHIFT_JIS.encode(text);
            if unrepresentable {
                // 译文含 Shift-JIS 表示不了的字符时改 UTF-8 BOM，而不是静默丢字
                let mut b = vec![0xEF, 0xBB, 0xBF];
                b.extend_from_slice(text.as_bytes());
                b
            } else {
                cow.into_owned()
            }
        }
        _ => text.as_bytes().to_vec(),
    }
}

fn read_table(params: &Value) -> Result<BTreeMap<String, String>, sdk::RpcError> {
    if let Some(p) = params.get("trsPath").and_then(|v| v.as_str()) {
        let raw = fs::read(p).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读翻译表失败 {p}: {e}")))?;
        let text = String::from_utf8_lossy(&raw);
        let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))
            .map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("翻译表不是合法 JSON: {e}")))?;
        trs::from_flat_json(&v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))
    } else if let Some(v) = params.get("entries") {
        trs::from_flat_json(v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))
    } else {
        Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, "缺少翻译表：给 trsPath（JSON 文件）或 entries（{\"原文\":\"译文\"}）"))
    }
}

/// 只产出补丁文件与通用 plan；**绝不写游戏目录**。
fn cmd_apply<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = PathBuf::from(param_str(params, "outDir")?);
    guard_out_dir(&game_dir, &out_dir)?;

    let table = read_table(params)?;
    let (kept, stats) = trs::filter(table);
    if kept.is_empty() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!(
                "过滤后翻译表为空（输入 {}，空值 {}，与原文相同 {}，乱码 {}，超长 {}）",
                stats.input, stats.empty_value, stats.identical, stats.garbled, stats.too_long
            ),
        ));
    }
    let overflow_ratio = params.get("overflowRatio").and_then(|v| v.as_f64()).unwrap_or(1.8) as f32;
    let overflow_min = params.get("overflowMinWidth").and_then(|v| v.as_u64()).unwrap_or(40) as usize;
    let (overflow_flagged, overflow_samples) = trs::long_translations(&kept, overflow_min, overflow_ratio, 10);

    let mut failed = Vec::new();
    let sources = data::discover(&game_dir, &mut failed);
    let mut unsupported: Vec<String> = Vec::new();
    fs::create_dir_all(&out_dir).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;

    let mut copies: Vec<Value> = Vec::new();
    let mut restore: Vec<String> = Vec::new();
    let mut touched: Vec<Value> = Vec::new();
    let mut total_replaced = 0usize;

    for s in &sources {
        if s.kind == data::DataKind::WeakBinary {
            unsupported.push(s.rel.clone());
            continue;
        }
        let Some(decoded) = data::decode_text(&s.bytes) else {
            failed.push(format!("UNSUPPORTED_VARIANT: {} 无法解码，未生成补丁", s.rel));
            continue;
        };
        let (new_text, n) = data::apply_to_text(&decoded.text, &kept, s.kind);
        if n == 0 {
            continue;
        }
        let bytes = encode_text(&decoded, &new_text);
        let Some(dest) = data::safe_join(&out_dir, &s.rel) else {
            failed.push(format!("{}: 写出路径被拒绝", s.rel));
            continue;
        };
        if let Some(parent) = dest.parent() {
            if let Err(e) = fs::create_dir_all(parent) {
                failed.push(format!("{}: 建目录失败 {e}", s.rel));
                continue;
            }
        }
        if let Err(e) = fs::write(&dest, &bytes) {
            failed.push(format!("{}: 写入失败 {e}", s.rel));
            continue;
        }
        let from = dest.canonicalize().unwrap_or_else(|_| abs_path(&dest));
        copies.push(json!({ "from": from.to_string_lossy(), "to": s.rel }));
        restore.push(format!("删除覆盖文件 {}", s.rel));
        touched.push(json!({ "file": s.rel, "replacements": n }));
        total_replaced += n;
    }

    if copies.is_empty() {
        if !unsupported.is_empty() {
            return Err(sdk::RpcError::with_detail(
                sdk::E_UNSUPPORTED_VARIANT,
                format!(
                    "只找到不认识/不可改写的二进制数据文件（{} 个），不猜测字节偏移；未生成补丁",
                    unsupported.len()
                ),
                json!({ "unsupported": unsupported, "failed": failed }),
            ));
        }
        return Err(sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("没有找到可改写的文本（可识别源 {} 个）。.txt/.json 需作为松散文件放在游戏目录内。", sources.len()),
        ));
    }

    let plan = json!({
        "copy": copies,
        "ini": null,
        "restore": restore,
        "assumption": ASSUMPTION,
        "pluginId": PLUGIN_ID,
    });

    notice(out, "progress", json!({ "stage": "apply", "entries": kept.len(), "replacements": total_replaced }));

    Ok(json!({
        "entries": kept.len(),
        "replacements": total_replaced,
        "files": touched.len(),
        "touched": touched,
        "failed": failed,
        "unsupported": unsupported,
        "font": "",
        "fontSuggestion": SUGGESTED_FONT,
        "filter": {
            "input": stats.input,
            "kept": stats.kept,
            "emptyValue": stats.empty_value,
            "identical": stats.identical,
            "garbled": stats.garbled,
            "tooLong": stats.too_long,
        },
        "overflow": {
            "flagged": overflow_flagged,
            "minWidth": overflow_min,
            "ratio": overflow_ratio,
            "samples": overflow_samples.iter().map(|h| json!({
                "key": h.key,
                "originalWidth": h.original_width,
                "translatedWidth": h.translated_width,
            })).collect::<Vec<_>>(),
        },
        "plan": plan,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("srpg-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn lp_bytes(strings: &[&str]) -> Vec<u8> {
        let mut b = Vec::new();
        for s in strings {
            let p = s.as_bytes();
            b.extend_from_slice(&(p.len() as u32).to_le_bytes());
            b.extend_from_slice(p);
        }
        b
    }

    #[test]
    fn hello_reports_identity_and_capabilities() {
        let req = sdk::RpcRequest { id: 1, method: "hello".into(), params: json!({}) };
        let mut sink = Vec::new();
        let resp = dispatch(req, &mut sink);
        let v = resp.result.unwrap();
        assert_eq!(v["pluginId"], "srpg");
        assert_eq!(v["engineId"], "srpg-studio");
        assert_eq!(v["apiVersion"], sdk::API_VERSION);
        assert_eq!(v["capabilities"].as_array().unwrap().len(), 4);
    }

    #[test]
    fn probe_matches_game_exe_plus_db_in_data() {
        let g = tmp("probe-db");
        fs::write(g.join("Game.exe"), [0u8; 4]).unwrap();
        fs::create_dir_all(g.join("Data")).unwrap();
        fs::write(g.join("Data/game.db"), [0u8; 8]).unwrap();
        let v = cmd_probe(&json!({ "gameDir": g.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["engineId"], "srpg-studio");
        assert_eq!(v["displayName"], "SRPG Studio");
        assert_eq!(v["variant"], "db");
        assert!(v["confidence"].as_f64().unwrap() >= 0.9);
        assert!(v["evidence"].as_array().unwrap().iter().any(|e| e.as_str().unwrap().contains("Game.exe")));
        assert!(v["reason"].as_str().unwrap().contains("不猜测字节偏移"));
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn probe_matches_ini_without_game_exe() {
        let g = tmp("probe-ini");
        fs::write(g.join("srpg.ini"), "[Game]\nTitle=Demo\n").unwrap();
        let v = cmd_probe(&json!({ "gameDir": g.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["variant"], "srpg-ini");
        assert!((v["confidence"].as_f64().unwrap() - 0.8).abs() < 1e-6);
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn probe_rejects_empty_dir() {
        let g = tmp("probe-empty");
        let v = cmd_probe(&json!({ "gameDir": g.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], false);
        assert_eq!(v["variant"], "unknown");
        assert!(v["reason"].is_string());
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn unpack_lists_and_optionally_copies_sources() {
        let g = tmp("unpack-game");
        let o = tmp("unpack-out");
        fs::create_dir_all(g.join("Data")).unwrap();
        fs::write(g.join("Data/a.db"), [0u8; 4]).unwrap();
        fs::write(g.join("Data/b.txt"), "こんにちは").unwrap();
        let mut sink = Vec::new();
        let v = cmd_unpack(&json!({
            "gameDir": g.to_string_lossy(), "outDir": o.to_string_lossy()
        }), &mut sink).unwrap();
        assert_eq!(v["total"], 2);
        assert_eq!(v["written"], 2);
        assert_eq!(v["variant"], "db");
        let paths: Vec<&str> = v["entries"].as_array().unwrap().iter().map(|e| e["path"].as_str().unwrap()).collect();
        assert_eq!(paths, ["Data/a.db", "Data/b.txt"]);
        assert!(o.join("Data/a.db").is_file());
        assert!(o.join("Data/b.txt").is_file());
        let _ = fs::remove_dir_all(&g);
        let _ = fs::remove_dir_all(&o);
    }

    #[test]
    fn unpack_rejects_out_dir_inside_game_dir() {
        let g = tmp("unpack-guard");
        let mut sink = Vec::new();
        let err = cmd_unpack(&json!({
            "gameDir": g.to_string_lossy(), "outDir": g.join("out").to_string_lossy()
        }), &mut sink).unwrap_err();
        assert_eq!(err.code, sdk::E_BAD_PARAMS);
        assert!(!g.join("out").exists(), "护栏必须在建目录之前生效");
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn collect_extracts_text_json_and_length_prefixed_segments() {
        let g = tmp("collect-game");
        fs::create_dir_all(g.join("Data")).unwrap();
        fs::write(g.join("Data/a.txt"), "  こんにちは  \n&f.text\n").unwrap();
        fs::write(g.join("Data/b.json"), r#"{"name":"挨拶","msg":"さようなら"}"#).unwrap();
        fs::write(g.join("Data/c.db"), lp_bytes(&["第一句话", "第二句话", "第三句话"])).unwrap();
        let mut sink = Vec::new();
        let v = cmd_collect(&json!({
            "gameDir": g.to_string_lossy(), "includeTexts": true
        }), &mut sink).unwrap();
        assert_eq!(v["mode"], "all");
        assert_eq!(v["files"], 3);
        assert_eq!(v["filesTotal"], 3);
        assert_eq!(v["total"], 6);
        assert_eq!(v["byField"]["text"], 1);
        assert_eq!(v["byField"]["json"], 2);
        assert_eq!(v["byField"]["lp-string"], 3);
        assert_eq!(v["unique"], 6);
        let texts: Vec<&str> = v["texts"].as_array().unwrap().iter().map(|t| t.as_str().unwrap()).collect();
        assert_eq!(texts, ["こんにちは", "挨拶", "さようなら", "第一句话", "第二句话", "第三句话"]);
        assert_eq!(v["sample"].as_array().unwrap()[0]["code"].as_u64().unwrap(), 0);
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn collect_writes_jsonl_and_respects_limit() {
        let g = tmp("collect-limit-game");
        let o = tmp("collect-limit-out");
        fs::create_dir_all(g.join("Data")).unwrap();
        fs::write(g.join("Data/a.txt"), "一条\n二条\n三条\n").unwrap();
        let mut sink = Vec::new();
        let v = cmd_collect(&json!({
            "gameDir": g.to_string_lossy(), "outDir": o.to_string_lossy(),
            "limit": 2, "includeTexts": true
        }), &mut sink).unwrap();
        assert_eq!(v["total"], 2);
        assert_eq!(v["texts"].as_array().unwrap().len(), 2);
        let p = PathBuf::from(v["output"].as_str().unwrap());
        assert!(p.is_file());
        assert_eq!(fs::read_to_string(&p).unwrap().lines().count(), 2);
        let _ = fs::remove_dir_all(&g);
        let _ = fs::remove_dir_all(&o);
    }

    #[test]
    fn apply_produces_generic_plan_and_patched_file() {
        let g = tmp("apply-game");
        let o = tmp("apply-out");
        fs::create_dir_all(g.join("Data")).unwrap();
        fs::write(g.join("Data/a.txt"), "  こんにちは  \n").unwrap();
        let mut sink = Vec::new();
        let v = cmd_apply(&json!({
            "gameDir": g.to_string_lossy(), "outDir": o.to_string_lossy(),
            "entries": { "こんにちは": "你好" }
        }), &mut sink).unwrap();

        let plan = &v["plan"];
        assert_eq!(plan["pluginId"], "srpg");
        assert!(plan["ini"].is_null());
        assert_eq!(plan["copy"].as_array().unwrap().len(), 1);
        assert_eq!(plan["copy"][0]["to"], "Data/a.txt");
        assert_eq!(plan["restore"].as_array().unwrap().len(), 1);
        let from = PathBuf::from(plan["copy"][0]["from"].as_str().unwrap());
        assert!(from.is_absolute());
        assert!(from.starts_with(o.canonicalize().unwrap()));
        assert!(from.is_file());
        assert!(plan["assumption"].as_str().unwrap().contains("未真机验证"));
        assert_eq!(v["entries"], 1);
        assert_eq!(v["replacements"], 1);
        assert_eq!(v["filter"]["kept"], 1);
        assert_eq!(v["overflow"]["flagged"], 0);
        assert!(fs::read_to_string(&from).unwrap().contains("你好"));
        assert!(g.join("Data/a.txt").is_file());
        let _ = fs::remove_dir_all(&g);
        let _ = fs::remove_dir_all(&o);
    }

    #[test]
    fn apply_refuses_to_guess_binary_offsets() {
        let g = tmp("apply-binary-game");
        let o = tmp("apply-binary-out");
        fs::create_dir_all(g.join("Data")).unwrap();
        fs::write(g.join("Data/a.db"), lp_bytes(&["第一句话", "第二句话", "第三句话"])).unwrap();
        let mut sink = Vec::new();
        let err = cmd_apply(&json!({
            "gameDir": g.to_string_lossy(), "outDir": o.to_string_lossy(),
            "entries": { "第一句话": "第一句译" }
        }), &mut sink).unwrap_err();
        assert_eq!(err.code, sdk::E_UNSUPPORTED_VARIANT);
        assert_eq!(err.detail.unwrap()["unsupported"].as_array().unwrap()[0].as_str().unwrap(), "Data/a.db");
        let _ = fs::remove_dir_all(&g);
        let _ = fs::remove_dir_all(&o);
    }

    #[test]
    fn apply_rejects_empty_translation_table() {
        let g = tmp("apply-empty-game");
        let o = tmp("apply-empty-out");
        let mut sink = Vec::new();
        let err = cmd_apply(&json!({
            "gameDir": g.to_string_lossy(), "outDir": o.to_string_lossy(),
            "entries": { "a": "a", "b": "" }
        }), &mut sink).unwrap_err();
        assert_eq!(err.code, sdk::E_BAD_PARAMS);
        let _ = fs::remove_dir_all(&g);
        let _ = fs::remove_dir_all(&o);
    }

    #[test]
    fn dispatch_unknown_method_uses_sdk_code() {
        let req = sdk::RpcRequest { id: 7, method: "nope".into(), params: json!({}) };
        let mut sink = Vec::new();
        let resp = dispatch(req, &mut sink);
        assert_eq!(resp.error.unwrap().code, sdk::E_UNKNOWN_METHOD);
    }
}

//! YouGuan 引擎插件：Ren'Py
//!
//! 本机无真实样本，按公开格式规范实现，未真机验证。
//!
//! 能力：
//! - `probe`   识别 `game/` + `*.rpy` / `*.rpyc` / `*.rpa` 与 `lib` / `renpy` 目录
//! - `unpack`  列出松散 `.rpy` / `.rpyc` / `.rpa`；解析简单的 RPA-3.0 索引并列出条目，
//!             解析不了的明确记入 `skipped`（不猜字节）。可选复制到 outDir
//! - `collect` 从 `game/*.rpy` 与可解析 RPA 内的 `.rpy` 提取对话字符串，只读取词
//! - `apply`   替换松散 `.rpy` 的对话字符串，输出到 outDir，**只产出补丁字节**
//!
//! `apply` 返回通用 plan（`copy` / `ini:null` / `restore` / `assumption` / `pluginId`），
//! 落盘、备份、还原全部由宿主负责。`.rpyc` 是编译后的字节码，本插件明确不支持回写。

mod rpa;
mod rpy;
mod trs;

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use youguan_plugin_sdk as sdk;

const PLUGIN_ID: &str = "renpy";
const ENGINE_ID: &str = "renpy";
const VERSION: &str = env!("CARGO_PKG_VERSION");
const CAPABILITIES: [&str; 4] = ["probe", "unpack", "collect", "apply"];
const SUGGESTED_FONT: &str = "Microsoft YaHei|SimHei|MS Gothic";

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
/// 先做词典规范化（处理 `.` / `..`），再用 canonicalize 补符号链接 / 8.3 短名。
/// 必须在 create_dir_all **之前**调用。
fn guard_out_dir(game_dir: &Path, out_dir: &Path) -> Result<(), sdk::RpcError> {
    let normalize = |p: &Path| -> PathBuf {
        let mut out = PathBuf::new();
        for c in abs_path(p).components() {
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

/// 递归列出 `game/` 下指定扩展名的文件。跳过缓存 / 存档 / 引擎运行库目录。
fn walk_files(dir: &Path, exts: &[&str], out: &mut Vec<PathBuf>) {
    let rd = match fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return,
    };
    for item in rd.flatten() {
        let p = item.path();
        if p.is_dir() {
            let name = p.file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
            if matches!(name.as_str(), "cache" | "savedata" | "lib" | "renpy" | "tmp") {
                continue;
            }
            walk_files(&p, exts, out);
        } else if p.is_file() {
            let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            if exts.iter().any(|e| ext == *e) {
                out.push(p);
            }
        }
    }
}

fn game_scripts(game_dir: &Path, exts: &[&str]) -> Vec<PathBuf> {
    let mut out = Vec::new();
    walk_files(&game_dir.join("game"), exts, &mut out);
    out.sort();
    out
}

fn rel_string(game_dir: &Path, p: &Path) -> String {
    p.strip_prefix(game_dir).unwrap_or(p).to_string_lossy().replace('\\', "/")
}

fn human_size(n: u64) -> String {
    let k = 1024f64;
    let n = n as f64;
    if n >= k * k * k { format!("{:.1} GB", n / (k * k * k)) }
    else if n >= k * k { format!("{:.1} MB", n / (k * k)) }
    else if n >= k { format!("{:.1} KB", n / k) }
    else { format!("{n} B") }
}

// ── probe ──────────────────────────────────────────────────────────

fn cmd_probe(params: &Value) -> Result<Value, sdk::RpcError> {
    let dir = PathBuf::from(param_str(params, "gameDir")?);
    if !dir.is_dir() {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("gameDir 不是目录: {}", dir.display())));
    }
    let has_game = dir.join("game").is_dir();
    let has_lib = dir.join("lib").is_dir();
    let has_renpy = dir.join("renpy").is_dir();
    let rpy = game_scripts(&dir, &["rpy"]);
    let rpyc = game_scripts(&dir, &["rpyc"]);
    let rpa = game_scripts(&dir, &["rpa"]);

    let mut evidence: Vec<String> = Vec::new();
    if has_game { evidence.push("存在 game/ 目录（Ren'Py 脚本与资源目录）".to_string()); }
    if has_lib { evidence.push("存在 lib/ 目录（Ren'Py 运行时库）".to_string()); }
    if has_renpy { evidence.push("存在 renpy/ 目录（Ren'Py 标准库）".to_string()); }
    if !rpy.is_empty() {
        evidence.push(format!("找到 {} 个 .rpy 源码（如 {}）", rpy.len(), rel_string(&dir, &rpy[0])));
    }
    if !rpyc.is_empty() {
        evidence.push(format!("找到 {} 个 .rpyc 编译脚本（如 {}）", rpyc.len(), rel_string(&dir, &rpyc[0])));
    }
    if !rpa.is_empty() {
        let size = fs::metadata(&rpa[0]).map(|m| m.len()).unwrap_or(0);
        evidence.push(format!("找到 {} 个 .rpa 归档（如 {}，{}）", rpa.len(),
            rel_string(&dir, &rpa[0]), human_size(size)));
    }

    let (matched, variant, confidence, reason) = if has_game && (!rpy.is_empty() || !rpyc.is_empty() || !rpa.is_empty()) {
        let v = if !rpy.is_empty() && (!rpyc.is_empty() || !rpa.is_empty()) {
            "mixed"
        } else if !rpy.is_empty() {
            "source"
        } else {
            "compiled"
        };
        // 有源码就能走文件通道；只有编译产物则只 probe/unpack，不承诺回写
        let c = if !rpy.is_empty() { 0.92 } else { 0.85 };
        (true, v, c, None)
    } else if has_game && (has_lib || has_renpy) {
        (true, "unknown", 0.60, Some("识别到 game/ 与运行库目录，但未找到 .rpy/.rpyc/.rpa".to_string()))
    } else {
        (false, "unknown", 0.0, Some("需要 game/ 目录且含 .rpy/.rpyc/.rpa 或 Ren'Py 运行库目录".to_string()))
    };

    let result = sdk::ProbeResult {
        matched,
        engine_id: ENGINE_ID.to_string(),
        display_name: "Ren'Py".to_string(),
        confidence,
        evidence,
        variant: Some(variant.to_string()),
        reason: reason.map(|s| s.to_string()),
    };
    serde_json::to_value(result).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化探测结果失败: {e}")))
}

// ── unpack ─────────────────────────────────────────────────────────

fn copy_to_out(src: &Path, out_dir: &Path, rel: &str) -> Result<PathBuf, String> {
    let safe = rpa::sanitize(rel).ok_or_else(|| format!("{rel}: 写出路径被拒绝"))?;
    let dest = out_dir.join(safe);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("{rel}: 建目录失败 {e}"))?;
    }
    fs::copy(src, &dest).map_err(|e| format!("{rel}: 复制失败 {e}"))?;
    Ok(dest)
}

fn write_to_out(bytes: &[u8], out_dir: &Path, rel: &str) -> Result<PathBuf, String> {
    let safe = rpa::sanitize(rel).ok_or_else(|| format!("{rel}: 写出路径被拒绝"))?;
    let dest = out_dir.join(safe);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("{rel}: 建目录失败 {e}"))?;
    }
    fs::write(&dest, bytes).map_err(|e| format!("{rel}: 写入失败 {e}"))?;
    Ok(dest)
}

fn cmd_unpack<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let filter = params.get("filter").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
    }

    let loose = game_scripts(&game_dir, &["rpy", "rpyc", "rpa"]);
    let mut catalog: Vec<sdk::ArchiveEntry> = Vec::new();
    let mut skipped: Vec<String> = Vec::new();
    let mut written = 0usize;
    let mut parsed_rpa = 0usize;

    'outer: for p in &loose {
        let rel = rel_string(&game_dir, p);
        if !filter.is_empty() && !rel.to_lowercase().contains(&filter) {
            continue;
        }
        if limit > 0 && catalog.len() >= limit {
            break;
        }
        let size = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        let is_rpa = ext == "rpa";

        if is_rpa {
            let raw = fs::read(p).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读取 {rel} 失败: {e}")))?;
            match rpa::parse(&raw) {
                Ok(ar) => {
                    parsed_rpa += 1;
                    skipped.extend(ar.skipped.iter().map(|s| format!("{rel}: {s}")));
                    for e in &ar.entries {
                        if limit > 0 && catalog.len() >= limit {
                            break;
                        }
                        let inner = match rpa::sanitize(&e.name) {
                            Some(s) => s,
                            None => {
                                skipped.push(format!("{rel}!{}: 条目路径被拒绝", e.name));
                                continue;
                            }
                        };
                        catalog.push(sdk::ArchiveEntry {
                            path: format!("{}!{}", rel.replace('\\', "/"), inner),
                            size: e.len,
                            offset: e.offset,
                        });
                    }
                }
                Err(e) => {
                    // 归档不认识不阻断其余松散脚本的列出，但要明确告知用户
                    skipped.push(format!("{rel}: RPA 解析失败（{e}）"));
                }
            }
        }
        if limit > 0 && catalog.len() >= limit {
            break 'outer;
        }
        catalog.push(sdk::ArchiveEntry { path: rel.clone(), size, offset: 0 });
        if catalog.len() % 100 == 0 {
            notice(out, "progress", json!({ "stage": "unpack", "done": catalog.len() }));
        }

        if let Some(od) = &out_dir {
            match copy_to_out(p, od, &rel) {
                Ok(_) => written += 1,
                Err(e) => skipped.push(e),
            }
            // 可解析的 RPA：把其中的 .rpy 解到独立子目录，便于后续 collect/apply 读源码
            if is_rpa {
                if let Ok(raw) = fs::read(p) {
                    if let Ok(ar) = rpa::parse(&raw) {
                        let stem = p.file_name().unwrap_or_default().to_string_lossy().to_string();
                        for e in &ar.entries {
                            if !e.name.to_lowercase().ends_with(".rpy") { continue; }
                            let inner = match rpa::sanitize(&e.name) {
                                Some(s) => s,
                                None => continue,
                            };
                            let dest_rel = format!("game/{}/{}", stem, inner);
                            match write_to_out(&rpa::extract(&raw, e), od, &dest_rel) {
                                Ok(_) => written += 1,
                                Err(err) => skipped.push(err),
                            }
                        }
                    }
                }
            }
        }
    }

    let total = catalog.len();
    let result = sdk::UnpackResult {
        variant: if parsed_rpa > 0 { "rpa-3.0+loose" } else { "loose" }.to_string(),
        total,
        written,
        skipped,
        entries: catalog,
    };
    serde_json::to_value(result).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化解包结果失败: {e}")))
}

// ── collect ────────────────────────────────────────────────────────

struct Source {
    label: String,
    rel: String,
    bytes: Vec<u8>,
}

fn collect_sources(game_dir: &Path, want_rpa: bool, failed: &mut Vec<String>) -> Vec<Source> {
    let mut out = Vec::new();
    for p in game_scripts(game_dir, &["rpy"]) {
        let rel = rel_string(game_dir, &p);
        match fs::read(&p) {
            Ok(bytes) => out.push(Source { label: rel.clone(), rel, bytes }),
            Err(e) => failed.push(format!("{rel}: 读取失败 {e}")),
        }
    }
    if want_rpa {
        for p in game_scripts(game_dir, &["rpa"]) {
            let rel = rel_string(game_dir, &p);
            let raw = match fs::read(&p) {
                Ok(b) => b,
                Err(e) => {
                    failed.push(format!("{rel}: 读取失败 {e}"));
                    continue;
                }
            };
            let ar = match rpa::parse(&raw) {
                Ok(a) => a,
                Err(e) => {
                    // 已知能力边界：不阻断松散源码取词
                    failed.push(format!("{rel}: RPA 解析失败（{e}）"));
                    continue;
                }
            };
            for e in ar.entries {
                if !e.name.to_lowercase().ends_with(".rpy") { continue; }
                let inner = match rpa::sanitize(&e.name) {
                    Some(s) => s,
                    None => {
                        failed.push(format!("{rel}!{}: 条目路径被拒绝", e.name));
                        continue;
                    }
                };
                let name = p.file_name().unwrap_or_default().to_string_lossy();
                out.push(Source {
                    label: format!("{name}!{inner}"),
                    rel: format!("game/{name}/{inner}"),
                    bytes: rpa::extract(&raw, &e),
                });
            }
        }
    }
    out
}

fn cmd_collect<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let mode = params.get("mode").and_then(|v| v.as_str()).unwrap_or("all").to_string();
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let include_texts = params.get("includeTexts").and_then(|v| v.as_bool()).unwrap_or(false);

    let want_rpa = match mode.as_str() {
        "all" => true,
        "rpy" | "scripts" => false,
        "rpa" => true,
        other => {
            return Err(sdk::RpcError::new(
                sdk::E_BAD_PARAMS,
                format!("未知 mode: {other}（可选 all / rpy / rpa）"),
            ))
        }
    };
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
    }

    let mut failed: Vec<String> = Vec::new();
    let sources = collect_sources(&game_dir, want_rpa, &mut failed);
    let files_total = sources.len();

    let mut items: Vec<rpy::TextItem> = Vec::new();
    let mut by_file: Vec<Value> = Vec::new();
    let mut files_parsed = 0usize;
    for (i, s) in sources.iter().enumerate() {
        let before = items.len();
        let decoded = rpy::decode_source(&s.bytes);
        items.extend(rpy::extract_items(&decoded.text, &s.label));
        files_parsed += 1;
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
        *by_code.entry(it.field.clone()).or_insert(0) += 1;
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
        fs::create_dir_all(od).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;
        let p = od.join("collected.jsonl");
        let mut buf = String::new();
        for it in &items {
            if let Ok(line) = serde_json::to_string(&json!({
                "key": it.key, "field": it.field, "source": it.source,
            })) {
                buf.push_str(&line);
                buf.push('\n');
            }
        }
        fs::write(&p, buf).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写结果失败: {e}")))?;
        output = Some(p.to_string_lossy().to_string());
    }

    let sample: Vec<Value> = items.iter().take(30).map(|it| {
        json!({ "field": it.field, "text": it.key, "source": it.source })
    }).collect();
    let mode_name = match mode.as_str() {
        "rpy" | "scripts" => "rpy",
        "rpa" => "rpa",
        _ => "all",
    };
    let mut result = json!({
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
    });
    if include_texts {
        result["texts"] = json!(texts);
    }
    Ok(result)
}

// ── apply ──────────────────────────────────────────────────────────

fn cmd_apply<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = PathBuf::from(param_str(params, "outDir")?);
    guard_out_dir(&game_dir, &out_dir)?;

    let font = match params.get("fontName") {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(a)) => a.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join("|"),
        _ => String::new(),
    };

    let table: BTreeMap<String, String> = if let Some(p) =
        params.get("trsPath").and_then(|v| v.as_str())
    {
        let raw = fs::read(p).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读翻译表失败 {p}: {e}")))?;
        let text = String::from_utf8_lossy(&raw);
        let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))
            .map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("翻译表不是合法 JSON: {e}")))?;
        trs::from_flat_json(&v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))?
    } else if let Some(v) = params.get("entries") {
        trs::from_flat_json(v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))?
    } else {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            "缺少翻译表：给 trsPath（JSON 文件）或 entries（{\"原文\":\"译文\"}）",
        ));
    };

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
    let (overflow_flagged, overflow_samples) =
        trs::long_translations(&kept, overflow_min, overflow_ratio, 10);

    let mut failed: Vec<String> = Vec::new();
    // 只改松散 .rpy：.rpyc 是字节码、.rpa 内条目需先解包，两者都明确列为未处理。
    let sources = collect_sources(&game_dir, false, &mut failed);
    for p in game_scripts(&game_dir, &["rpa", "rpyc"]) {
        failed.push(format!(
            "{}: {}，本次未改写（请用 unpack 解出 .rpy 后作为松散源码放置）",
            rel_string(&game_dir, &p),
            if p.to_string_lossy().to_lowercase().ends_with("rpyc") {
                "编译后的 .rpyc 字节码不受支持"
            } else {
                "归档内脚本需先解包"
            }
        ));
    }
    fs::create_dir_all(&out_dir)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;

    let mut copies: Vec<Value> = Vec::new();
    let mut restore: Vec<String> = Vec::new();
    let mut total_replaced = 0usize;
    let mut touched: Vec<Value> = Vec::new();

    for s in &sources {
        let decoded = rpy::decode_source(&s.bytes);
        let (new_text, n) = rpy::apply_to_script(&decoded.text, &kept);
        if n == 0 {
            continue;
        }
        let bytes = rpy::encode_source(&new_text, decoded.bom);
        let dest = match write_to_out(&bytes, &out_dir, &s.rel) {
            Ok(d) => d,
            Err(e) => {
                failed.push(format!("{}: {e}", s.rel));
                continue;
            }
        };
        let from = dest.canonicalize().unwrap_or_else(|_| abs_path(&dest));
        copies.push(json!({ "from": from.to_string_lossy(), "to": s.rel }));
        restore.push(format!("删除覆盖脚本 {}", s.rel));
        total_replaced += n;
        touched.push(json!({ "file": s.rel, "replacements": n }));
    }

    if copies.is_empty() {
        return Err(sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!(
                "没有找到可改写的 .rpy 对话（源码 {} 个，译文命中 0）。\
                 .rpyc 与 .rpa 内的脚本需先用 unpack 解出松散 .rpy，或检查取词与译文的 key 是否一致。",
                sources.len()
            ),
        ));
    }

    let plan = json!({
        "copy": copies,
        "ini": null,
        "restore": restore,
        "assumption": "Ren'Py 以 game/ 下的源码/编译脚本为脚本入口；本补丁把译文写进 game/ 同相对路径的 .rpy，期望它覆盖原文件。发布版常以同名 .rpyc 或 archive.rpa 为准，松散 .rpy 是否真能被加载未在本机运行时验证；首次使用建议在游戏副本上试一次。插件不写游戏目录，落盘与还原由宿主执行。",
        "pluginId": PLUGIN_ID,
    });

    notice(out, "progress", json!({
        "stage": "apply", "entries": kept.len(), "replacements": total_replaced
    }));

    Ok(json!({
        "entries": kept.len(),
        "replacements": total_replaced,
        "files": touched.len(),
        "touched": touched,
        "failed": failed,
        "font": font,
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
        let p = std::env::temp_dir().join(format!("renpy-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn probe_matches_source_fixture() {
        let g = tmp("probe-source");
        fs::create_dir_all(g.join("game")).unwrap();
        fs::create_dir_all(g.join("lib")).unwrap();
        fs::write(g.join("game").join("script.rpy"), "label start:\n    e \"hi\"\n").unwrap();
        let v = cmd_probe(&json!({ "gameDir": g.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["engineId"], "renpy");
        assert_eq!(v["displayName"], "Ren'Py");
        assert_eq!(v["variant"], "source");
        assert!(v["evidence"].as_array().unwrap().len() >= 3);
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn probe_rejects_unrelated_dir() {
        let g = tmp("probe-empty");
        let v = cmd_probe(&json!({ "gameDir": g.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], false);
        assert_eq!(v["variant"], "unknown");
        assert!(v["reason"].is_string());
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn guard_out_dir_rejects_inside_game_dir() {
        let g = tmp("guard");
        assert!(guard_out_dir(&g, &g.join("out")).is_err());
        // 兄弟目录放行
        let sibling = g.parent().unwrap().join(format!("{}-out", g.file_name().unwrap().to_string_lossy()));
        let _ = fs::remove_dir_all(&sibling);
        assert!(guard_out_dir(&g, &sibling).is_ok());
        let _ = fs::remove_dir_all(&g);
        let _ = fs::remove_dir_all(&sibling);
    }

    #[test]
    fn collect_returns_vxace_style_stats() {
        let g = tmp("collect");
        fs::create_dir_all(g.join("game")).unwrap();
        fs::write(g.join("game").join("a.rpy"), "e \"Hello\"\n\"Hello\"\n\"Bye\"\n").unwrap();
        let mut sink = Vec::new();
        let v = cmd_collect(
            &json!({ "gameDir": g.to_string_lossy(), "includeTexts": true }),
            &mut sink,
        ).unwrap();
        assert_eq!(v["total"], 3);
        assert_eq!(v["unique"], 2);
        assert_eq!(v["files"], 1);
        assert_eq!(v["byField"]["dialogue"], 3);
        assert_eq!(v["texts"].as_array().unwrap().len(), 2);
        assert_eq!(v["sample"].as_array().unwrap().len(), 3);
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn collect_limit_truncates_before_stats() {
        let g = tmp("collect-limit");
        fs::create_dir_all(g.join("game")).unwrap();
        fs::write(g.join("game").join("a.rpy"), "e \"A\"\ne \"B\"\ne \"C\"\n").unwrap();
        let mut sink = Vec::new();
        let v = cmd_collect(
            &json!({ "gameDir": g.to_string_lossy(), "limit": 2, "includeTexts": true }),
            &mut sink,
        ).unwrap();
        assert_eq!(v["total"], 2);
        assert_eq!(v["texts"].as_array().unwrap().len(), 2);
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn unpack_lists_loose_scripts_and_bad_rpa() {
        let g = tmp("unpack");
        fs::create_dir_all(g.join("game")).unwrap();
        fs::write(g.join("game").join("a.rpy"), "e \"hi\"").unwrap();
        fs::write(g.join("game").join("broken.rpa"), b"not an rpa").unwrap();
        let mut sink = Vec::new();
        let v = cmd_unpack(&json!({ "gameDir": g.to_string_lossy() }), &mut sink).unwrap();
        assert_eq!(v["total"], 2);
        assert!(v["skipped"].as_array().unwrap().iter().any(|s| s.as_str().unwrap().contains("RPA 解析失败")));
        let _ = fs::remove_dir_all(&g);
    }

    #[test]
    fn apply_plan_structure_is_host_consumable() {
        let g = tmp("apply-game");
        let o = tmp("apply-out");
        fs::create_dir_all(g.join("game")).unwrap();
        fs::write(g.join("game").join("script.rpy"), "label start:\n    e \"Hello\" # keep\n").unwrap();
        let mut sink = Vec::new();
        let v = cmd_apply(
            &json!({
                "gameDir": g.to_string_lossy(),
                "outDir": o.to_string_lossy(),
                "entries": { "Hello": "你好" },
            }),
            &mut sink,
        ).unwrap();
        let plan = &v["plan"];
        assert_eq!(plan["pluginId"], "renpy");
        assert_eq!(plan["copy"].as_array().unwrap().len(), 1);
        assert_eq!(plan["copy"][0]["to"], "game/script.rpy");
        assert!(plan["ini"].is_null());
        assert_eq!(plan["restore"].as_array().unwrap().len(), 1);
        assert!(plan["assumption"].as_str().unwrap().contains("未在本机运行时验证"));
        let from = PathBuf::from(plan["copy"][0]["from"].as_str().unwrap());
        assert!(from.is_absolute());
        assert!(from.starts_with(o.canonicalize().unwrap()));
        assert!(from.is_file());
        assert!(String::from_utf8_lossy(&fs::read(&from).unwrap()).contains("你好"));
        // 游戏目录未被写入
        assert!(!g.join("game").join("script.rpy.youguan.bak").exists());
        let _ = fs::remove_dir_all(&g);
        let _ = fs::remove_dir_all(&o);
    }

    #[test]
    fn apply_rejects_empty_table_and_unknown_method() {
        let g = tmp("apply-empty");
        let o = tmp("apply-empty-out");
        let mut sink = Vec::new();
        let err = cmd_apply(&json!({
            "gameDir": g.to_string_lossy(),
            "outDir": o.to_string_lossy(),
            "entries": { "a": "a" },
        }), &mut sink).unwrap_err();
        assert_eq!(err.code, sdk::E_BAD_PARAMS);
        let req = sdk::RpcRequest { id: 3, method: "nope".into(), params: json!({}) };
        let resp = dispatch(req, &mut sink);
        assert_eq!(resp.error.unwrap().code, sdk::E_UNKNOWN_METHOD);
        let _ = fs::remove_dir_all(&g);
        let _ = fs::remove_dir_all(&o);
    }
}

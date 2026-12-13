//! YouGuan 引擎插件：RPG Developer Bakin（Agtk）—— 文件通道。
//!
//! 无真实样本，按公开结构规范实现，未真机验证。
//!
//! 能力：
//! - `probe`   识别 Agtk*.dll / mozjs*.dll / *.agtb / *.agsproj / Data/ 工程结构
//! - `unpack`  列出可识别的文本/JSON 资源，可选按原相对路径复制到 outDir
//! - `collect` 从文本/JSON 资源取玩家可见字符串，返回 vxace 同款统计
//! - `apply`   生成替换后的资源到 outDir，并返回宿主可消费的通用 plan
//!
//! 边界（来自 MTool 逆向结论）：
//! - Bakin 用 `AgtkHook.dll` 依赖 `mozjs-33.dll`（进程内 SpiderMonkey），MTool 用
//!   `<MToolEval>` 标记 + doEvals 队列在运行时 patch。本插件**不做进程注入**。
//! - 核心 `*.agtb` 是二进制工程，一律 `UNSUPPORTED_VARIANT`，不猜字节、不改写。
//! - 插件只写宿主给的 outDir，绝不写 gameDir；落盘/备份/还原是宿主的事。

mod json_text;
mod resource;
mod trs;

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use youguan_plugin_sdk as sdk;

const PLUGIN_ID: &str = "bakin";
const ENGINE_ID: &str = "bakin";
const VERSION: &str = env!("CARGO_PKG_VERSION");
const CAPABILITIES: [&str; 4] = ["probe", "unpack", "collect", "apply"];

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

/// 工作目录绝不能落在游戏目录里。先做词典规范化（处理 `.` / `..`），
/// 再补一次 canonicalize（处理符号链接与 8.3 短名），且必须在建目录之前调用。
fn guard_out_dir(game_dir: &Path, out_dir: &Path) -> Result<(), sdk::RpcError> {
    let abs = |p: &Path| -> PathBuf {
        let p = if p.is_absolute() {
            p.to_path_buf()
        } else {
            std::env::current_dir().unwrap_or_default().join(p)
        };
        let mut out = PathBuf::new();
        for c in p.components() {
            match c {
                std::path::Component::ParentDir => {
                    out.pop();
                }
                std::path::Component::CurDir => {}
                other => out.push(other.as_os_str()),
            }
        }
        out
    };
    let g = abs(game_dir);
    let o = abs(out_dir);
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

/// 只接受纯相对路径，拒绝盘符、绝对路径与 `..`，防路径穿越。
fn safe_join(base: &Path, rel: &str) -> Option<PathBuf> {
    let p = Path::new(rel);
    if p.is_absolute() {
        return None;
    }
    for c in p.components() {
        if !matches!(c, std::path::Component::Normal(_)) {
            return None;
        }
    }
    Some(base.join(p))
}

fn ensure_dir(p: &Path) -> io::Result<PathBuf> {
    if !p.exists() {
        fs::create_dir_all(p)?;
    }
    Ok(p.to_path_buf())
}

fn absolute_of(p: &Path) -> String {
    p.canonicalize()
        .unwrap_or_else(|_| {
            if p.is_absolute() {
                p.to_path_buf()
            } else {
                std::env::current_dir().unwrap_or_default().join(p)
            }
        })
        .to_string_lossy()
        .to_string()
}

fn human_size(n: u64) -> String {
    let k = 1024f64;
    let n = n as f64;
    if n >= k * k * k {
        format!("{:.1} GB", n / (k * k * k))
    } else if n >= k * k {
        format!("{:.1} MB", n / (k * k))
    } else if n >= k {
        format!("{:.1} KB", n / k)
    } else {
        format!("{n} B")
    }
}

// ── probe ──────────────────────────────────────────────────────────

fn cmd_probe(params: &Value) -> Result<Value, sdk::RpcError> {
    let dir = PathBuf::from(param_str(params, "gameDir")?);
    if !dir.is_dir() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("gameDir 不是目录: {}", dir.display()),
        ));
    }

    let s = resource::survey(&dir);
    let mut evidence: Vec<String> = Vec::new();

    if let Some(name) = s.dll_hits.first() {
        evidence.push(format!("发现运行时 DLL（如 {name}）—— Bakin 依赖 AgtkHook.dll / mozjs-33.dll"));
    }
    if !s.agtb_files.is_empty() {
        let first = &s.agtb_files[0];
        let size = fs::metadata(dir.join(first)).map(|m| m.len()).unwrap_or(0);
        evidence.push(format!(
            "找到 {} 个 *.agtb 二进制工程（首个 {first}，{}），按 UNSUPPORTED_VARIANT 不解析",
            s.agtb_files.len(),
            human_size(size)
        ));
    }
    if !s.agsproj_files.is_empty() {
        evidence.push(format!("找到工程描述文件 {}", s.agsproj_files[0]));
    }
    if s.has_data_dir {
        evidence.push("存在 Data/ 工程数据目录".to_string());
    }
    if s.structural_dirs >= 2 {
        evidence.push(format!("命中 {} 个 Bakin 常见工程目录（Data/Project/Image/Sound 等）", s.structural_dirs));
    }
    if !s.resources.is_empty() {
        evidence.push(format!("发现 {} 个可识别文本/JSON 资源", s.resources.len()));
    }

    // 强特征单独足以命中；弱特征（目录 + 文本）需要叠加才命中。
    let mut confidence = 0.0f32;
    if s.has_agtb { confidence += 0.70; }
    if s.has_agsproj { confidence += 0.60; }
    if s.has_agtk_dll { confidence += 0.50; }
    if s.has_mozjs_dll { confidence += 0.30; }
    if s.has_data_dir { confidence += 0.15; }
    if s.structural_dirs >= 2 { confidence += 0.10; }
    if !s.resources.is_empty() { confidence += 0.05; }
    confidence = confidence.min(0.98);
    let matched = confidence >= 0.60;

    let reason = if !matched {
        Some("未发现 Agtk*.dll / mozjs*.dll / *.agtb / *.agsproj，且缺少可识别的 Bakin 工程结构".to_string())
    } else if s.has_agtb {
        Some("核心 *.agtb 为二进制工程，本插件只做文件通道，不离线解析也不改写它".to_string())
    } else {
        None
    };

    let result = sdk::ProbeResult {
        matched,
        engine_id: ENGINE_ID.to_string(),
        display_name: "RPG Developer Bakin".to_string(),
        confidence,
        evidence,
        variant: Some(resource::variant_of(&s).to_string()),
        reason,
    };
    serde_json::to_value(result)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化探测结果失败: {e}")))
}

// ── unpack ─────────────────────────────────────────────────────────

fn cmd_unpack<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let filter = params
        .get("filter")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_lowercase();
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;

    if !game_dir.is_dir() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("gameDir 不是目录: {}", game_dir.display()),
        ));
    }
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
        ensure_dir(od).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("建工作目录失败: {e}")))?;
    }

    let s = resource::survey(&game_dir);
    let total = s.resources.len();
    let mut skipped: Vec<String> = s
        .skipped
        .iter()
        .map(|x| format!("{}: {}", x.rel, x.reason))
        .collect();
    let mut catalog: Vec<sdk::ArchiveEntry> = Vec::new();
    let mut written = 0usize;

    for (i, r) in s.resources.iter().enumerate() {
        if !filter.is_empty() && !r.rel.to_lowercase().contains(&filter) {
            continue;
        }
        if limit > 0 && catalog.len() >= limit {
            break;
        }
        catalog.push(sdk::ArchiveEntry {
            path: r.rel.clone(),
            size: r.size,
            offset: 0,
        });

        if let Some(od) = &out_dir {
            match safe_join(od, &r.rel) {
                None => skipped.push(format!("{}: 写出路径被拒绝", r.rel)),
                Some(dest) => {
                    if let Some(parent) = dest.parent() {
                        if let Err(e) = fs::create_dir_all(parent) {
                            skipped.push(format!("{}: 建目录失败 {e}", r.rel));
                            continue;
                        }
                    }
                    // 直接按字节复制：unpack 阶段不做任何编码转换
                    match fs::copy(&r.abs, &dest) {
                        Ok(_) => written += 1,
                        Err(e) => skipped.push(format!("{}: 写入失败 {e}", r.rel)),
                    }
                }
            }
        }
        if i % 200 == 0 {
            notice(out, "progress", json!({ "stage": "unpack", "done": i + 1, "total": total }));
        }
    }

    if catalog.is_empty() {
        if !s.skipped.is_empty() {
            return Err(sdk::RpcError::with_detail(
                sdk::E_UNSUPPORTED_VARIANT,
                "目录里没有可识别的文本/JSON 资源；发现的全部是二进制（含 *.agtb），按 UNSUPPORTED_VARIANT 明确拒绝，不猜字节",
                json!({ "variant": resource::variant_of(&s), "skipped": s.skipped.len() }),
            ));
        }
        return Err(sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("目录里没有可识别资源: {}", game_dir.display()),
        ));
    }

    let result = sdk::UnpackResult {
        variant: resource::variant_of(&s).to_string(),
        total,
        written,
        skipped,
        entries: catalog,
    };
    serde_json::to_value(result)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化解包结果失败: {e}")))
}

// ── collect ────────────────────────────────────────────────────────

fn cmd_collect<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let mode = params.get("mode").and_then(|v| v.as_str()).unwrap_or("all").to_string();
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let include_texts = params
        .get("includeTexts")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let all_strings = params
        .get("allStrings")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    let want_json = matches!(mode.as_str(), "all" | "json");
    let want_text = matches!(mode.as_str(), "all" | "text");
    if !want_json && !want_text {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("未知 mode: {mode}（可选 all / json / text）"),
        ));
    }
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
        ensure_dir(od).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("建工作目录失败: {e}")))?;
    }

    let s = resource::survey(&game_dir);
    let targets: Vec<&resource::Resource> = s
        .resources
        .iter()
        .filter(|r| match r.kind {
            resource::ResourceKind::Json => want_json,
            resource::ResourceKind::Text => want_text,
        })
        .collect();

    if targets.is_empty() {
        if !s.skipped.is_empty() {
            return Err(sdk::RpcError::new(
                sdk::E_UNSUPPORTED_VARIANT,
                "没有可识别的文本/JSON 资源可取词；目录里只有二进制文件（含 *.agtb），不猜字节",
            ));
        }
        return Err(sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("目录里没有可取词的资源: {}", game_dir.display()),
        ));
    }

    let mut items: Vec<json_text::TextItem> = Vec::new();
    let mut by_file: Vec<Value> = Vec::new();
    let mut files_parsed = 0usize;
    let mut failed: Vec<String> = s
        .skipped
        .iter()
        .map(|x| format!("{}: {}", x.rel, x.reason))
        .collect();

    for (i, r) in targets.iter().enumerate() {
        let before = items.len();
        let bytes = match fs::read(&r.abs) {
            Ok(b) => b,
            Err(e) => {
                failed.push(format!("{}: 读取失败 {e}", r.rel));
                continue;
            }
        };
        let (text, _) = match resource::decode_text(&bytes) {
            Ok(v) => v,
            Err(reason) => {
                failed.push(format!("{}: {reason}", r.rel));
                continue;
            }
        };
        match r.kind {
            resource::ResourceKind::Json => match serde_json::from_str::<Value>(&text) {
                Ok(v) => json_text::extract_from_json(&v, &r.rel, all_strings, &mut items),
                Err(e) => failed.push(format!("{}: JSON 解析失败 {e}", r.rel)),
            },
            resource::ResourceKind::Text => {
                json_text::extract_from_text(&text, &r.rel, &mut items);
            }
        }
        files_parsed += 1;
        let got = items.len() - before;
        if got > 0 {
            by_file.push(json!({ "file": r.rel, "count": got }));
        }
        if i % 25 == 0 {
            notice(
                out,
                "progress",
                json!({ "stage": "collect", "done": i + 1, "total": targets.len(), "items": items.len() }),
            );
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
        *by_code.entry(it.code.to_string()).or_insert(0) += 1;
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
                "key": it.key, "code": it.code, "field": it.field, "source": it.source,
            })) {
                buf.push_str(&line);
                buf.push('\n');
            }
        }
        fs::write(&p, buf).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写结果失败: {e}")))?;
        output = Some(p.to_string_lossy().to_string());
    }

    let sample: Vec<Value> = items
        .iter()
        .take(30)
        .map(|it| json!({
            "code": it.code, "field": it.field, "text": it.key, "source": it.source,
        }))
        .collect();

    Ok(json!({
        "mode": mode,
        "files": files_parsed,
        "filesTotal": targets.len(),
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

fn read_table(params: &Value) -> Result<BTreeMap<String, String>, sdk::RpcError> {
    if let Some(p) = params.get("trsPath").and_then(|v| v.as_str()) {
        let raw = fs::read(p)
            .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读翻译表失败 {p}: {e}")))?;
        let text = String::from_utf8_lossy(&raw);
        let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))
            .map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("翻译表不是合法 JSON: {e}")))?;
        trs::from_flat_json(&v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))
    } else if let Some(v) = params.get("entries") {
        trs::from_flat_json(v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))
    } else {
        Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            "缺少翻译表：给 trsPath（JSON 文件）或 entries（{\"原文\":\"译文\"}）",
        ))
    }
}

fn cmd_apply<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = PathBuf::from(param_str(params, "outDir")?);
    if !game_dir.is_dir() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("gameDir 不是目录: {}", game_dir.display()),
        ));
    }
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
    let (overflow_flagged, overflow_samples) =
        trs::long_translations(&kept, overflow_min, overflow_ratio, 10);

    let s = resource::survey(&game_dir);
    ensure_dir(&out_dir).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("建工作目录失败: {e}")))?;

    let mut copies: Vec<Value> = Vec::new();
    let mut touched: Vec<Value> = Vec::new();
    let mut failed: Vec<String> = s
        .skipped
        .iter()
        .map(|x| format!("{}: {}", x.rel, x.reason))
        .collect();
    let mut total_replaced = 0usize;

    for r in &s.resources {
        let bytes = match fs::read(&r.abs) {
            Ok(b) => b,
            Err(e) => {
                failed.push(format!("{}: 读取失败 {e}", r.rel));
                continue;
            }
        };
        let (text, had_bom) = match resource::decode_text(&bytes) {
            Ok(v) => v,
            Err(reason) => {
                failed.push(format!("{}: {reason}", r.rel));
                continue;
            }
        };

        let patched = match r.kind {
            resource::ResourceKind::Json => {
                let mut value: Value = match serde_json::from_str::<Value>(&text) {
                    Ok(v) => v,
                    Err(e) => {
                        failed.push(format!("{}: JSON 解析失败 {e}", r.rel));
                        continue;
                    }
                };
                let n = json_text::apply_to_json(&mut value, &kept);
                if n == 0 {
                    continue;
                }
                let mut rendered = serde_json::to_string_pretty(&value)
                    .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化失败: {e}")))?;
                rendered.push('\n');
                (rendered, n)
            }
            resource::ResourceKind::Text => {
                let (rendered, n) = json_text::apply_to_text(&text, &kept, had_bom);
                if n == 0 {
                    continue;
                }
                (rendered, n)
            }
        };

        let dest = match safe_join(&out_dir, &r.rel) {
            Some(p) => p,
            None => {
                failed.push(format!("{}: 写出路径被拒绝", r.rel));
                continue;
            }
        };
        if let Some(parent) = dest.parent() {
            if let Err(e) = fs::create_dir_all(parent) {
                failed.push(format!("{}: 建目录失败 {e}", r.rel));
                continue;
            }
        }
        if let Err(e) = fs::write(&dest, patched.0.as_bytes()) {
            failed.push(format!("{}: 写入失败 {e}", r.rel));
            continue;
        }

        copies.push(json!({ "from": absolute_of(&dest), "to": r.rel }));
        touched.push(json!({ "file": r.rel, "replacements": patched.1 }));
        total_replaced += patched.1;
    }

    if copies.is_empty() {
        let hint = if !s.skipped.is_empty() {
            " 目录里的资源全部是不可识别的二进制（含 *.agtb），按 UNSUPPORTED_VARIANT 明确拒绝，不猜字节。"
        } else {
            ""
        };
        return Err(sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("没有找到可改写的文本/JSON 正文（可识别资源 {} 个）。{hint}", s.resources.len()),
        ));
    }

    let plan = json!({
        "copy": copies,
        "ini": null,
        "restore": [],
        "assumption": "无真实样本，按公开结构规范实现，未真机验证。Bakin 核心 *.agtb 是二进制工程，本插件不解析也不改写它；补丁只针对可识别的文本/JSON 资源，写入 outDir 后由宿主按 plan.copy 覆盖到游戏目录的同相对路径。期望引擎从磁盘读到改写后的资源，但该覆盖行为未在本机真机验证。未使用 AgtkHook.dll / mozjs-33.dll 注入，也未使用 <MToolEval> / doEvals 运行时 patch；字体与显示设置未改动。restore 为空数组表示本插件不生成自动还原步骤，宿主从备份逐字节恢复原文件即可。",
        "pluginId": PLUGIN_ID,
    });

    notice(out, "progress", json!({ "stage": "apply", "entries": kept.len(), "replacements": total_replaced }));

    Ok(json!({
        "entries": kept.len(),
        "replacements": total_replaced,
        "files": touched.len(),
        "touched": touched,
        "failed": failed,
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
                "key": h.key, "originalWidth": h.original_width, "translatedWidth": h.translated_width,
            })).collect::<Vec<_>>(),
        },
        "plan": plan,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static SEQ: AtomicUsize = AtomicUsize::new(0);

    fn tmp(tag: &str) -> PathBuf {
        let n = SEQ.fetch_add(1, Ordering::Relaxed);
        std::env::temp_dir().join(format!("bakin-{}-{}-{}", tag, std::process::id(), n))
    }

    fn clean(p: &Path) {
        let _ = fs::remove_dir_all(p);
    }

    #[test]
    fn hello_reports_bakin_metadata() {
        let req = sdk::RpcRequest { id: 1, method: "hello".into(), params: json!({}) };
        let mut sink = Vec::new();
        let resp = dispatch(req, &mut sink);
        let v = resp.result.unwrap();
        assert_eq!(v["pluginId"], "bakin");
        assert_eq!(v["engineId"], "bakin");
        assert_eq!(v["apiVersion"], sdk::API_VERSION);
        assert_eq!(v["capabilities"].as_array().unwrap().len(), 4);
    }

    #[test]
    fn dispatch_unknown_method_uses_sdk_code() {
        let req = sdk::RpcRequest { id: 7, method: "nope".into(), params: json!({}) };
        let mut sink = Vec::new();
        let resp = dispatch(req, &mut sink);
        assert_eq!(resp.error.unwrap().code, sdk::E_UNKNOWN_METHOD);
    }

    #[test]
    fn probe_detects_agtb_runtime_project() {
        let game = tmp("probe-hit");
        clean(&game);
        fs::create_dir_all(game.join("Data")).unwrap();
        fs::write(game.join("AgtkHook.dll"), b"MZ").unwrap();
        fs::write(game.join("mozjs-33.dll"), b"MZ").unwrap();
        fs::write(game.join("Game.agtb"), [0u8, 1, 2]).unwrap();
        fs::write(game.join("Data").join("main.json"), "{\"text\":\"OK\"}").unwrap();

        let v = cmd_probe(&json!({ "gameDir": game.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["engineId"], "bakin");
        assert_eq!(v["displayName"], "RPG Developer Bakin");
        assert_eq!(v["variant"], "agtb-project");
        assert!(v["confidence"].as_f64().unwrap() >= 0.9);
        let ev = v["evidence"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect::<Vec<_>>().join(" | ");
        assert!(ev.contains("agtb"));
        assert!(ev.contains("mozjs"));
        assert!(v["reason"].as_str().unwrap().contains("二进制"));
        clean(&game);
    }

    #[test]
    fn probe_rejects_empty_dir() {
        let game = tmp("probe-empty");
        clean(&game);
        fs::create_dir_all(&game).unwrap();
        let v = cmd_probe(&json!({ "gameDir": game.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], false);
        assert_eq!(v["variant"], "unknown");
        assert!(v["reason"].is_string());
        clean(&game);
    }

    #[test]
    fn unpack_lists_texts_and_skips_binary() {
        let game = tmp("unpack-list");
        clean(&game);
        fs::create_dir_all(game.join("Data")).unwrap();
        fs::write(game.join("Data").join("main.json"), "{\"text\":\"A\"}").unwrap();
        fs::write(game.join("Game.agtb"), [0u8, 1]).unwrap();
        fs::write(game.join("AgtkHook.dll"), b"MZ").unwrap();

        let mut sink = Vec::new();
        let v = cmd_unpack(&json!({ "gameDir": game.to_string_lossy() }), &mut sink).unwrap();
        assert_eq!(v["total"], 1);
        assert_eq!(v["written"], 0);
        assert_eq!(v["variant"], "agtb-project");
        assert_eq!(v["entries"][0]["path"], "Data/main.json");
        let skipped = v["skipped"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect::<Vec<_>>().join(" | ");
        assert!(skipped.contains(sdk::E_UNSUPPORTED_VARIANT));
        assert!(skipped.contains("agtb"));
        clean(&game);
    }

    #[test]
    fn unpack_pure_binary_returns_unsupported_variant() {
        let game = tmp("unpack-bin");
        clean(&game);
        fs::create_dir_all(&game).unwrap();
        fs::write(game.join("Game.agtb"), [0u8, 1]).unwrap();
        let mut sink = Vec::new();
        let err = cmd_unpack(&json!({ "gameDir": game.to_string_lossy() }), &mut sink).unwrap_err();
        assert_eq!(err.code, sdk::E_UNSUPPORTED_VARIANT);
        clean(&game);
    }

    #[test]
    fn unpack_copies_to_out_dir_and_guard_rejects_inside_game() {
        let game = tmp("unpack-copy-game");
        let out = tmp("unpack-copy-out");
        clean(&game);
        clean(&out);
        fs::create_dir_all(game.join("Data")).unwrap();
        fs::write(game.join("Data").join("main.json"), "{\"text\":\"A\"}").unwrap();

        let mut sink = Vec::new();
        let v = cmd_unpack(
            &json!({ "gameDir": game.to_string_lossy(), "outDir": out.to_string_lossy() }),
            &mut sink,
        ).unwrap();
        assert_eq!(v["written"], 1);
        assert!(out.join("Data").join("main.json").is_file());

        let inside = game.join("nested").join("out");
        let err = cmd_unpack(
            &json!({ "gameDir": game.to_string_lossy(), "outDir": inside.to_string_lossy() }),
            &mut sink,
        ).unwrap_err();
        assert_eq!(err.code, sdk::E_BAD_PARAMS);
        clean(&game);
        clean(&out);
    }

    #[test]
    fn collect_extracts_json_and_text_with_vxace_stats() {
        let game = tmp("collect");
        clean(&game);
        fs::create_dir_all(&game).unwrap();
        fs::write(
            game.join("main.json"),
            "{\"text\":\"こんにちは\",\"choices\":[\"はい\",\"はい\"],\"buildId\":\"x\"}",
        ).unwrap();
        fs::write(game.join("lines.txt"), "  正文A  \n\n正文B\r\n").unwrap();
        fs::write(game.join("Game.agtb"), [0u8, 1]).unwrap();

        let mut sink = Vec::new();
        let v = cmd_collect(
            &json!({ "gameDir": game.to_string_lossy(), "includeTexts": true }),
            &mut sink,
        ).unwrap();
        assert_eq!(v["mode"], "all");
        assert_eq!(v["files"], 2);
        assert_eq!(v["total"], 5); // 3 JSON + 2 文本行
        assert_eq!(v["unique"], 4); // "はい" 出现两次
        assert_eq!(v["byCode"]["0"], 3);
        assert_eq!(v["byCode"]["1"], 2);
        assert_eq!(v["texts"].as_array().unwrap().len(), 4);
        assert!(v["failed"].as_array().unwrap().iter().any(|x| x.as_str().unwrap().contains(sdk::E_UNSUPPORTED_VARIANT)));
        clean(&game);
    }

    #[test]
    fn collect_respects_limit_and_rejects_unknown_mode() {
        let game = tmp("collect-limit");
        clean(&game);
        fs::create_dir_all(&game).unwrap();
        fs::write(game.join("a.txt"), "one\ntwo\nthree").unwrap();
        let mut sink = Vec::new();
        let v = cmd_collect(
            &json!({ "gameDir": game.to_string_lossy(), "mode": "text", "limit": 2, "includeTexts": true }),
            &mut sink,
        ).unwrap();
        assert_eq!(v["total"], 2);
        assert_eq!(v["texts"].as_array().unwrap().len(), 2);
        let err = cmd_collect(
            &json!({ "gameDir": game.to_string_lossy(), "mode": "bogus" }),
            &mut sink,
        ).unwrap_err();
        assert_eq!(err.code, sdk::E_BAD_PARAMS);
        clean(&game);
    }

    #[test]
    fn apply_writes_patched_resources_and_returns_plan() {
        let game = tmp("apply-game");
        let out = tmp("apply-out");
        clean(&game);
        clean(&out);
        fs::create_dir_all(&game).unwrap();
        fs::write(game.join("main.json"), "{\"text\":\"こんにちは\"}").unwrap();
        fs::write(game.join("lines.txt"), "  こんにちは  \r\n").unwrap();
        fs::write(game.join("Game.agtb"), [0u8, 1]).unwrap();

        let mut sink = Vec::new();
        let v = cmd_apply(
            &json!({
                "gameDir": game.to_string_lossy(),
                "outDir": out.to_string_lossy(),
                "entries": { "こんにちは": "你好" },
            }),
            &mut sink,
        ).unwrap();

        let plan = &v["plan"];
        assert_eq!(plan["pluginId"], "bakin");
        assert_eq!(plan["ini"], Value::Null);
        assert_eq!(plan["restore"].as_array().unwrap().len(), 0);
        assert!(plan["assumption"].as_str().unwrap().contains("未真机验证"));
        let copies = plan["copy"].as_array().unwrap();
        assert_eq!(copies.len(), 2);
        for c in copies {
            let from = PathBuf::from(c["from"].as_str().unwrap());
            assert!(from.is_absolute(), "from 必须是绝对路径");
            assert!(from.is_file(), "from 必须指向已写出的文件");
            assert!(from.starts_with(&out.canonicalize().unwrap()), "from 必须位于 outDir 下");
            let to = c["to"].as_str().unwrap();
            assert!(!to.starts_with('/') && !to.contains(".."));
        }
        assert_eq!(v["replacements"], 2);
        assert!(fs::read_to_string(out.join("main.json")).unwrap().contains("你好"));
        assert!(fs::read_to_string(out.join("lines.txt")).unwrap().contains("你好"));
        assert!(!out.join("Game.agtb").exists(), "二进制资源绝不能被写入补丁");
        clean(&game);
        clean(&out);
    }

    #[test]
    fn apply_uses_trs_path_and_rejects_empty_table() {
        let game = tmp("apply-trs-game");
        let out = tmp("apply-trs-out");
        let trs = tmp("apply-trs-file.json");
        clean(&game);
        clean(&out);
        fs::create_dir_all(&game).unwrap();
        fs::write(game.join("a.txt"), "hello").unwrap();
        fs::write(&trs, "{\"hello\":\"你好\"}").unwrap();

        let mut sink = Vec::new();
        let v = cmd_apply(
            &json!({
                "gameDir": game.to_string_lossy(),
                "outDir": out.to_string_lossy(),
                "trsPath": trs.to_string_lossy(),
            }),
            &mut sink,
        ).unwrap();
        assert_eq!(v["entries"], 1);
        assert!(fs::read_to_string(out.join("a.txt")).unwrap().contains("你好"));

        let err = cmd_apply(
            &json!({
                "gameDir": game.to_string_lossy(),
                "outDir": out.to_string_lossy(),
                "entries": { "a": "a", "b": "" },
            }),
            &mut sink,
        ).unwrap_err();
        assert_eq!(err.code, sdk::E_BAD_PARAMS);
        clean(&game);
        clean(&out);
        let _ = fs::remove_file(&trs);
    }

    #[test]
    fn guard_out_dir_normalizes_parent_tricks() {
        let game = tmp("guard-game");
        clean(&game);
        fs::create_dir_all(&game).unwrap();
        let trick = game.join("sub").join("..").join("out");
        assert!(guard_out_dir(&game, &trick).is_err());
        clean(&game);
    }
}

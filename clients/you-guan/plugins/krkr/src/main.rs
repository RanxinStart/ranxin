//! YouGuan 引擎插件：KiriKiri 2 / Z（发布名 KiriKiri）
//!
//! 能力：
//! - `probe`   识别 KiriKiri（data.xp3 / plugin/ / 松散 .ks .tjs），区分 krkr2 / krkrz
//! - `unpack`  解析 XP3 归档到 outDir（只写 outDir，绝不写游戏目录）
//! - `collect` 从 .ks/.tjs 取玩家可见文本（KAG message 正文），只读取词
//! - `apply`   在正文区间替换译文，重建脚本并输出；**只产出补丁文件**，安装由宿主执行
//!
//! 诚实标注：
//! - 【实测】probe 对本机三份样本（UT1767478523641 / UT1767478530909 /
//!   UT1767545731855）均命中；三份样本的 XP3 头均为 `XP3\r\n \n\x1a`，
//!   且均带 plugin/ 目录；样本 3 有松散 `patch.tjs` / `xp3filter.tjs`。
//! - 【实测受限】样本 2/3 带 `.sig` 签名与 `KrkrzTempWorker_*.xp3`，样本 3 的
//!   `xp3filter.tjs` 声明了 XOR 解包过滤器 `b.xor(0,l,h>>3)`。全文搜不到
//!   `entry`/`content`/`adlr`，所以本插件的**标准 XP3 解包未能在真实样本上验证**，
//!   调用 unpack 会返回 `UNSUPPORTED_VARIANT` 并说明原因。这是已知能力边界。
//! - 【按公开格式规范实现，未在真实样本验证】XP3 chunk/entry 布局、zlib/LZSS 解压、
//!   KAG message 取词规则、脚本覆盖补丁的挂载方式（见 apply 的 plan.assumption）。
//! - 单测使用的是手工构造的夹具与自洽往返，不冒充真实样本验证。

mod script;
mod trs;
mod xp3;

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use youguan_plugin_sdk as sdk;

const PLUGIN_ID: &str = "krkr";
const ENGINE_ID_FALLBACK: &str = "krkr2";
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
            "engineId": ENGINE_ID_FALLBACK,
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

/// 找主归档：优先 data.xp3，其次按文件名排序的第一个 *.xp3
fn find_archive(dir: &Path) -> Option<PathBuf> {
    let mut found: Vec<PathBuf> = fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file())
        .filter(|p| p.extension().map(|e| e.eq_ignore_ascii_case("xp3")).unwrap_or(false))
        .collect();
    found.sort_by_key(|p| {
        let name = p.file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
        (if name == "data.xp3" { 0 } else { 1 }, name)
    });
    found.into_iter().next()
}

/// 工作目录绝不能落在游戏目录里（防污染游戏文件）。
/// 与 vxace 的 guard_out_dir 同口径：先词典规范化再补 canonicalize。
fn guard_out_dir(game_dir: &Path, out_dir: &Path) -> Result<(), sdk::RpcError> {
    let abs = |p: &Path| -> PathBuf {
        let p = if p.is_absolute() { p.to_path_buf() } else { std::env::current_dir().unwrap_or_default().join(p) };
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

fn safe_join(base: &Path, rel: &str) -> Option<PathBuf> {
    xp3::sanitize(rel).map(|s| base.join(s))
}

/// 递归收集松散脚本，跳过不相关的目录。
fn walk_scripts(dir: &Path) -> Vec<PathBuf> {
    fn go(dir: &Path, out: &mut Vec<PathBuf>) {
        let rd = match fs::read_dir(dir) { Ok(r) => r, Err(_) => return };
        for item in rd.flatten() {
            let p = item.path();
            if p.is_dir() {
                let name = p.file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
                if matches!(name.as_str(), "plugin" | "savedata" | "target" | ".git") {
                    continue;
                }
                go(&p, out);
            } else if p.is_file() {
                let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
                if ext == "ks" || ext == "tjs" {
                    out.push(p);
                }
            }
        }
    }
    let mut out = Vec::new();
    go(dir, &mut out);
    out.sort();
    out
}

/// 只读地把整个 XP3 读进内存。超过 2GB 直接拒绝，避免吃掉宿主内存。
fn read_archive(path: &Path) -> Result<Vec<u8>, sdk::RpcError> {
    let len = fs::metadata(path).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读取归档大小失败: {e}")))?.len();
    if len > 2 * 1024 * 1024 * 1024 {
        return Err(sdk::RpcError::new(sdk::E_UNSUPPORTED_VARIANT, "XP3 超过 2GB，插件拒绝整体载入"));
    }
    fs::read(path).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读取归档失败: {e}")))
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

    let mut evidence: Vec<String> = Vec::new();
    let archive = find_archive(&dir);
    let has_xp3 = archive.is_some();
    if let Some(p) = &archive {
        let size = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        evidence.push(format!("找到 {}（{}）", p.file_name().unwrap_or_default().to_string_lossy(), human_size(size)));
        // 头字节实测：真实 magic 是 11 字节 XP3\r\n \n\x1a\x8b\x67\x01
        if let Ok(file) = fs::File::open(p) {
            use std::io::Read;
            let mut head = [0u8; 11];
            if file.take(11).read_exact(&mut head).is_ok() {
                if head == *xp3::MAGIC {
                    evidence.push(format!("XP3 magic {}", hex(&head)));
                } else {
                    evidence.push(format!("头不是已知 XP3 magic: {}", hex(&head)));
                }
            }
        }
    }

    let has_plugin = dir.join("plugin").is_dir();
    if has_plugin {
        evidence.push("存在 plugin/ 目录（KiriKiri 插件目录）".to_string());
    }

    let mut loose: Vec<PathBuf> = Vec::new();
    let data_dir = dir.join("Data");
    for base in [&dir, &data_dir] {
        if let Ok(rd) = fs::read_dir(base) {
            for item in rd.flatten() {
                let p = item.path();
                if !p.is_file() { continue; }
                let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
                if ext == "ks" || ext == "tjs" {
                    loose.push(p);
                }
            }
        }
    }
    loose.sort();
    loose.dedup();
    if !loose.is_empty() {
        evidence.push(format!("找到 {} 个松散 .ks/.tjs 脚本（如 {}）", loose.len(),
            loose[0].file_name().unwrap_or_default().to_string_lossy()));
    }

    // krkrz 线索：KrkrzTempWorker / .sig / UniversalPatch 都是 Z 版常见痕迹
    let mut is_z = false;
    if let Ok(rd) = fs::read_dir(&dir) {
        for item in rd.flatten() {
            let name = item.file_name().to_string_lossy().to_string();
            if name.starts_with("KrkrzTempWorker") || name.eq_ignore_ascii_case("KrkrUniversalPatch.dll") {
                is_z = true;
                evidence.push(format!("发现 {name}（KiriKiri Z 线索）"));
            }
            if name.to_lowercase().ends_with(".sig") {
                is_z = true;
            }
        }
    }
    if is_z && !evidence.iter().any(|s| s.contains(".sig")) {
        evidence.push("存在 .sig 签名文件（常见于 KiriKiri Z 发行版）".to_string());
    }

    let (matched, variant, confidence, reason) = if has_xp3 && has_plugin {
        (true, "xp3", 0.95f32, None)
    } else if !loose.is_empty() {
        (true, "loose-scripts", 0.70f32, None)
    } else {
        (false, "unknown", 0.0f32, Some("既没有 data.xp3 + plugin/，也没有松散 .ks/.tjs 脚本".to_string()))
    };

    let result = sdk::ProbeResult {
        matched,
        engine_id: if is_z { "krkrz" } else { ENGINE_ID_FALLBACK }.to_string(),
        display_name: "KiriKiri".to_string(),
        confidence,
        evidence,
        variant: Some(variant.to_string()),
        reason,
    };
    serde_json::to_value(result).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化探测结果失败: {e}")))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(" ")
}

// ── unpack ─────────────────────────────────────────────────────────

fn cmd_unpack<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let filter = params.get("filter").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;

    let archive_path = find_archive(&game_dir).ok_or_else(|| {
        sdk::RpcError::new(sdk::E_INVALID_FORMAT, format!("目录里没有 .xp3: {}", game_dir.display()))
    })?;
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
    }

    let data = read_archive(&archive_path)?;
    let header = xp3::parse_header(&data)?;
    let index = xp3::read_index(&data, &header)?;
    let (entries, mut skipped) = xp3::parse_entries(&index)?;
    let total = entries.len();
    let mut written = 0usize;
    let mut catalog: Vec<sdk::ArchiveEntry> = Vec::new();

    for (i, e) in entries.iter().enumerate() {
        if !filter.is_empty() && !e.path.to_lowercase().contains(&filter.to_lowercase()) {
            continue;
        }
        if limit > 0 && written >= limit {
            break;
        }
        catalog.push(sdk::ArchiveEntry { path: e.path.clone(), size: e.unpacked_size, offset: e.offset });

        if let Some(od) = &out_dir {
            match xp3::extract(&data, e) {
                Ok(bytes) => {
                    let Some(dest) = safe_join(od, &e.path) else {
                        skipped.push(format!("{}: 写出路径被拒绝", e.path));
                        continue;
                    };
                    if let Some(parent) = dest.parent() {
                        if let Err(err) = fs::create_dir_all(parent) {
                            skipped.push(format!("{}: 建目录失败 {err}", e.path));
                            continue;
                        }
                    }
                    match fs::write(&dest, &bytes) {
                        Ok(_) => written += 1,
                        Err(err) => skipped.push(format!("{}: 写入失败 {err}", e.path)),
                    }
                }
                Err(err) => skipped.push(format!("{}: {}", e.path, err.message)),
            }
        }
        if i % 200 == 0 {
            notice(out, "progress", json!({ "stage": "unpack", "done": i + 1, "total": total }));
        }
    }

    let result = sdk::UnpackResult {
        variant: if header.index_compressed { "xp3-zlib-index" } else { "xp3-plain-index" }.to_string(),
        total,
        written,
        skipped,
        entries: catalog,
    };
    serde_json::to_value(result).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化解包结果失败: {e}")))
}

// ── collect ────────────────────────────────────────────────────────

struct Source {
    /// 展示用路径（归档内条目会带 `archive!` 前缀）
    label: String,
    /// 写出落点：松散文件用游戏目录相对路径，归档条目用归档内路径
    rel: String,
    is_tjs: bool,
    bytes: Vec<u8>,
}

fn collect_sources(game_dir: &Path, failed: &mut Vec<String>) -> Vec<Source> {
    let mut out = Vec::new();
    for p in walk_scripts(game_dir) {
        let rel = p.strip_prefix(game_dir).unwrap_or(&p).to_string_lossy().replace('\\', "/");
        match fs::read(&p) {
            Ok(bytes) => out.push(Source {
                label: rel.clone(),
                rel,
                is_tjs: p.extension().map(|e| e.eq_ignore_ascii_case("tjs")).unwrap_or(false),
                bytes,
            }),
            Err(e) => failed.push(format!("{rel}: 读取失败 {e}")),
        }
    }

    if let Some(archive) = find_archive(game_dir) {
        if let Ok(data) = read_archive(&archive) {
            if let Ok(header) = xp3::parse_header(&data) {
                if let Ok(index) = xp3::read_index(&data, &header) {
                    if let Ok((entries, _)) = xp3::parse_entries(&index) {
                        for e in entries {
                            let lower = e.path.to_lowercase();
                            if !lower.ends_with(".ks") && !lower.ends_with(".tjs") {
                                continue;
                            }
                            match xp3::extract(&data, &e) {
                                Ok(bytes) => out.push(Source {
                                    label: format!("{}!{}", archive.file_name().unwrap_or_default().to_string_lossy(), e.path),
                                    rel: e.path.clone(),
                                    is_tjs: lower.ends_with(".tjs"),
                                    bytes,
                                }),
                                Err(err) => failed.push(format!("{}: {}", e.path, err.message)),
                            }
                        }
                    }
                }
                // 归档解析失败是已知边界，不算 collect 失败：松散脚本仍可工作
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

    let want_ks = matches!(mode.as_str(), "all" | "scripts" | "ks");
    let want_tjs = matches!(mode.as_str(), "all" | "scripts" | "tjs");
    if !want_ks && !want_tjs {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("未知 mode: {mode}（可选 all / ks / tjs）")));
    }

    let mut failed: Vec<String> = Vec::new();
    let sources = collect_sources(&game_dir, &mut failed)
        .into_iter()
        .filter(|s| if s.is_tjs { want_tjs } else { want_ks })
        .collect::<Vec<_>>();
    let files_total = sources.len();

    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
    }

    let mut items: Vec<script::TextItem> = Vec::new();
    let mut by_file: Vec<Value> = Vec::new();
    let mut files_parsed = 0usize;
    for (i, s) in sources.iter().enumerate() {
        let before = items.len();
        let decoded = script::decode_script(&s.bytes);
        items.extend(script::extract_items(&decoded.text, &s.label, s.is_tjs));
        files_parsed += 1;
        let got = items.len() - before;
        if got > 0 {
            by_file.push(json!({ "file": s.label, "count": got }));
        }
        if i % 25 == 0 {
            notice(out, "progress", json!({ "stage": "collect", "done": i + 1, "total": files_total, "items": items.len() }));
        }
        if limit > 0 && items.len() >= limit {
            items.truncate(limit);
            break;
        }
    }

    let mut by_field: BTreeMap<String, usize> = BTreeMap::new();
    let mut unique: std::collections::HashSet<&str> = std::collections::HashSet::new();
    for it in &items {
        *by_field.entry(it.field.clone()).or_insert(0) += 1;
        unique.insert(it.key.as_str());
    }
    let texts: Vec<&str> = if include_texts {
        let mut seen: std::collections::HashSet<&str> = std::collections::HashSet::new();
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
            if let Ok(line) = serde_json::to_string(&json!({ "key": it.key, "field": it.field, "source": it.source })) {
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
        "ks" => "ks", "tjs" => "tjs", _ => "all",
    };
    let mut result = json!({
        "mode": mode_name,
        "files": files_parsed,
        "filesTotal": files_total,
        "total": items.len(),
        "unique": unique.len(),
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

    let table: BTreeMap<String, String> = if let Some(p) = params.get("trsPath").and_then(|v| v.as_str()) {
        let raw = fs::read(p).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读翻译表失败 {p}: {e}")))?;
        let text = String::from_utf8_lossy(&raw);
        let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))
            .map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("翻译表不是合法 JSON: {e}")))?;
        trs::from_flat_json(&v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))?
    } else if let Some(v) = params.get("entries") {
        trs::from_flat_json(v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))?
    } else {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, "缺少翻译表：给 trsPath 或 entries"));
    };

    let (kept, stats) = trs::filter(table);
    if kept.is_empty() {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, format!(
            "过滤后翻译表为空（输入 {}，空值 {}，与原文相同 {}，乱码 {}，超长 {}）",
            stats.input, stats.empty_value, stats.identical, stats.garbled, stats.too_long
        )));
    }
    let overflow_ratio = params.get("overflowRatio").and_then(|v| v.as_f64()).unwrap_or(1.8) as f32;
    let overflow_min = params.get("overflowMinWidth").and_then(|v| v.as_u64()).unwrap_or(40) as usize;
    let (overflow_flagged, overflow_samples) = trs::long_translations(&kept, overflow_min, overflow_ratio, 10);

    let mut failed: Vec<String> = Vec::new();
    let sources = collect_sources(&game_dir, &mut failed);
    fs::create_dir_all(&out_dir).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;

    let mut copies: Vec<Value> = Vec::new();
    let mut restore: Vec<String> = Vec::new();
    let mut total_replaced = 0usize;
    let mut touched: Vec<Value> = Vec::new();

    for s in &sources {
        let mut decoded = script::decode_script(&s.bytes);
        let (new_text, n) = script::apply_to_script(&decoded.text, &kept, s.is_tjs);
        if n == 0 {
            continue;
        }
        decoded.text = new_text;
        let bytes = match script::encode_script(&decoded) {
            Some(b) => b,
            None => script::encode_as_utf8_bom(&decoded.text), // 译文含 Shift-JIS 无法表示的字符时换 UTF-8 BOM
        };
        let Some(dest) = safe_join(&out_dir, &s.rel) else {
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
        let from = dest.canonicalize().unwrap_or_else(|_| if dest.is_absolute() {
            dest.clone()
        } else {
            std::env::current_dir().unwrap_or_default().join(&dest)
        });
        copies.push(json!({ "from": from.to_string_lossy(), "to": s.rel }));
        restore.push(format!("删除覆盖脚本 {}", s.rel));
        total_replaced += n;
        touched.push(json!({ "file": s.rel, "replacements": n }));
    }

    if copies.is_empty() {
        let msg = format!(
            "没有找到可改写的 .ks/.tjs 正文（脚本源 {} 个）。归档内脚本可能加密，需要先用外部工具解包并把 .ks 作为松散文件放置，或提供解密后的脚本目录。",
            sources.len()
        );
        return Err(sdk::RpcError::new(sdk::E_INVALID_FORMAT, msg));
    }

    let plan = json!({
        "copy": copies,
        "ini": null,
        "restore": restore,
        "assumption": "公开资料给出的 KiriKiri 资源读取顺序是 Data/ → data.xp3 → patch.xp3 → patch2.xp3…，后读覆盖先读。本补丁把改写脚本放到游戏目录同相对路径（copy.to 为游戏内相对路径），期望松散文件覆盖归档内原文；但 data.xp3 也可能反过来盖掉松散文件，故该覆盖行为未在本机运行时验证。更可靠的方案是改用 patch.xp3 挂载，本插件未生成 xp3 归档。归档内脚本若解密失败则未纳入本次补丁。",
        "pluginId": PLUGIN_ID,
    });

    notice(out, "progress", json!({ "stage": "apply", "entries": kept.len(), "replacements": total_replaced }));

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

    #[test]
    fn probe_fixture_matches_xp3_and_plugin() {
        let tmp = std::env::temp_dir().join(format!("krkr-probe-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("plugin")).unwrap();
        fs::write(tmp.join("data.xp3"), [0u8; 16]).unwrap();
        let params = json!({ "gameDir": tmp.to_string_lossy() });
        let v = cmd_probe(&params).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["variant"], "xp3");
        assert_eq!(v["engineId"], "krkr2");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn probe_fixture_matches_loose_scripts_and_detects_krkrz() {
        let tmp = std::env::temp_dir().join(format!("krkr-probe-z-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("Data")).unwrap();
        fs::write(tmp.join("Data").join("Boot.tjs"), "").unwrap();
        fs::write(tmp.join("KrkrzTempWorker_deadbeef.xp3"), [0u8; 16]).unwrap();
        let params = json!({ "gameDir": tmp.to_string_lossy() });
        let v = cmd_probe(&params).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["variant"], "loose-scripts");
        assert_eq!(v["engineId"], "krkrz");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn probe_rejects_empty_dir() {
        let tmp = std::env::temp_dir().join(format!("krkr-probe-empty-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let v = cmd_probe(&json!({ "gameDir": tmp.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], false);
        assert_eq!(v["variant"], "unknown");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn guard_out_dir_rejects_inside_game_dir() {
        let tmp = std::env::temp_dir().join(format!("krkr-guard-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        assert!(guard_out_dir(&tmp, &tmp.join("out")).is_err());
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn apply_plan_structure_is_host_consumable() {
        let game = std::env::temp_dir().join(format!("krkr-apply-game-{}", std::process::id()));
        let out = std::env::temp_dir().join(format!("krkr-apply-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&game);
        let _ = fs::remove_dir_all(&out);
        fs::create_dir_all(&game).unwrap();
        fs::write(game.join("a.ks"), "[message]\nこんにちは[r]\n[/message]").unwrap();

        let mut sink = Vec::new();
        let params = json!({
            "gameDir": game.to_string_lossy(),
            "outDir": out.to_string_lossy(),
            "entries": { "こんにちは": "你好" },
        });
        let v = cmd_apply(&params, &mut sink).unwrap();
        let plan = &v["plan"];
        assert_eq!(plan["pluginId"], "krkr");
        assert_eq!(plan["copy"].as_array().unwrap().len(), 1);
        let copy = &plan["copy"][0];
        assert_eq!(copy["to"], "a.ks");
        let from = PathBuf::from(copy["from"].as_str().unwrap());
        assert!(from.is_absolute(), "from 必须是绝对路径");
        // Windows 的 canonicalize 会返回 \\?\ 前缀，比较时两边都规范化
        assert!(from.starts_with(&out.canonicalize().unwrap()), "from 必须位于 outDir 下");
        assert!(from.is_file());
        assert!(plan["assumption"].as_str().unwrap().contains("未在本机运行时验证"));
        assert_eq!(v["entries"], 1);
        assert_eq!(v["filter"]["kept"], 1);
        assert_eq!(v["overflow"]["flagged"], 0);

        let patched = fs::read(&from).unwrap();
        assert!(String::from_utf8_lossy(&patched).contains("你好"));
        let _ = fs::remove_dir_all(&game);
        let _ = fs::remove_dir_all(&out);
    }

    #[test]
    fn apply_rejects_empty_translation_table() {
        let game = std::env::temp_dir().join(format!("krkr-apply-empty-{}", std::process::id()));
        let out = std::env::temp_dir().join(format!("krkr-apply-empty-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&game);
        let _ = fs::remove_dir_all(&out);
        fs::create_dir_all(&game).unwrap();
        let mut sink = Vec::new();
        let err = cmd_apply(&json!({
            "gameDir": game.to_string_lossy(),
            "outDir": out.to_string_lossy(),
            "entries": { "a": "a", "b": "" },
        }), &mut sink).unwrap_err();
        assert_eq!(err.code, sdk::E_BAD_PARAMS);
        let _ = fs::remove_dir_all(&game);
        let _ = fs::remove_dir_all(&out);
    }

    #[test]
    fn dispatch_unknown_method_uses_sdk_code() {
        let req = sdk::RpcRequest { id: 7, method: "nope".into(), params: json!({}) };
        let mut sink = Vec::new();
        let resp = dispatch(req, &mut sink);
        assert_eq!(resp.error.unwrap().code, sdk::E_UNKNOWN_METHOD);
    }
}

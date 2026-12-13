//! YouGuan 引擎插件：RPG Maker 2000 / 2003（RM2K / RM2K3）
//!
//! 【本机无样本，按 LDB/LMU 格式规范实现，未真机验证】
//! 仓库里没有 RPG Maker 2000/2003 的真实工程，以下全部依据公开的 LDB/LMU 格式规范实现：
//! - `probe`   识别 `RPG_RT.exe` + `RPG_RT.ldb`，按 LDB 头 `LDB 1.02` / `LDB 1.10` 区分版本
//! - `unpack`  RM2K 无加密归档，列出 LDB/LMT/LMU 明文文件，可选复制到 outDir
//! - `collect` 从 LDB 与 `Map*.lmu` 取词（事件命令 401 文字 / 102 选项等），只读取词
//! - `apply`   按 32 位长度前缀链回写 LDB/LMU 到 outDir；**绝不写 gameDir**
//!
//! 诚实边界：LDB/LMU 的真实段布局与命令体编码未在本机样本上核对；长度前缀回写策略
//! 与「等长替换退化模式」都在 `plan.assumption` 里明示。安装/还原由宿主负责。

mod format;
mod trs;

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use youguan_plugin_sdk as sdk;

const PLUGIN_ID: &str = "rm2k";
const ENGINE_ID_FALLBACK: &str = "rpgmaker-2k";
const VERSION: &str = env!("CARGO_PKG_VERSION");
const CAPABILITIES: [&str; 4] = ["probe", "unpack", "collect", "apply"];
const ASSUMPTION: &str = "【本机无样本，按 LDB/LMU 格式规范实现，未真机验证】回写按公开格式把译文写入 [u32 len][bytes] 记录，并把长度增量累加到该记录及上层记录/事件命令 size 的 32 位长度前缀；真实段布局与命令体编码未经真机核对，首次使用请在游戏副本上试。equalLengthOnly=true 时退化为等长替换（变长条目跳过并警告）。安装/还原由宿主执行。";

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
    let n = sdk::RpcNotice {
        method: method.to_string(),
        params,
    };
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

/// 工作目录绝不能落在游戏目录里 —— 取词/解包/生成工件都不该污染游戏文件。
/// 先做词典规范化（处理 `.` / `..`），再补一次 canonicalize（处理符号链接、8.3 短名）。
/// 必须在 `create_dir_all` **之前**调用。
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

/// 归档内路径净化：拒绝绝对路径、`..`、盘符、控制字符。
fn safe_join(base: &Path, rel: &str) -> Option<PathBuf> {
    if rel.is_empty() || rel.starts_with('/') || rel.starts_with('\\') {
        return None;
    }
    if rel.as_bytes().get(1) == Some(&b':') {
        return None;
    }
    if rel.chars().any(|c| c.is_control()) {
        return None;
    }
    let mut out = base.to_path_buf();
    for seg in rel.split(['/', '\\']) {
        match seg {
            "" | "." => continue,
            ".." => return None,
            s => {
                if s.chars().any(|c| c.is_control()) {
                    return None;
                }
                out.push(s);
            }
        }
    }
    Some(out)
}

/// 大小写不敏感地找游戏目录下的单个文件（RM2K 文件名大小写不统一）。
fn find_ci(dir: &Path, name_lower: &str) -> Option<PathBuf> {
    fs::read_dir(dir).ok()?.flatten().find_map(|entry| {
        let p = entry.path();
        if p.is_file()
            && p.file_name()
                .map(|s| s.to_string_lossy().to_lowercase())
                .as_deref()
                == Some(name_lower)
        {
            Some(p)
        } else {
            None
        }
    })
}

/// 找 `Map*.lmu`，只认纯数字编号。
fn find_maps(dir: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    if let Ok(rd) = fs::read_dir(dir) {
        for entry in rd.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let name = p
                .file_name()
                .map(|s| s.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if let Some(rest) = name.strip_prefix("map").and_then(|s| s.strip_suffix(".lmu")) {
                if !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit()) {
                    found.push(p);
                }
            }
        }
    }
    found.sort();
    found
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FileKind {
    Database,
    MapTree,
    MapEvents,
}

struct GameFile {
    path: PathBuf,
    rel: String,
    kind: FileKind,
}

fn game_files(game_dir: &Path) -> Vec<GameFile> {
    let mut files = Vec::new();
    if let Some(p) = find_ci(game_dir, "rpg_rt.ldb") {
        files.push(GameFile {
            path: p,
            rel: "RPG_RT.ldb".to_string(),
            kind: FileKind::Database,
        });
    }
    if let Some(p) = find_ci(game_dir, "rpg_rt.lmt") {
        files.push(GameFile {
            path: p,
            rel: "RPG_RT.lmt".to_string(),
            kind: FileKind::MapTree,
        });
    }
    for p in find_maps(game_dir) {
        let rel = p
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        files.push(GameFile {
            path: p,
            rel,
            kind: FileKind::MapEvents,
        });
    }
    files
}

fn scan_game_file(f: &GameFile, failed: &mut Vec<String>, hits: &mut Vec<format::StringHit>) {
    let bytes = match fs::read(&f.path) {
        Ok(b) => b,
        Err(e) => {
            failed.push(format!("{}: 读取失败 {e}", f.rel));
            return;
        }
    };
    if bytes.len() < format::HEADER_LEN {
        failed.push(format!("{}: 文件过短（{} 字节）", f.rel, bytes.len()));
        return;
    }
    let start = if bytes.starts_with(b"LDB ")
        || bytes.starts_with(b"LMU ")
        || bytes.starts_with(b"LMT ")
    {
        format::HEADER_LEN
    } else {
        0
    };
    let default_field = if f.kind == FileKind::Database {
        "name"
    } else {
        "text"
    };
    format::scan(&bytes, &f.rel, start, bytes.len(), default_field, hits);
}

fn contains_bytes(haystack: &[u8], needle: &[u8]) -> bool {
    if needle.is_empty() || needle.len() > haystack.len() {
        return false;
    }
    haystack.windows(needle.len()).any(|w| w == needle)
}

fn absolute(path: &Path) -> PathBuf {
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_default().join(path)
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

    let mut evidence: Vec<String> = Vec::new();
    let exe = find_ci(&dir, "rpg_rt.exe");
    let ldb = find_ci(&dir, "rpg_rt.ldb");
    if exe.is_some() {
        evidence.push("找到 RPG_RT.exe（RM2K/2K3 运行时）".to_string());
    }
    let header = ldb.as_ref().and_then(|p| {
        let bytes = fs::read(p).ok()?;
        match format::parse_ldb_header(&bytes) {
            Ok(h) => {
                evidence.push(format!("RPG_RT.ldb 头: {}", h.raw));
                evidence.push(format!("LDB 版本 {}", h.version));
                Some(h)
            }
            Err(e) => {
                evidence.push(format!("RPG_RT.ldb 头无法识别: {e}"));
                None
            }
        }
    });
    if ldb.is_some() {
        evidence.push("找到 RPG_RT.ldb（RM2K 数据库）".to_string());
    }
    let maps = find_maps(&dir);
    if !maps.is_empty() {
        evidence.push(format!("找到 {} 个 Map*.lmu 地图事件文件", maps.len()));
    }

    let (matched, engine_id, display_name, confidence, variant, reason) =
        if exe.is_some() && ldb.is_some() {
            match header {
                Some(h) => (
                    true,
                    h.variant.engine_id().to_string(),
                    h.variant.display_name().to_string(),
                    0.95f32,
                    Some("unencrypted".to_string()),
                    None,
                ),
                None => (
                    true,
                    ENGINE_ID_FALLBACK.to_string(),
                    "RPG Maker 2000".to_string(),
                    0.75f32,
                    Some("unknown-ldb-version".to_string()),
                    Some("RPG_RT.exe + RPG_RT.ldb 齐备，但 LDB 头无法识别，版本按 RM2K 默认推断".to_string()),
                ),
            }
        } else {
            (
                false,
                ENGINE_ID_FALLBACK.to_string(),
                "RPG Maker 2000".to_string(),
                0.0f32,
                Some("unknown".to_string()),
                Some("需要同时存在 RPG_RT.exe 与 RPG_RT.ldb".to_string()),
            )
        };

    let result = sdk::ProbeResult {
        matched,
        engine_id,
        display_name,
        confidence,
        evidence,
        variant,
        reason,
    };
    serde_json::to_value(result)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化探测结果失败: {e}")))
}

// ── unpack ─────────────────────────────────────────────────────────

fn cmd_unpack<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = params
        .get("outDir")
        .and_then(|v| v.as_str())
        .map(PathBuf::from);
    let filter = params
        .get("filter")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;

    let files = game_files(&game_dir);
    if files.is_empty() {
        return Err(sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("没找到 RPG_RT.ldb / RPG_RT.lmt / Map*.lmu: {}", game_dir.display()),
        ));
    }
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
    }

    let total = files.len();
    let mut written = 0usize;
    let mut skipped: Vec<String> = Vec::new();
    let mut entries: Vec<sdk::ArchiveEntry> = Vec::new();

    for (i, f) in files.iter().enumerate() {
        if !filter.is_empty() && !f.rel.to_lowercase().contains(&filter.to_lowercase()) {
            continue;
        }
        if limit > 0 && written >= limit {
            break;
        }
        let size = fs::metadata(&f.path).map(|m| m.len()).unwrap_or(0);
        entries.push(sdk::ArchiveEntry {
            path: f.rel.clone(),
            size,
            offset: 0,
        });
        if let Some(od) = &out_dir {
            let Some(dest) = safe_join(od, &f.rel) else {
                skipped.push(format!("{}: 写出路径被拒绝", f.rel));
                continue;
            };
            if let Some(parent) = dest.parent() {
                if let Err(e) = fs::create_dir_all(parent) {
                    skipped.push(format!("{}: 建目录失败 {e}", f.rel));
                    continue;
                }
            }
            match fs::copy(&f.path, &dest) {
                Ok(_) => written += 1,
                Err(e) => skipped.push(format!("{}: 写入失败 {e}", f.rel)),
            }
        }
        if i % 25 == 0 {
            notice(out, "progress", json!({ "stage": "unpack", "done": i + 1, "total": total }));
        }
    }

    let result = sdk::UnpackResult {
        variant: "unencrypted".to_string(),
        total,
        written,
        skipped,
        entries,
    };
    serde_json::to_value(result)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化解包结果失败: {e}")))
}

// ── collect ────────────────────────────────────────────────────────

fn cmd_collect<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let mode = params
        .get("mode")
        .and_then(|v| v.as_str())
        .unwrap_or("all")
        .to_string();
    let out_dir = params
        .get("outDir")
        .and_then(|v| v.as_str())
        .map(PathBuf::from);
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let include_texts = params
        .get("includeTexts")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    if !matches!(mode.as_str(), "all" | "events" | "database") {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("未知 mode: {mode}（可选 all / events / database；RM2K 无脚本通道）"),
        ));
    }
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
    }

    let files: Vec<GameFile> = game_files(&game_dir)
        .into_iter()
        .filter(|f| {
            f.kind != FileKind::MapTree
                && match mode.as_str() {
                    "events" => true, // LDB 里有公共事件，LMU 里有地图事件
                    "database" => f.kind == FileKind::Database,
                    _ => true,
                }
        })
        .collect();
    let files_total = files.len();

    let mut failed: Vec<String> = Vec::new();
    let mut hits: Vec<format::StringHit> = Vec::new();
    let mut by_file: Vec<Value> = Vec::new();
    let mut files_parsed = 0usize;

    for (i, f) in files.iter().enumerate() {
        let before = hits.len();
        scan_game_file(f, &mut failed, &mut hits);
        files_parsed += 1;
        let got = hits.len() - before;
        if got > 0 {
            by_file.push(json!({ "file": f.rel, "count": got }));
        }
        if i % 25 == 0 {
            notice(
                out,
                "progress",
                json!({ "stage": "collect", "done": i + 1, "total": files_total, "items": hits.len() }),
            );
        }
        if limit > 0 && hits.len() >= limit {
            hits.truncate(limit);
            break;
        }
    }
    if hits.is_empty() && failed.is_empty() {
        return Err(sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("LDB/LMU 里没有可读文本: {}", game_dir.display()),
        ));
    }

    let mut by_code: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_field: BTreeMap<String, usize> = BTreeMap::new();
    let mut unique: std::collections::HashSet<&str> = std::collections::HashSet::new();
    for h in &hits {
        *by_code.entry(h.code.to_string()).or_insert(0) += 1;
        *by_field.entry(h.field.clone()).or_insert(0) += 1;
        unique.insert(h.text.as_str());
    }
    let texts: Vec<&str> = if include_texts {
        let mut seen: std::collections::HashSet<&str> = std::collections::HashSet::new();
        hits.iter()
            .map(|h| h.text.as_str())
            .filter(|t| seen.insert(t))
            .collect()
    } else {
        Vec::new()
    };

    let mut output: Option<String> = None;
    if let Some(od) = &out_dir {
        fs::create_dir_all(od).map_err(|e| {
            sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}"))
        })?;
        let p = od.join("collected.jsonl");
        let mut buf = String::new();
        for h in &hits {
            if let Ok(line) = serde_json::to_string(&json!({
                "key": h.text, "code": h.code, "field": h.field, "source": h.source,
            })) {
                buf.push_str(&line);
                buf.push('\n');
            }
        }
        fs::write(&p, buf).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写结果失败: {e}")))?;
        output = Some(p.to_string_lossy().to_string());
    }

    let mut sample: Vec<Value> = Vec::with_capacity(30);
    let shape = |h: &format::StringHit| {
        json!({ "code": h.code, "field": h.field, "text": h.text, "source": h.source })
    };
    for h in hits.iter().filter(|h| h.field == "message").take(15) {
        sample.push(shape(h));
    }
    for h in hits.iter().filter(|h| h.field != "message").take(15) {
        sample.push(shape(h));
    }

    let mut result = json!({
        "mode": mode,
        "files": files_parsed,
        "filesTotal": files_total,
        "total": hits.len(),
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

fn read_table(params: &Value) -> Result<BTreeMap<String, String>, sdk::RpcError> {
    if let Some(p) = params.get("trsPath").and_then(|v| v.as_str()) {
        let raw = fs::read(p)
            .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读翻译表失败 {p}: {e}")))?;
        let text = String::from_utf8_lossy(&raw);
        let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| {
            sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("翻译表不是合法 JSON: {e}"))
        })?;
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
    guard_out_dir(&game_dir, &out_dir)?;

    let equal_length_only = params
        .get("equalLengthOnly")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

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
    let overflow_ratio = params
        .get("overflowRatio")
        .and_then(|v| v.as_f64())
        .unwrap_or(1.8) as f32;
    let overflow_min = params
        .get("overflowMinWidth")
        .and_then(|v| v.as_u64())
        .unwrap_or(40) as usize;
    let (overflow_flagged, overflow_samples) =
        trs::long_translations(&kept, overflow_min, overflow_ratio, 10);

    let files: Vec<GameFile> = game_files(&game_dir)
        .into_iter()
        .filter(|f| f.kind != FileKind::MapTree)
        .collect();
    fs::create_dir_all(&out_dir)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;

    let mut copies: Vec<Value> = Vec::new();
    let mut restore: Vec<String> = Vec::new();
    let mut failed: Vec<String> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut touched: Vec<Value> = Vec::new();
    let mut total_replaced = 0usize;
    let mut all_wanted: Vec<String> = Vec::new();

    for f in &files {
        let bytes = match fs::read(&f.path) {
            Ok(b) => b,
            Err(e) => {
                failed.push(format!("{}: 读取失败 {e}", f.rel));
                continue;
            }
        };
        let start = if bytes.starts_with(b"LDB ") || bytes.starts_with(b"LMU ") {
            format::HEADER_LEN
        } else {
            0
        };
        let default_field = if f.kind == FileKind::Database {
            "name"
        } else {
            "text"
        };
        let mut hits = Vec::new();
        format::scan(&bytes, &f.rel, start, bytes.len(), default_field, &mut hits);
        for h in &hits {
            if kept.contains_key(&h.text) && !all_wanted.contains(&h.text) {
                all_wanted.push(h.text.clone());
            }
        }

        let rewritten = format::rewrite(&bytes, &hits, &kept, equal_length_only);
        if rewritten.stats.replaced == 0 {
            warnings.extend(rewritten.warnings);
            continue;
        }
        // 自校验：每个写入的译文字节串都应能在产物中找到，否则不落盘。
        for token in &rewritten.new_byte_tokens {
            if !contains_bytes(&rewritten.data, token) {
                return Err(sdk::RpcError::with_detail(
                    sdk::E_IO,
                    "产物自校验失败：回读找不到写入的译文字节",
                    json!({
                        "file": f.rel,
                        "texts": rewritten.new_texts.iter().take(5).collect::<Vec<_>>(),
                    }),
                ));
            }
        }

        let Some(dest) = safe_join(&out_dir, &f.rel) else {
            failed.push(format!("{}: 写出路径被拒绝", f.rel));
            continue;
        };
        if let Some(parent) = dest.parent() {
            if let Err(e) = fs::create_dir_all(parent) {
                failed.push(format!("{}: 建目录失败 {e}", f.rel));
                continue;
            }
        }
        if let Err(e) = fs::write(&dest, &rewritten.data) {
            failed.push(format!("{}: 写入失败 {e}", f.rel));
            continue;
        }
        let from = dest.canonicalize().unwrap_or_else(|_| absolute(&dest));
        copies.push(json!({ "from": from.to_string_lossy(), "to": f.rel }));
        restore.push(format!("还原 {}", f.rel));
        touched.push(json!({
            "file": f.rel,
            "replacements": rewritten.stats.replaced,
            "equalLength": rewritten.stats.equal_length,
            "lengthChanged": rewritten.stats.length_changed,
        }));
        total_replaced += rewritten.stats.replaced;
        warnings.extend(rewritten.warnings);
    }

    if copies.is_empty() {
        let hint = if all_wanted.is_empty() {
            "LDB/LMU 里没有可替换的文本，或译文 key 与取词结果不匹配".to_string()
        } else {
            format!("译文 key 命中 {} 条原文，但没有产生可写出的替换", all_wanted.len())
        };
        return Err(sdk::RpcError::with_detail(
            sdk::E_INVALID_FORMAT,
            format!("没有生成任何补丁文件：{hint}"),
            json!({ "sampleKeys": all_wanted.iter().take(20).collect::<Vec<_>>() }),
        ));
    }

    let plan = json!({
        "copy": copies,
        "ini": null,
        "restore": restore,
        "assumption": ASSUMPTION,
        "pluginId": PLUGIN_ID,
    });

    notice(
        out,
        "progress",
        json!({ "stage": "apply", "entries": kept.len(), "replacements": total_replaced }),
    );

    Ok(json!({
        "entries": kept.len(),
        "replacements": total_replaced,
        "files": touched.len(),
        "touched": touched,
        "failed": failed,
        "warnings": warnings,
        "equalLengthOnly": equal_length_only,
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

    fn rec(payload: &[u8]) -> Vec<u8> {
        let mut v = Vec::new();
        v.extend_from_slice(&(payload.len() as u32).to_le_bytes());
        v.extend_from_slice(payload);
        v
    }

    fn cmd(code: u32, body: &[u8]) -> Vec<u8> {
        let mut v = Vec::new();
        v.extend_from_slice(&code.to_le_bytes());
        v.extend_from_slice(&(body.len() as u32).to_le_bytes());
        v.extend_from_slice(body);
        v
    }

    /// 造一个最小合成 RM2K 工程：exe + LDB + 一张 LMU。
    fn make_game(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("rm2k-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("RPG_RT.exe"), b"MZfake").unwrap();

        let mut ldb = b"LDB 1.02".to_vec();
        ldb.extend(rec(&rec("アイテム".as_bytes())));
        ldb.extend(rec(&cmd(401, &rec("こんにちは".as_bytes()))));
        fs::write(dir.join("RPG_RT.ldb"), &ldb).unwrap();

        fs::write(dir.join("RPG_RT.lmt"), b"LMT 1.02").unwrap();
        let mut lmu = b"LMU 1.02".to_vec();
        lmu.extend(rec(&cmd(102, &rec("はい".as_bytes()))));
        fs::write(dir.join("Map001.lmu"), &lmu).unwrap();
        dir
    }

    fn cleanup(p: &Path) {
        let _ = fs::remove_dir_all(p);
    }

    #[test]
    fn hello_reports_manifest_info() {
        let mut sink = Vec::new();
        let req = sdk::RpcRequest {
            id: 1,
            method: "hello".into(),
            params: json!({}),
        };
        let resp = dispatch(req, &mut sink);
        let r = resp.result.unwrap();
        assert_eq!(r["pluginId"], "rm2k");
        assert_eq!(r["apiVersion"], sdk::API_VERSION);
        assert_eq!(r["capabilities"].as_array().unwrap().len(), 4);
    }

    #[test]
    fn probe_detects_2k_from_ldb_header() {
        let game = make_game("probe-2k");
        let v = cmd_probe(&json!({ "gameDir": game.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["engineId"], "rpgmaker-2k");
        assert_eq!(v["displayName"], "RPG Maker 2000");
        assert_eq!(v["variant"], "unencrypted");
        assert!(v["evidence"].as_array().unwrap().iter().any(|e| e.as_str().unwrap().contains("LDB 1.02")));
        cleanup(&game);
    }

    #[test]
    fn probe_detects_2k3_from_ldb_header() {
        let game = make_game("probe-2k3");
        let mut ldb = b"LDB 1.10".to_vec();
        ldb.extend(rec(&rec("アイテム".as_bytes())));
        fs::write(game.join("RPG_RT.ldb"), &ldb).unwrap();
        let v = cmd_probe(&json!({ "gameDir": game.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["engineId"], "rpgmaker-2k3");
        assert_eq!(v["displayName"], "RPG Maker 2003");
        cleanup(&game);
    }

    #[test]
    fn probe_rejects_empty_dir() {
        let game = std::env::temp_dir().join(format!("rm2k-probe-empty-{}", std::process::id()));
        let _ = fs::remove_dir_all(&game);
        fs::create_dir_all(&game).unwrap();
        let v = cmd_probe(&json!({ "gameDir": game.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], false);
        assert_eq!(v["variant"], "unknown");
        assert_eq!(v["confidence"], 0.0);
        cleanup(&game);
    }

    #[test]
    fn probe_reports_unknown_ldb_version_without_false_negative() {
        let game = make_game("probe-unknown");
        fs::write(game.join("RPG_RT.ldb"), b"garbage!").unwrap();
        let v = cmd_probe(&json!({ "gameDir": game.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], true, "引擎确认与版本识别是两件事");
        assert_eq!(v["variant"], "unknown-ldb-version");
        assert!(v["reason"].as_str().unwrap().contains("LDB 头无法识别"));
        cleanup(&game);
    }

    #[test]
    fn guard_out_dir_rejects_inside_game_dir() {
        let game = make_game("guard");
        assert!(guard_out_dir(&game, &game.join("out")).is_err());
        let outside = std::env::temp_dir().join(format!("rm2k-guard-ok-{}", std::process::id()));
        assert!(guard_out_dir(&game, &outside).is_ok());
        cleanup(&game);
    }

    #[test]
    fn safe_join_rejects_traversal_and_absolute_paths() {
        let base = PathBuf::from("/tmp/out");
        assert!(safe_join(&base, "Map001.lmu").is_some());
        assert!(safe_join(&base, "../Map001.lmu").is_none());
        assert!(safe_join(&base, "/abs/Map001.lmu").is_none());
        assert!(safe_join(&base, "C:/Map001.lmu").is_none());
        assert!(safe_join(&base, "a/../b.lmu").is_none());
    }

    #[test]
    fn unpack_lists_data_files_and_copies_when_requested() {
        let game = make_game("unpack");
        let out = std::env::temp_dir().join(format!("rm2k-unpack-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&out);

        let mut sink = Vec::new();
        let listed = cmd_unpack(&json!({ "gameDir": game.to_string_lossy() }), &mut sink).unwrap();
        assert_eq!(listed["total"], 3);
        assert_eq!(listed["written"], 0);

        let copied = cmd_unpack(
            &json!({ "gameDir": game.to_string_lossy(), "outDir": out.to_string_lossy() }),
            &mut sink,
        )
        .unwrap();
        assert_eq!(copied["written"], 3);
        assert!(out.join("RPG_RT.ldb").is_file());
        assert!(out.join("Map001.lmu").is_file());
        cleanup(&game);
        cleanup(&out);
    }

    #[test]
    fn collect_returns_vxace_shape_and_extracts_texts() {
        let game = make_game("collect");
        let out = std::env::temp_dir().join(format!("rm2k-collect-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&out);
        let mut sink = Vec::new();
        let v = cmd_collect(
            &json!({
                "gameDir": game.to_string_lossy(),
                "outDir": out.to_string_lossy(),
                "includeTexts": true,
            }),
            &mut sink,
        )
        .unwrap();
        for key in ["mode", "files", "total", "unique", "byField", "byFile", "output", "failed", "sample", "texts"] {
            assert!(v.get(key).is_some(), "缺少字段 {key}");
        }
        assert_eq!(v["total"], 3);
        assert_eq!(v["byField"]["message"], 1);
        assert_eq!(v["byField"]["choice"], 1);
        assert_eq!(v["byField"]["name"], 1);
        let texts = v["texts"].as_array().unwrap();
        assert!(texts.iter().any(|t| t.as_str() == Some("こんにちは")));
        assert!(texts.iter().any(|t| t.as_str() == Some("はい")));
        assert!(out.join("collected.jsonl").is_file());
        cleanup(&game);
        cleanup(&out);
    }

    #[test]
    fn apply_plan_structure_is_host_consumable() {
        let game = make_game("apply");
        let out = std::env::temp_dir().join(format!("rm2k-apply-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&out);
        let mut sink = Vec::new();
        let v = cmd_apply(
            &json!({
                "gameDir": game.to_string_lossy(),
                "outDir": out.to_string_lossy(),
                "entries": { "こんにちは": "你好世界", "はい": "是的" },
            }),
            &mut sink,
        )
        .unwrap();

        let plan = &v["plan"];
        assert_eq!(plan["pluginId"], "rm2k");
        assert_eq!(plan["copy"].as_array().unwrap().len(), 2);
        assert_eq!(plan["restore"].as_array().unwrap().len(), 2);
        assert!(plan["assumption"].as_str().unwrap().contains("未真机验证"));
        for copy in plan["copy"].as_array().unwrap() {
            let from = PathBuf::from(copy["from"].as_str().unwrap());
            assert!(from.is_absolute(), "from 必须是绝对路径");
            assert!(from.starts_with(&out.canonicalize().unwrap()), "from 必须位于 outDir 下");
            assert!(from.is_file());
            let to = copy["to"].as_str().unwrap();
            assert!(["RPG_RT.ldb", "Map001.lmu"].contains(&to), "to 必须是游戏相对路径");
            assert!(!to.starts_with('/') && !to.contains(".."));
        }
        assert_eq!(v["entries"], 2);
        assert_eq!(v["filter"]["kept"], 2);
        assert_eq!(v["replacements"], 2);
        let patched = fs::read(out.join("RPG_RT.ldb")).unwrap();
        assert!(contains_bytes(&patched, "你好世界".as_bytes()));
        assert!(!contains_bytes(&patched, "こんにちは".as_bytes()));
        cleanup(&game);
        cleanup(&out);
    }

    #[test]
    fn apply_equal_length_only_mode_skips_changed_length() {
        let game = make_game("apply-equal");
        let out = std::env::temp_dir().join(format!("rm2k-apply-equal-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&out);
        let mut sink = Vec::new();
        let v = cmd_apply(
            &json!({
                "gameDir": game.to_string_lossy(),
                "outDir": out.to_string_lossy(),
                "equalLengthOnly": true,
                "entries": { "こんにちは": "你好世界", "はい": "是的" },
            }),
            &mut sink,
        )
        .unwrap();
        // LDB 里变长的那条被跳过；LMU 里「はい」(6B) → 「是的」(6B) 等长可写。
        assert_eq!(v["equalLengthOnly"], true);
        assert_eq!(v["replacements"], 1);
        assert!(v["warnings"].as_array().unwrap().iter().any(|w| w.as_str().unwrap().contains("等长替换模式")));
        assert!(v["plan"]["copy"].as_array().unwrap().iter().any(|c| c["to"] == "Map001.lmu"));
        assert!(!v["plan"]["copy"].as_array().unwrap().iter().any(|c| c["to"] == "RPG_RT.ldb"));
        cleanup(&game);
        cleanup(&out);
    }

    #[test]
    fn apply_rejects_empty_translation_table() {
        let game = make_game("apply-empty");
        let out = std::env::temp_dir().join(format!("rm2k-apply-empty-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&out);
        let mut sink = Vec::new();
        let err = cmd_apply(
            &json!({
                "gameDir": game.to_string_lossy(),
                "outDir": out.to_string_lossy(),
                "entries": { "a": "a", "b": "" },
            }),
            &mut sink,
        )
        .unwrap_err();
        assert_eq!(err.code, sdk::E_BAD_PARAMS);
        cleanup(&game);
        cleanup(&out);
    }

    #[test]
    fn dispatch_unknown_method_uses_sdk_code() {
        let req = sdk::RpcRequest {
            id: 7,
            method: "nope".into(),
            params: json!({}),
        };
        let mut sink = Vec::new();
        let resp = dispatch(req, &mut sink);
        assert_eq!(resp.error.unwrap().code, sdk::E_UNKNOWN_METHOD);
    }
}

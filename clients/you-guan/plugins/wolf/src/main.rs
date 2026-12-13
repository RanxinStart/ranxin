//! YouGuan 引擎插件：Wolf RPG Editor（Woditor）
//!
//! 能力：
//! - `probe`   识别 Data.wolf / Data/ 下的 .sn/.txt/.wolf / wolf.ini
//! - `unpack`  Data.wolf 按公开资料识别为 DXArchive，缺密钥时明确 UNSUPPORTED_VARIANT；
//!             随后列出 Data/ 下文本文件，可复制到 outDir（只写 outDir，不碰游戏目录）
//! - `collect` 从 .sn/.txt 取日文正文行，控制符原样保留，只读取词
//! - `apply`   生成替换后的文本文件到 outDir，**只产出补丁**，安装/还原由宿主执行
//!
//! 【按公开格式规范实现，无真实样本，未真机验证】
//! - MTool 逆向结论：wolfHook.dll 拦截 CreateFileW 读 Data/ 目录，脚本从 Data/ 读取；
//!   Wolf 脚本常见 `.sn` / `.txt`，另有 `Data/CommonEvent.wolf` 等。
//! - Data.wolf 按公开资料是 DXArchive（每游戏口令派生密钥，v8 另含 Huffman+LZ），
//!   缺密钥不能正确还原，故 `archive::open` 返回 UNSUPPORTED_VARIANT 而不猜测字节。
//! - Shift-JIS / UTF-8 解码、逐行日文取词、控制符保留、同相对路径覆盖补丁方案
//!   均按格式规范实现，未在本机真实 Wolf 样本上验证。
//! - 单测使用手工构造的合成夹具，不冒充真实样本验证。

mod archive;
mod script;
mod trs;

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use youguan_plugin_sdk as sdk;

const PLUGIN_ID: &str = "wolf";
const ENGINE_ID: &str = "wolf-rpg";
const DISPLAY_NAME: &str = "Wolf RPG Editor";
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

/// 把游戏相对路径安全地拼到工作目录下：拒绝绝对路径与 `..` 逃逸。
fn safe_join(base: &Path, rel: &str) -> Option<PathBuf> {
    let norm = rel.replace('\\', "/");
    if norm.starts_with('/') {
        return None;
    }
    let mut parts: Vec<&str> = Vec::new();
    for seg in norm.split('/') {
        match seg {
            "" | "." => {}
            ".." => return None,
            _ => parts.push(seg),
        }
    }
    if parts.is_empty() {
        return None;
    }
    let joined = parts.iter().fold(base.to_path_buf(), |mut p, s| { p.push(s); p });
    if !abs_path(&joined).starts_with(&abs_path(base)) {
        return None;
    }
    Some(joined)
}

fn human_size(n: u64) -> String {
    let k = 1024f64;
    let n = n as f64;
    if n >= k * k * k { format!("{:.1} GB", n / (k * k * k)) }
    else if n >= k * k { format!("{:.1} MB", n / (k * k)) }
    else if n >= k { format!("{:.1} KB", n / k) }
    else { format!("{n} B") }
}

/// 根目录候选：优先 Data.wolf，其次 Data1.wolf / Data2.wolf …（按名排序取第一个）。
fn find_data_wolf(dir: &Path) -> Option<PathBuf> {
    let primary = dir.join("Data.wolf");
    if primary.is_file() {
        return Some(primary);
    }
    let mut found: Vec<PathBuf> = fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file())
        .filter(|p| {
            let name = p.file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
            name.starts_with("data") && name.ends_with(".wolf")
        })
        .collect();
    found.sort();
    found.into_iter().next()
}

/// 递归列出文本文件。`include_wolf=true` 时把 Data/ 下的 .wolf 也算进来（解包清单用）。
fn walk_files(dir: &Path, include_wolf: bool) -> Vec<PathBuf> {
    fn go(dir: &Path, include_wolf: bool, out: &mut Vec<PathBuf>) {
        let rd = match fs::read_dir(dir) {
            Ok(r) => r,
            Err(_) => return,
        };
        for item in rd.flatten() {
            let p = item.path();
            if p.is_dir() {
                let name = p.file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
                if matches!(name.as_str(), "savedata" | "save" | "target" | ".git") {
                    continue;
                }
                go(&p, include_wolf, out);
            } else if p.is_file() {
                let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
                if ext == "sn" || ext == "txt" || (include_wolf && ext == "wolf") {
                    out.push(p);
                }
            }
        }
    }
    let mut out = Vec::new();
    go(dir, include_wolf, &mut out);
    out.sort();
    out
}

fn count_data_files(dir: &Path) -> (usize, usize, usize) {
    let (mut sn, mut txt, mut wolf) = (0usize, 0usize, 0usize);
    if let Ok(rd) = fs::read_dir(dir) {
        for item in rd.flatten() {
            let p = item.path();
            if !p.is_file() {
                continue;
            }
            let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            match ext.as_str() {
                "sn" => sn += 1,
                "txt" => txt += 1,
                "wolf" => wolf += 1,
                _ => {}
            }
        }
    }
    (sn, txt, wolf)
}

// ── probe ──────────────────────────────────────────────────────────

fn cmd_probe(params: &Value) -> Result<Value, sdk::RpcError> {
    let dir = PathBuf::from(param_str(params, "gameDir")?);
    if !dir.is_dir() {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("gameDir 不是目录: {}", dir.display())));
    }

    let mut evidence: Vec<String> = Vec::new();
    let mut matched = false;
    let mut confidence = 0.0f32;
    let mut variant: Option<String> = None;
    let mut reason: Option<String> = None;

    if let Some(p) = find_data_wolf(&dir) {
        let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        let size = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
        evidence.push(format!("找到 {name}（{}）", human_size(size)));
        match archive::inspect(&p) {
            Ok(archive::Kind::Dxa { version, .. }) => {
                evidence.push(format!("{name} 头为 DXArchive v{version}（Wolf RPG Editor 常见归档）"));
                evidence.push("DXArchive 文件名表需每游戏口令解密，本插件未做解密解析".to_string());
                matched = true;
                confidence = 0.95;
                variant = Some(format!("dxa-v{version}"));
            }
            Ok(archive::Kind::Unknown { magic }) => {
                evidence.push(format!("{name} 头未识别（magic: {magic}）"));
                matched = true;
                confidence = 0.85;
                variant = Some("data-wolf-unknown".to_string());
                reason = Some("Data.wolf 存在但格式未识别；unpack 将返回 UNSUPPORTED_VARIANT 并回落到 Data/ 松散文件".to_string());
            }
            Err(e) => evidence.push(format!("{name} 读取失败: {}", e.message)),
        }
    }

    if dir.join("wolf.ini").is_file() {
        evidence.push("存在 wolf.ini（Wolf RPG Editor 配置）".to_string());
        matched = true;
        if confidence < 0.6 { confidence = 0.6; }
        if variant.is_none() { variant = Some("wolf-ini".to_string()); }
    }

    // 其它引擎的强特征优先：RGSS（Game.ini + .rgss3a / Scripts=）、MV/MZ（www/index.html）、
    // Ren'Py（game/*.rpy）都不是 Wolf。Data/ 目录本身是这些引擎共有的，不能作为独立证据。
    let foreign = [
        dir.join("Game.rgss3a"), dir.join("Game.rgss2a"), dir.join("Game.rgssad"),
        dir.join("www").join("index.html"), dir.join("index.html"),
        dir.join("game"),
    ];
    let rgss_ini = dir.join("Game.ini").is_file()
        && fs::read_to_string(dir.join("Game.ini")).unwrap_or_default().contains("Scripts=");
    let (_, _, wolf_files) = count_data_files(&dir.join("Data"));
    if (foreign.iter().any(|p| p.exists()) || rgss_ini) && wolf_files == 0 {
        evidence.push("发现其它引擎的强特征（RGSS / MV / Ren'Py），让位".to_string());
        matched = false;
        confidence = 0.0;
        variant = None;
    }

    let data_dir = dir.join("Data");
    if data_dir.is_dir() {
        let (sn, txt, wolves) = count_data_files(&data_dir);
        evidence.push(format!("Data/ 目录存在：{sn} 个 .sn、{txt} 个 .txt、{wolves} 个 .wolf"));
        // 上面的让位判断已经排除了「其它引擎 + 无 .wolf」；到这里 .wolf 文件就是强证据。
        if sn + txt + wolves > 0 {
            // 让位判断已排除「其它引擎 + 无 .wolf」，这里任何一类文件都算 Wolf 证据
            matched = true;
            if confidence < 0.8 { confidence = 0.8; }
            if variant.is_none() { variant = Some("loose-data-dir".to_string()); }
        }
    } else {
        evidence.push("没有 Data/ 目录".to_string());
    }

    if !matched {
        reason = Some("既没有 Data.wolf / wolf.ini，Data/ 下也没有 .sn/.txt/.wolf 脚本".to_string());
    }
    if variant.is_none() {
        variant = Some("unknown".to_string());
    }

    let result = sdk::ProbeResult {
        matched,
        engine_id: ENGINE_ID.to_string(),
        display_name: DISPLAY_NAME.to_string(),
        confidence,
        evidence,
        variant,
        reason,
    };
    serde_json::to_value(result).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化探测结果失败: {e}")))
}

// ── unpack ─────────────────────────────────────────────────────────

fn cmd_unpack<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let filter = params.get("filter").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;

    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
    }

    let mut skipped: Vec<String> = Vec::new();
    let mut catalog: Vec<sdk::ArchiveEntry> = Vec::new();
    let mut variant = "loose-data-dir".to_string();

    if let Some(archive_path) = find_data_wolf(&game_dir) {
        let name = archive_path.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        match archive::open(&archive_path) {
            Ok(mut entries) => {
                variant = "dxa-archive".to_string();
                catalog.append(&mut entries);
            }
            Err(e) => {
                // 引擎已识别，但归档形态能力不足 —— 明确记录错误码，回落到松散文件。
                skipped.push(format!("{name}: {} — {}", e.code, e.message));
                if let Some(d) = &e.detail {
                    skipped.push(format!("{name} detail: {d}"));
                }
            }
        }
    }

    let mut written = 0usize;
    for p in walk_files(&game_dir.join("Data"), true) {
        let rel = p.strip_prefix(&game_dir).unwrap_or(&p).to_string_lossy().replace('\\', "/");
        if !filter.is_empty() && !rel.to_lowercase().contains(&filter.to_lowercase()) {
            continue;
        }
        if limit > 0 && catalog.len() >= limit {
            break;
        }
        let size = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
        catalog.push(sdk::ArchiveEntry { path: rel.clone(), size, offset: 0 });

        if let Some(od) = &out_dir {
            match fs::read(&p) {
                Ok(bytes) => {
                    let Some(dest) = safe_join(od, &rel) else {
                        skipped.push(format!("{rel}: 写出路径被拒绝"));
                        continue;
                    };
                    if let Some(parent) = dest.parent() {
                        if let Err(e) = fs::create_dir_all(parent) {
                            skipped.push(format!("{rel}: 建目录失败 {e}"));
                            continue;
                        }
                    }
                    match fs::write(&dest, &bytes) {
                        Ok(_) => written += 1,
                        Err(e) => skipped.push(format!("{rel}: 写入失败 {e}")),
                    }
                }
                Err(e) => skipped.push(format!("{rel}: 读取失败 {e}")),
            }
        }
    }

    let total = catalog.len();
    notice(out, "progress", json!({ "stage": "unpack", "done": total, "total": total }));
    let result = sdk::UnpackResult { variant, total, written, skipped, entries: catalog };
    serde_json::to_value(result).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化解包结果失败: {e}")))
}

// ── collect ────────────────────────────────────────────────────────

struct Source {
    /// 展示用路径（outDir 解包出来的文件带 `目录名!` 前缀）
    label: String,
    /// 写出落点：游戏目录相对路径（正斜杠）
    rel: String,
    bytes: Vec<u8>,
}

fn collect_sources(game_dir: &Path, out_dir: Option<&Path>, failed: &mut Vec<String>) -> Vec<Source> {
    let mut out = Vec::new();

    for p in walk_files(&game_dir.join("Data"), false) {
        let rel = p.strip_prefix(game_dir).unwrap_or(&p).to_string_lossy().replace('\\', "/");
        match fs::read(&p) {
            Ok(bytes) => out.push(Source { label: rel.clone(), rel, bytes }),
            Err(e) => failed.push(format!("{rel}: 读取失败 {e}")),
        }
    }

    // 已解包到 outDir 的 .sn/.txt 也算取词来源（供 Data.wolf 外部解包后的工作流）
    if let Some(od) = out_dir {
        let tag = od.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "outDir".to_string());
        for p in walk_files(od, false) {
            let rel = p.strip_prefix(od).unwrap_or(&p).to_string_lossy().replace('\\', "/");
            if out.iter().any(|s| s.rel == rel) {
                continue;
            }
            match fs::read(&p) {
                Ok(bytes) => out.push(Source { label: format!("{tag}!{rel}"), rel, bytes }),
                Err(e) => failed.push(format!("{tag}!{rel}: 读取失败 {e}")),
            }
        }
    }

    out.sort_by(|a, b| a.rel.cmp(&b.rel));
    out
}

fn ext_of(rel: &str) -> &str {
    rel.rsplit('.').next().unwrap_or("")
}

fn cmd_collect<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let mode = params.get("mode").and_then(|v| v.as_str()).unwrap_or("all").to_string();
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let include_texts = params.get("includeTexts").and_then(|v| v.as_bool()).unwrap_or(false);

    let want_sn = matches!(mode.as_str(), "all" | "scripts" | "sn");
    let want_txt = matches!(mode.as_str(), "all" | "scripts" | "txt");
    if !want_sn && !want_txt {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("未知 mode: {mode}（可选 all / sn / txt）")));
    }
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
    }

    let mut failed: Vec<String> = Vec::new();
    let sources: Vec<Source> = collect_sources(&game_dir, out_dir.as_deref(), &mut failed)
        .into_iter()
        .filter(|s| match ext_of(&s.rel) {
            "sn" => want_sn,
            "txt" => want_txt,
            _ => false,
        })
        .collect();
    let files_total = sources.len();

    let mut items: Vec<script::TextItem> = Vec::new();
    let mut by_file: Vec<Value> = Vec::new();
    let mut files_parsed = 0usize;
    for (i, s) in sources.iter().enumerate() {
        let before = items.len();
        let decoded = script::decode(&s.bytes);
        items.extend(script::extract_items(&decoded.text, &s.label));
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
        *by_code.entry(it.code.clone()).or_insert(0) += 1;
        *by_field.entry(it.field.clone()).or_insert(0) += 1;
        unique.insert(it.key.as_str());
    }
    let texts: Vec<&str> = if include_texts {
        let mut seen: HashSet<&str> = HashSet::new();
        items.iter().map(|it| it.key.as_str()).filter(|t| seen.insert(t)).collect()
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
                "key": it.key,
                "code": it.code,
                "field": it.field,
                "source": it.source,
            })) {
                buf.push_str(&line);
                buf.push('\n');
            }
        }
        fs::write(&p, buf).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写结果失败: {e}")))?;
        output = Some(p.to_string_lossy().to_string());
    }

    let sample: Vec<Value> = items.iter().take(30).map(|it| {
        json!({ "code": it.code, "field": it.field, "text": it.key, "source": it.source, "line": it.line })
    }).collect();
    let mode_name = match mode.as_str() {
        "sn" => "sn", "txt" => "txt", _ => "all",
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

fn cmd_apply<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = PathBuf::from(param_str(params, "outDir")?);
    guard_out_dir(&game_dir, &out_dir)?;

    let table: BTreeMap<String, String> = if let Some(p) = params.get("trsPath").and_then(|v| v.as_str()) {
        let raw = fs::read(p).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读翻译表失败 {p}: {e}")))?;
        let text = String::from_utf8_lossy(&raw);
        let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))
            .map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("翻译表不是合法 JSON: {e}")))?;
        trs::from_flat_json(&v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))?
    } else if let Some(v) = params.get("entries") {
        trs::from_flat_json(v).map_err(|e| sdk::RpcError::new(sdk::E_BAD_PARAMS, e))?
    } else {
        return Err(sdk::RpcError::new(sdk::E_BAD_PARAMS, "缺少翻译表：给 trsPath（JSON 文件）或 entries（{\"原文\":\"译文\"}）"));
    };

    let (kept, stats) = trs::filter(table);
    if kept.is_empty() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("过滤后翻译表为空（输入 {}，空值 {}，与原文相同 {}，乱码 {}，超长 {}）",
                stats.input, stats.empty_value, stats.identical, stats.garbled, stats.too_long),
        ));
    }
    let overflow_ratio = params.get("overflowRatio").and_then(|v| v.as_f64()).unwrap_or(1.8) as f32;
    let overflow_min = params.get("overflowMinWidth").and_then(|v| v.as_u64()).unwrap_or(40) as usize;
    let (overflow_flagged, overflow_samples) = trs::long_translations(&kept, overflow_min, overflow_ratio, 10);

    let mut failed: Vec<String> = Vec::new();
    let sources = collect_sources(&game_dir, Some(&out_dir), &mut failed);
    fs::create_dir_all(&out_dir).map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;

    let mut copies: Vec<Value> = Vec::new();
    let mut restore: Vec<String> = Vec::new();
    let mut touched: Vec<Value> = Vec::new();
    let mut total_replaced = 0usize;

    for s in &sources {
        let mut decoded = script::decode(&s.bytes);
        let (new_text, n) = script::apply_to_text(&decoded.text, &kept);
        if n == 0 {
            continue;
        }
        decoded.text = new_text;
        let bytes = match script::encode(&decoded) {
            Some(b) => b,
            None => script::encode_utf8_bom(&decoded.text), // 译文含 Shift-JIS 无法表示的字符时改 UTF-8 BOM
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
        let from = dest.canonicalize().unwrap_or_else(|_| abs_path(&dest));
        copies.push(json!({ "from": from.to_string_lossy(), "to": s.rel }));
        restore.push(format!("删除覆盖脚本 {}", s.rel));
        total_replaced += n;
        touched.push(json!({ "file": s.rel, "replacements": n }));
    }

    if copies.is_empty() {
        return Err(sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("没有找到可改写的 .sn/.txt 正文（脚本源 {} 个）。若脚本仍在 Data.wolf 归档内，请先用外部工具解包到 Data/ 目录；归档解析见 UNSUPPORTED_VARIANT。", sources.len()),
        ));
    }

    let plan = json!({
        "copy": copies,
        "ini": null,
        "restore": restore,
        "assumption": "按 MTool 逆向结论 wolfHook.dll 拦截 CreateFileW 读 Data/ 目录，推断 Wolf RPG 按 Data/ 下同相对路径读取脚本。本补丁把改写后的 .sn/.txt 写到 outDir 的同相对路径，期望宿主安装时覆盖 Data/ 下原文；未在本机真实 Wolf 样本上验证运行时覆盖行为。若游戏启用 Data.wolf 归档，松散文件可能被忽略（归档解析见 UNSUPPORTED_VARIANT）。",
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

    fn tmp(label: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("wolf-main-{}-{}", std::process::id(), label));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn probe_matches_data_wolf() {
        let game = tmp("probe-wolf");
        fs::write(game.join("Data.wolf"), [b'D', b'X', 0x08, 0x00]).unwrap();
        let v = cmd_probe(&json!({ "gameDir": game.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["engineId"], "wolf-rpg");
        assert_eq!(v["displayName"], "Wolf RPG Editor");
        assert_eq!(v["variant"], "dxa-v8");
        assert!(v["evidence"].as_array().unwrap().iter().any(|e| e.as_str().unwrap().contains("DXArchive")));
        let _ = fs::remove_dir_all(&game);
    }

    #[test]
    fn probe_matches_loose_scripts_and_ini() {
        let game = tmp("probe-loose");
        fs::create_dir_all(game.join("Data")).unwrap();
        fs::write(game.join("Data").join("CommonEvent.sn"), "こんにちは").unwrap();
        fs::write(game.join("wolf.ini"), "").unwrap();
        let v = cmd_probe(&json!({ "gameDir": game.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], true);
        assert_eq!(v["variant"], "wolf-ini"); // wolf.ini 先命中，优先级高于松散目录
        assert!(v["confidence"].as_f64().unwrap() >= 0.8);
        let _ = fs::remove_dir_all(&game);
    }

    #[test]
    fn probe_rejects_empty_dir() {
        let game = tmp("probe-empty");
        let v = cmd_probe(&json!({ "gameDir": game.to_string_lossy() })).unwrap();
        assert_eq!(v["matched"], false);
        assert_eq!(v["variant"], "unknown");
        assert!(v["reason"].as_str().unwrap().contains("Data.wolf"));
        let _ = fs::remove_dir_all(&game);
    }

    #[test]
    fn guard_out_dir_rejects_inside_game_dir() {
        let game = tmp("guard");
        assert!(guard_out_dir(&game, &game.join("work")).is_err());
        assert!(guard_out_dir(&game, &game).is_err());
        let _ = fs::remove_dir_all(&game);
    }

    #[test]
    fn unpack_lists_and_copies_loose_data_files() {
        let game = tmp("unpack-game");
        let out = tmp("unpack-out");
        fs::create_dir_all(game.join("Data")).unwrap();
        fs::write(game.join("Data").join("a.sn"), "こんにちは").unwrap();
        fs::write(game.join("Data").join("b.txt"), "世界").unwrap();
        let mut sink = Vec::new();
        let v = cmd_unpack(&json!({
            "gameDir": game.to_string_lossy(),
            "outDir": out.to_string_lossy(),
        }), &mut sink).unwrap();
        assert_eq!(v["variant"], "loose-data-dir");
        assert_eq!(v["total"], 2);
        assert_eq!(v["written"], 2);
        assert_eq!(v["entries"][0]["path"], "Data/a.sn");
        assert!(out.join("Data").join("a.sn").is_file());
        let _ = fs::remove_dir_all(&game);
        let _ = fs::remove_dir_all(&out);
    }

    #[test]
    fn unpack_reports_unsupported_variant_for_data_wolf() {
        let game = tmp("unpack-dxa");
        let out = tmp("unpack-dxa-out");
        fs::write(game.join("Data.wolf"), [b'D', b'X', 0x08, 0x00]).unwrap();
        let mut sink = Vec::new();
        let v = cmd_unpack(&json!({
            "gameDir": game.to_string_lossy(),
            "outDir": out.to_string_lossy(),
        }), &mut sink).unwrap();
        let skipped = v["skipped"].as_array().unwrap();
        assert!(skipped.iter().any(|s| s.as_str().unwrap().contains(sdk::E_UNSUPPORTED_VARIANT)));
        let _ = fs::remove_dir_all(&game);
        let _ = fs::remove_dir_all(&out);
    }

    #[test]
    fn collect_extracts_japanese_lines_and_stats() {
        let game = tmp("collect");
        fs::create_dir_all(game.join("Data")).unwrap();
        fs::write(game.join("Data").join("test.sn"),
            "\\n「こんにちは」\\\\\n; 注释\nhello\n「こんにちは」").unwrap();
        let mut sink = Vec::new();
        let v = cmd_collect(&json!({
            "gameDir": game.to_string_lossy(),
            "includeTexts": true,
        }), &mut sink).unwrap();
        assert_eq!(v["mode"], "all");
        assert_eq!(v["total"], 2);
        assert_eq!(v["unique"], 2);
        assert_eq!(v["byField"]["line"], 2);
        assert_eq!(v["texts"][0], "\\n「こんにちは」\\\\");
        let _ = fs::remove_dir_all(&game);
    }

    #[test]
    fn apply_plan_structure_is_host_consumable() {
        let game = tmp("apply-game");
        let out = tmp("apply-out");
        fs::create_dir_all(game.join("Data")).unwrap();
        fs::write(game.join("Data").join("test.sn"), "\\n「こんにちは」\\\\").unwrap();

        let mut sink = Vec::new();
        let v = cmd_apply(&json!({
            "gameDir": game.to_string_lossy(),
            "outDir": out.to_string_lossy(),
            "entries": { "こんにちは": "你好" },
        }), &mut sink).unwrap();
        let plan = &v["plan"];
        assert_eq!(plan["pluginId"], "wolf");
        assert!(plan["ini"].is_null());
        assert_eq!(plan["copy"].as_array().unwrap().len(), 1);
        let copy = &plan["copy"][0];
        assert_eq!(copy["to"], "Data/test.sn");
        let from = PathBuf::from(copy["from"].as_str().unwrap());
        assert!(from.is_absolute());
        assert!(from.starts_with(&out.canonicalize().unwrap()), "from 必须位于 outDir 下");
        assert!(from.is_file());
        assert!(plan["assumption"].as_str().unwrap().contains("未在本机真实 Wolf 样本上验证"));
        assert_eq!(v["entries"], 1);
        assert_eq!(v["replacements"], 1);
        assert_eq!(plan["restore"].as_array().unwrap().len(), 1);
        let patched = fs::read(&from).unwrap();
        let text = String::from_utf8_lossy(&patched);
        assert!(text.contains("你好"));
        assert!(text.contains("\\n") && text.contains("\\\\"), "控制符必须原样保留");
        let _ = fs::remove_dir_all(&game);
        let _ = fs::remove_dir_all(&out);
    }

    #[test]
    fn apply_rejects_empty_translation_table() {
        let game = tmp("apply-empty");
        let out = tmp("apply-empty-out");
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

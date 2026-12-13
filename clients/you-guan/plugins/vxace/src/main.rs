//! YouGuan 引擎插件：RPG Maker VX Ace / VX（RGSS）
//!
//! 能力：
//! - `probe`   识别游戏目录是否为 RGSS 引擎，并报告归档形态
//! - `unpack`  解包 RGSSAD 归档到宿主指定的工作目录（只写 outDir，绝不写游戏目录）
//! - `collect` 取词：解码 `.rvdata2`（Ruby Marshal 4.8）抽事件正文与数据表，**全程只读**
//! - `apply`   生成补丁工件：`Cirno.rvdata2`（原脚本 + 翻译加载器）与 `Cirno.trs.txt`
//!
//! `apply` 只**产出字节**，不写游戏目录 —— 落盘、备份、改 `Game.ini` 都是宿主的事。
//! 这条边界是刻意的：插件可以被替换/降级，还原保证不能依赖插件。

mod marshal;
mod rgssad;
mod rvdata;
mod scripts;
mod trs;

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, BufRead, Read, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use youguan_plugin_sdk as sdk;

const PLUGIN_ID: &str = "vxace";
const ENGINE_ID: &str = "rpgmaker-vxace";
const VERSION: &str = env!("CARGO_PKG_VERSION");
const CAPABILITIES: [&str; 5] = ["probe", "unpack", "collect", "apply", "bridge"];
/// 单个 .rvdata2 解出的条目上限，防御异常数据
const MAX_ITEMS_PER_FILE: usize = 500_000;
/// 数据表文件（不含扩展名）。只认这些，不靠目录遍历猜
const DB_TABLES: [&str; 12] = [
    "Actors",
    "Classes",
    "Skills",
    "Items",
    "Weapons",
    "Armors",
    "Enemies",
    "States",
    "Troops",
    "CommonEvents",
    "MapInfos",
    "System",
];
/// 默认**不改**字体，只给一个建议值供 UI 一键填写。
///
/// 实测 `006_BattleManager.rb` 里游戏自己设了 `Font.default_name = ["MINGLAN"]`
/// 与 `Font.default_size = 18`。覆盖它等于把汉化组调好的观感改掉 —— 而"缺字形"
/// 问题只出现在「日文原版 + 自己翻中文」这个场景里。
/// 所以：用户不显式要求，就一个字节都不动。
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
        "bridge" => cmd_bridge(&req.params),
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

/// 在游戏目录里找第一个 RGSSAD 归档，优先级：rgss3a > rgss2a > rgssad
fn find_archive(dir: &Path) -> Option<PathBuf> {
    let mut found: Vec<(u8, PathBuf)> = Vec::new();
    let rd = fs::read_dir(dir).ok()?;
    for item in rd.flatten() {
        let p = item.path();
        if !p.is_file() {
            continue;
        }
        let ext = p
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        let rank = match ext.as_str() {
            "rgss3a" => 0,
            "rgss2a" => 1,
            "rgssad" => 2,
            _ => continue,
        };
        found.push((rank, p));
    }
    found.sort_by_key(|(r, _)| *r);
    found.into_iter().next().map(|(_, p)| p)
}

/// 读 Game.ini 里的 [Game] 段字段
fn read_game_ini(dir: &Path) -> Option<String> {
    let p = dir.join("Game.ini");
    let bytes = fs::read(&p).ok()?;
    let text = decode_ini(&bytes);
    Some(text)
}

/// Game.ini 可能是 UTF-8 也可能是 ANSI/Shift-JIS；这里只关心 ASCII 的键名与路径
fn decode_ini(bytes: &[u8]) -> String {
    let ascii: String = bytes
        .iter()
        .map(|&b| if b.is_ascii() { b as char } else { '?' })
        .collect();
    ascii
}

fn ini_value(text: &str, key: &str) -> Option<String> {
    for line in text.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix(key) {
            if let Some(v) = rest.strip_prefix('=') {
                let v = v.trim();
                if !v.is_empty() {
                    return Some(v.to_string());
                }
            }
        }
    }
    None
}

fn human_size(n: u64) -> String {
    const KB: f64 = 1024.0;
    let n = n as f64;
    if n >= KB * KB * KB {
        format!("{:.1} GB", n / (KB * KB * KB))
    } else if n >= KB * KB {
        format!("{:.1} MB", n / (KB * KB))
    } else if n >= KB {
        format!("{:.1} KB", n / KB)
    } else {
        format!("{n} B")
    }
}

fn cmd_probe(params: &Value) -> Result<Value, sdk::RpcError> {
    let dir = PathBuf::from(param_str(params, "gameDir")?);
    if !dir.is_dir() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("gameDir 不是目录: {}", dir.display()),
        ));
    }

    let mut evidence: Vec<String> = Vec::new();

    let ini = read_game_ini(&dir);
    let (script_path, lib_path) = match &ini {
        Some(t) => {
            evidence.push("Game.ini 存在".to_string());
            let s = ini_value(t, "Scripts");
            let l = ini_value(t, "Library");
            if let Some(v) = &s {
                evidence.push(format!("Scripts={v}"));
            }
            if let Some(v) = &l {
                evidence.push(format!("Library={v}"));
            }
            (s, l)
        }
        None => (None, None),
    };

    let archive = find_archive(&dir);
    let mut matched = false;
    let mut confidence = 0.0f32;
    let mut variant: Option<String> = None;
    let mut reason: Option<String> = None;

    if let Some(ap) = &archive {
        let size = fs::metadata(ap).map(|m| m.len()).unwrap_or(0);
        evidence.push(format!(
            "找到归档 {}（{}）",
            ap.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default(),
            human_size(size)
        ));
        match rgssad::open(ap) {
            Ok(a) => {
                matched = true;
                confidence = 0.95;
                variant = Some(a.kind.label().to_string());
                evidence.push(format!("归档解析成功：{} 个条目", a.entries.len()));
                if !a.skipped.is_empty() {
                    evidence.push(format!("{} 个条目名异常已跳过（不影响其余）", a.skipped.len()));
                }
                if let Some(first) = a.entries.first() {
                    evidence.push(format!("首个条目 {}", first.path));
                }
            }
            Err(e) => {
                // 引擎确认是 RGSS，但归档形态不认识 —— 这是能力边界，不是识别失败
                matched = true;
                confidence = 0.85;
                variant = Some(if e.code == sdk::E_UNSUPPORTED_VARIANT {
                    "fux2pack".to_string()
                } else {
                    "unknown".to_string()
                });
                reason = Some(e.message.clone());
                evidence.push(format!("归档无法解析：{}", e.message));
            }
        }
    }

    if !matched {
        // 没有归档，可能是未加密的工程目录
        let loose = script_path
            .as_ref()
            .map(|s| dir.join(s.replace('\\', "/")))
            .filter(|p| p.is_file());
        if let Some(p) = loose {
            matched = true;
            confidence = 0.6;
            variant = Some("loose-scripts".to_string());
            evidence.push(format!("找到明文脚本 {}", p.display()));
        }
    }

    if !matched && archive.is_none() {
        reason = Some("既没有 RGSSAD 归档，也没有 Game.ini 指向的脚本文件".to_string());
    }

    let lib_hint = lib_path.unwrap_or_default();
    if lib_hint.to_lowercase().contains("rgss3") {
        evidence.push("Library 指向 RGSS3（VX Ace）".to_string());
    } else if lib_hint.to_lowercase().contains("rgss2") {
        evidence.push("Library 指向 RGSS2（VX）".to_string());
    }

    let result = sdk::ProbeResult {
        matched,
        engine_id: ENGINE_ID.to_string(),
        display_name: "RPG Maker VX Ace".to_string(),
        confidence,
        evidence,
        variant,
        reason,
    };
    serde_json::to_value(result)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化探测结果失败: {e}")))
}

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

    let archive_path = find_archive(&game_dir).ok_or_else(|| {
        sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("目录里没有 .rgss3a/.rgss2a/.rgssad: {}", game_dir.display()),
        )
    })?;

    let archive = rgssad::open(&archive_path)?;

    // 安全护栏：工作目录绝不能落在游戏目录里（避免污染游戏文件）
    if let Some(od) = &out_dir {
        let od_abs = if od.is_absolute() {
            od.clone()
        } else {
            std::env::current_dir().unwrap_or_default().join(od)
        };
        if let (Ok(g), Ok(o)) = (game_dir.canonicalize(), ensure_dir(&od_abs).and_then(|p| p.canonicalize())) {
            if o.starts_with(&g) {
                return Err(sdk::RpcError::new(
                    sdk::E_BAD_PARAMS,
                    format!("outDir 不能位于游戏目录内: {}", od_abs.display()),
                ));
            }
        }
    }

    let mut written = 0usize;
    // 归档解析阶段就跳过的条目（名字异常等）也计入，用户能看到损失了什么
    let mut skipped: Vec<String> = archive.skipped.clone();
    let mut catalog: Vec<sdk::ArchiveEntry> = Vec::new();
    let total = archive.entries.len();

    for (i, e) in archive.entries.iter().enumerate() {
        if !filter.is_empty() && !e.path.to_lowercase().contains(&filter.to_lowercase()) {
            continue;
        }
        if limit > 0 && written >= limit {
            break;
        }
        catalog.push(sdk::ArchiveEntry {
            path: e.path.clone(),
            size: e.size,
            offset: e.offset,
        });

        if let Some(od) = &out_dir {
            match rgssad::extract(&archive_path, e) {
                Ok(bytes) => {
                    let dest = od.join(&e.path);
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
            notice(
                &mut *out,
                "progress",
                json!({ "stage": "unpack", "done": i + 1, "total": total }),
            );
        }
    }

    let result = sdk::UnpackResult {
        variant: archive.kind.label().to_string(),
        total,
        written,
        skipped,
        entries: catalog,
    };
    serde_json::to_value(result)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("序列化解包结果失败: {e}")))
}

fn ensure_dir(p: &Path) -> io::Result<PathBuf> {
    if !p.exists() {
        fs::create_dir_all(p)?;
    }
    Ok(p.to_path_buf())
}

// ── collect ────────────────────────────────────────────────────────

fn inflate(data: &[u8]) -> Result<Vec<u8>, String> {
    let mut d = flate2::read::ZlibDecoder::new(data);
    let mut out = Vec::new();
    d.read_to_end(&mut out).map_err(|e| format!("zlib 解压失败: {e}"))?;
    Ok(out)
}

/// 归档内路径是否承载事件指令
fn is_event_data(path: &str) -> bool {
    if !path.starts_with("Data/") || !path.ends_with(".rvdata2") {
        return false;
    }
    let name = path.rsplit('/').next().unwrap_or("");
    // MapInfos 只是地图名表，没有事件指令；早期版本误把它当事件文件解析
    name == "CommonEvents.rvdata2"
        || name == "Troops.rvdata2"
        || (name.starts_with("Map") && name != "MapInfos.rvdata2")
}

/// 归档内路径是否是数据表
fn is_db_table(path: &str) -> bool {
    if !path.starts_with("Data/") || !path.ends_with(".rvdata2") {
        return false;
    }
    let name = path.rsplit('/').next().unwrap_or("");
    DB_TABLES.contains(&name.trim_end_matches(".rvdata2"))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CollectMode {
    Events,
    Database,
    All,
}

/// 工作目录绝不能落在游戏目录里 —— 取词/生成工件都不该污染游戏文件。
///
/// 目标目录可能还不存在，所以先用**词典规范化**（处理 `.` / `..`）做判断，
/// 再拿 canonicalize 的结果补一次（处理符号链接、8.3 短名）。
/// 必须在 `create_dir_all` **之前**调用，否则可能先在游戏目录里建出空目录。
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

fn safe_file_stem(name: &str, idx: usize) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect();
    let trimmed = cleaned.trim_matches('_');
    if trimmed.is_empty() {
        format!("{idx:03}")
    } else {
        format!("{idx:03}_{}", trimmed.chars().take(40).collect::<String>())
    }
}

fn cmd_collect<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let mode = params.get("mode").and_then(|v| v.as_str()).unwrap_or("all").to_string();
    let out_dir = params.get("outDir").and_then(|v| v.as_str()).map(PathBuf::from);
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    // 变量名/开关名是开发者内部命名，默认不收（与 MV/MZ 通道保持一致）
    let include_names = params
        .get("includeSystemNames")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    // 是否把去重后的原文清单一起返回。UI 需要它来算翻译命中率；
    // 大工程有 6 万条以上，所以默认关掉，别让 CLI 每次都背 2MB 回来。
    let include_texts = params
        .get("includeTexts")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    let archive_path = find_archive(&game_dir).ok_or_else(|| {
        sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("目录里没有 .rgss3a/.rgss2a/.rgssad: {}", game_dir.display()),
        )
    })?;
    let archive = rgssad::open(&archive_path)?;

    // 护栏必须对所有会写文件的模式生效，而且要在建目录之前。
    // （早期写法在 match 里 `"scripts" => return ...`，等于 scripts 模式绕过了护栏）
    if let Some(od) = &out_dir {
        guard_out_dir(&game_dir, od)?;
        let _ = ensure_dir(od);
    }

    let plan = match mode.as_str() {
        "scripts" => return collect_scripts(&archive_path, &archive, out_dir.as_deref()),
        "events" => CollectMode::Events,
        "database" => CollectMode::Database,
        "all" => CollectMode::All,
        other => {
            return Err(sdk::RpcError::new(
                sdk::E_BAD_PARAMS,
                format!("未知 mode: {other}（可选 scripts / events / database / all）"),
            ))
        }
    };

    collect_text(
        &archive_path,
        &archive,
        plan,
        out_dir.as_deref(),
        limit,
        include_names,
        include_texts,
        out,
    )
}

fn collect_scripts(
    archive_path: &Path,
    archive: &rgssad::Archive,
    out_dir: Option<&Path>,
) -> Result<Value, sdk::RpcError> {
    let entry = archive
        .entries
        .iter()
        .find(|e| e.path.to_lowercase().ends_with("data/scripts.rvdata2"))
        .ok_or_else(|| {
            sdk::RpcError::new(sdk::E_INVALID_FORMAT, "归档里没有 Data/Scripts.rvdata2")
        })?;

    let raw = rgssad::extract(archive_path, entry)?;
    let (root, consumed) = marshal::parse(&raw).map_err(|e| {
        sdk::RpcError::new(sdk::E_INVALID_FORMAT, format!("Marshal 解析失败: {e}"))
    })?;

    let segs = root.as_array().ok_or_else(|| {
        sdk::RpcError::new(sdk::E_INVALID_FORMAT, "Scripts.rvdata2 顶层不是数组")
    })?;

    let mut list: Vec<Value> = Vec::new();
    let mut written = 0usize;
    for (idx, seg) in segs.iter().enumerate() {
        let arr = match seg.as_array() {
            Some(a) if a.len() >= 3 => a,
            _ => continue,
        };
        let id = arr[0].as_int().unwrap_or(0);
        let name = arr[1].text().unwrap_or_default();
        let code = arr[2].as_bytes().map(|b| b.to_vec()).unwrap_or_default();
        let src = inflate(&code).unwrap_or_default();
        let lines = src.iter().filter(|b| **b == b'\n').count() + usize::from(!src.is_empty());

        if let Some(od) = out_dir {
            let dir = od.join("Scripts");
            let _ = fs::create_dir_all(&dir);
            let p = dir.join(format!("{}.rb", safe_file_stem(&name, idx)));
            let _ = fs::write(p, &src);
            written += 1;
        }

        list.push(json!({
            "id": id,
            "name": name,
            "bytes": src.len(),
            "lines": lines,
        }));
    }

    Ok(json!({
        "mode": "scripts",
        "total": list.len(),
        "written": written,
        "consumedBytes": consumed,
        "trailingBytes": raw.len().saturating_sub(consumed),
        "scripts": list,
    }))
}

fn collect_text<W: Write>(
    archive_path: &Path,
    archive: &rgssad::Archive,
    mode: CollectMode,
    out_dir: Option<&Path>,
    limit: usize,
    include_names: bool,
    include_texts: bool,
    out: &mut W,
) -> Result<Value, sdk::RpcError> {
    // (条目, 走事件通道, 走数据表通道)
    let mut targets: Vec<(&rgssad::Entry, bool, bool)> = Vec::new();
    for e in &archive.entries {
        let ev = mode != CollectMode::Database && is_event_data(&e.path);
        let db = mode != CollectMode::Events && is_db_table(&e.path);
        if ev || db {
            targets.push((e, ev, db));
        }
    }
    targets.sort_by(|a, b| a.0.path.cmp(&b.0.path));

    if targets.is_empty() {
        return Err(sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            "归档里没有可取词的 Data/*.rvdata2（事件或数据表）",
        ));
    }

    let mut items: Vec<rvdata::Item> = Vec::new();
    let mut files_parsed = 0usize;
    let mut per_file: Vec<Value> = Vec::new();
    let mut failed: Vec<String> = Vec::new();

    for (i, (e, ev, db)) in targets.iter().enumerate() {
        let before = items.len();
        match rgssad::extract(archive_path, e) {
            Ok(raw) => match marshal::parse(&raw) {
                Ok((root, _)) => {
                    if *ev {
                        rvdata::extract_from_root(&root, &e.path, &mut items);
                    }
                    if *db {
                        rvdata::extract_database(&root, &e.path, include_names, &mut items);
                    }
                    files_parsed += 1;
                }
                Err(err) => failed.push(format!("{}: {err}", e.path)),
            },
            Err(err) => failed.push(format!("{}: {}", e.path, err.message)),
        }
        let got = items.len() - before;
        if got > 0 {
            per_file.push(json!({ "file": e.path, "count": got }));
        }
        if items.len() > MAX_ITEMS_PER_FILE {
            failed.push(format!("条目总数超过防御上限 {MAX_ITEMS_PER_FILE}，已截断"));
            break;
        }
        if i % 25 == 0 {
            notice(&mut *out, "progress", json!({
                "stage": "collect", "done": i + 1, "total": targets.len(), "items": items.len()
            }));
        }
        if limit > 0 && items.len() >= limit {
            items.truncate(limit);
            break;
        }
    }

    // 统计：按指令码 + 按字段。字段维度比指令码更有用 ——
    // 数据表条目一律 code=0，只能靠 field 区分是名字还是说明
    let mut by_code: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_field: BTreeMap<String, usize> = BTreeMap::new();
    let mut unique: std::collections::HashSet<&str> = std::collections::HashSet::new();
    for it in &items {
        *by_code.entry(it.code.to_string()).or_insert(0) += 1;
        *by_field.entry(it.field.clone()).or_insert(0) += 1;
        unique.insert(it.text.as_str());
    }

    // 去重后的原文清单（保持首次出现顺序，UI 拿它当 key 集合算命中率）
    let texts: Vec<&str> = if include_texts {
        let mut seen: std::collections::HashSet<&str> = std::collections::HashSet::new();
        items
            .iter()
            .map(|it| it.text.as_str())
            .filter(|t| seen.insert(t))
            .collect()
    } else {
        Vec::new()
    };

    // 落盘（JSONL，一行一条，便于后续流式处理）
    let mut output: Option<String> = None;
    if let Some(od) = out_dir {
        fs::create_dir_all(od).map_err(|e| {
            sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}"))
        })?;
        let p = od.join("collected.jsonl");
        let mut buf = String::new();
        for it in &items {
            if let Ok(line) = serde_json::to_string(&json!({
                "key": it.text,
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

    // 抽样：前 15 条正文 + 前 15 条非正文。
    // 只取前 30 会让 UI 只看到 message，数据表取词等于没有展示
    let mut sample: Vec<Value> = Vec::with_capacity(30);
    let shape = |it: &rvdata::Item| {
        json!({ "code": it.code, "field": it.field, "text": it.text, "source": it.source })
    };
    for it in items.iter().filter(|i| i.field == "message" || i.field == "scroll").take(15) {
        sample.push(shape(it));
    }
    for it in items.iter().filter(|i| i.field != "message" && i.field != "scroll").take(15) {
        sample.push(shape(it));
    }

    let mode_name = match mode {
        CollectMode::Events => "events",
        CollectMode::Database => "database",
        CollectMode::All => "all",
    };

    Ok(json!({
        "mode": mode_name,
        "files": files_parsed,
        "filesTotal": targets.len(),
        "total": items.len(),
        "unique": unique.len(),
        "byCode": by_code,
        "byField": by_field,
        "byFile": per_file,
        "output": output,
        "failed": failed,
        "sample": sample,
        "texts": texts,
    }))
}

// ── apply ──────────────────────────────────────────────────────────

fn loader_source() -> &'static str {
    include_str!("loader.rb")
}

fn zlib(data: &[u8]) -> Result<Vec<u8>, String> {
    let mut enc = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::best());
    enc.write_all(data).map_err(|e| format!("zlib 压缩失败: {e}"))?;
    enc.finish().map_err(|e| format!("zlib 压缩失败: {e}"))
}

/// 生成补丁工件。**不写游戏目录**：只产出字节，安装由宿主执行。
fn cmd_apply<W: Write>(params: &Value, out: &mut W) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = PathBuf::from(param_str(params, "outDir")?);
    // 传了才换，没传就不动（见 SUGGESTED_FONT 的说明）
    let font = match params.get("fontName") {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(a)) => a
            .iter()
            .filter_map(|x| x.as_str())
            .collect::<Vec<_>>()
            .join("|"),
        _ => String::new(),
    };

    // 翻译表：优先 trsPath（大表走文件），其次 entries（内联对象）
    let table: BTreeMap<String, String> = if let Some(p) =
        params.get("trsPath").and_then(|v| v.as_str())
    {
        let raw = fs::read(p).map_err(|e| {
            sdk::RpcError::new(sdk::E_IO, format!("读翻译表失败 {p}: {e}"))
        })?;
        let text = String::from_utf8_lossy(&raw);
        let text = text.trim_start_matches('\u{feff}');
        let v: Value = serde_json::from_str(text).map_err(|e| {
            sdk::RpcError::new(sdk::E_BAD_PARAMS, format!("翻译表不是合法 JSON: {e}"))
        })?;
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

    // 溢出不拦、不截断，只统计 + 给样例。截断等于静默丢译文，
    // 而"太长"是排版问题，得让用户自己决定改不改。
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

    let archive_path = find_archive(&game_dir).ok_or_else(|| {
        sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("目录里没有 .rgss3a/.rgss2a/.rgssad: {}", game_dir.display()),
        )
    })?;
    let archive = rgssad::open(&archive_path)?;
    let entry = archive
        .entries
        .iter()
        .find(|e| e.path.to_lowercase().ends_with("data/scripts.rvdata2"))
        .ok_or_else(|| {
            sdk::RpcError::new(sdk::E_INVALID_FORMAT, "归档里没有 Data/Scripts.rvdata2")
        })?;

    let raw = rgssad::extract(&archive_path, entry)?;
    let mut segs = scripts::read_segments(&raw)
        .map_err(|e| sdk::RpcError::new(sdk::E_INVALID_FORMAT, format!("Scripts 解析失败: {e}")))?;
    let original = segs.len();
    let next_id = segs.iter().map(|s| s.id).max().unwrap_or(0) + 1;

    // 加载器作为最后一段追加：RM 按数组顺序 eval，最后执行才能覆盖所有类。
    // 编码标记跟随该工程自己的约定（不同工程 name/code 的标记不一致，见 scripts.rs）
    let (name_utf8, code_utf8) = segs
        .last()
        .map(|s| (s.name_utf8, s.code_utf8))
        .unwrap_or((true, true));
    let src = loader_source().as_bytes().to_vec();
    let code = zlib(&src).map_err(|e| sdk::RpcError::new(sdk::E_IO, e))?;
    segs.push(scripts::Segment {
        id: next_id,
        name: b"CirnoTRS".to_vec(),
        code,
        name_utf8,
        code_utf8,
    });

    let bytes = scripts::write_segments(&segs);

    // 防线：加了 1 段，产物必然比原文件大。变小就说明有字节被丢弃
    //（曾经就因为漏掉字符串的 `I`/`:E` 编码标记，产物比原文件还小）
    if bytes.len() <= raw.len() {
        return Err(sdk::RpcError::with_detail(
            sdk::E_IO,
            "产物比原文件小，说明重新编码时丢了字节，已中止",
            json!({ "original": raw.len(), "artifact": bytes.len() }),
        ));
    }

    // 自校验：用同一个读取器把产物再解一遍，段数/末段名/解压结果都要对上
    let check = scripts::read_segments(&bytes)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("产物自校验失败: {e}")))?;
    if check.len() != segs.len() || check.last().map(|s| s.name.clone()) != Some(b"CirnoTRS".to_vec()) {
        return Err(sdk::RpcError::new(
            sdk::E_IO,
            "产物自校验失败：段数或末段名与预期不一致",
        ));
    }
    let loader_back = inflate(&check[check.len() - 1].code)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("加载器回读失败: {e}")))?;
    if loader_back != src {
        return Err(sdk::RpcError::new(
            sdk::E_IO,
            "产物自校验失败：加载器解压后与源不一致",
        ));
    }

    guard_out_dir(&game_dir, &out_dir)?;
    fs::create_dir_all(&out_dir)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;

    let trs_file = out_dir.join("Cirno.trs.txt");
    let loader_file = out_dir.join("Cirno_loader.rb");
    let font_opt = if font.is_empty() { None } else { Some(font.as_str()) };

    fs::write(&trs_file, trs::render_with_font(&kept, font_opt))
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写翻译表失败: {e}")))?;
    // 单独留一份脚本源码，方便人工审阅（游戏侧不读它）
    fs::write(&loader_file, loader_source())
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写加载器副本失败: {e}")))?;

    guard_out_dir(&game_dir, &out_dir)?;
    fs::create_dir_all(&out_dir)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;

    // 实测结论：`Game.ini` 的 `Scripts=` 只做存在性检查，运行时固定读归档里的
    // `Data/Scripts.rvdata2`。所以补丁必须改归档（v3 追加 + 改目录记录），
    // 把脚本放磁盘上（旧方案 Data/Cirno.rvdata2）不会被执行。
    let (artifact, artifact_bytes) = if let Some(archive_path) = find_archive(&game_dir) {
        let name = archive_path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .ok_or_else(|| sdk::RpcError::new(sdk::E_IO, "归档文件名异常"))?;
        let out_archive = out_dir.join(&name);
        rgssad::clone_with_entry(&archive_path, &out_archive, "Data/Scripts.rvdata2", &bytes)?;

        let after = rgssad::open(&out_archive)?;
        let entry = after
            .entries
            .iter()
            .find(|e| e.path.eq_ignore_ascii_case("Data/Scripts.rvdata2"))
            .ok_or_else(|| sdk::RpcError::new(sdk::E_IO, "新归档里找不到脚本条目"))?;
        let back = rgssad::extract(&out_archive, entry)?;
        if back != bytes {
            return Err(sdk::RpcError::new(
                sdk::E_IO,
                "归档自校验失败：脚本条目解出的字节与产物不一致",
            ));
        }
        (out_archive, bytes.len())
    } else {
        let loose = out_dir.join("Scripts.rvdata2");
        fs::write(&loose, &bytes)
            .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写工件失败: {e}")))?;
        (loose, bytes.len())
    };

    notice(&mut *out, "progress", json!({ "stage": "apply", "entries": kept.len() }));

    Ok(json!({
        "artifact": artifact.to_string_lossy(),
        "trsFile": trs_file.to_string_lossy(),
        "loaderFile": loader_file.to_string_lossy(),
        "originalSegments": original,
        "segments": segs.len(),
        "loaderBytes": src.len(),
        "artifactBytes": artifact_bytes,
        "entries": kept.len(),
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
        "font": font,
        "fontSuggestion": SUGGESTED_FONT,
        "plan": {
            "copy": [
                {
                    "from": artifact.to_string_lossy(),
                    "to": if artifact.extension().map(|e| e.eq_ignore_ascii_case("rvdata2")).unwrap_or(false)
                        { "Data/Scripts.rvdata2".to_string() }
                        else { artifact.file_name().unwrap().to_string_lossy().to_string() }
                },
                { "from": trs_file.to_string_lossy(), "to": "Data/Cirno.trs.txt" }
            ],
            "ini": Value::Null,
            "restore": ["用备份恢复游戏归档", "删除 Data/Cirno.trs.txt"],
            "assumption": "归档内的 Data/Scripts.rvdata2 被整体替换；旧数据留在归档尾部成为空洞，RGSS 按 offset/size 读取不受影响。加载器追加在脚本数组末尾，rgss_main 会在所有段 eval 完后才进入主循环"
        }
    }))
}

/// 生成「原脚本 + YouGuan 桥」的 Scripts 工件。
///
/// 不写游戏目录：产物落在调用方给的 outDir，由宿主的 install_plan 复制并备份。
/// 桥段追加在最后 —— 和翻译加载器同一位置：`rgss_main { ... }` 注册的是主循环块，
/// 所有脚本段 eval 完才执行，追加段一定会在主循环开始前定义好 hook。
fn cmd_bridge(params: &Value) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = PathBuf::from(param_str(params, "outDir")?);
    if !game_dir.is_dir() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("gameDir 不是目录: {}", game_dir.display()),
        ));
    }

    let (raw, source) = read_scripts_bytes(&game_dir)?;
    let mut segs = scripts::read_segments(&raw).map_err(|e| {
        sdk::RpcError::new(sdk::E_INVALID_FORMAT, format!("Scripts 解析失败: {e}"))
    })?;
    let original = segs.len();

    let bridge_name = b"YouGuan Bridge".to_vec();
    let src = include_str!("../bridge/youguan_bridge.rb").as_bytes().to_vec();
    let code = zlib(&src).map_err(|e| sdk::RpcError::new(sdk::E_IO, e))?;

    // 重复安装：替换同名段，不叠第二份。两段 hook 会互相套娃。
    //
    // 插入位置必须是 Main 之前：Main 段里的 `rgss_main { SceneManager.run }`
    // 会立刻进入主循环，排在它后面的段永远不会被 eval（实测：追加到末尾的桥
    // 在游戏里一行都没执行）。翻译加载器同理，见 apply。
    match segs.iter().position(|s| s.name == bridge_name) {
        Some(pos) => {
            segs[pos].code = code;
        }
        None => {
            let next_id = segs.iter().map(|s| s.id).max().unwrap_or(0) + 1;
            let at = segs
                .iter()
                .position(|s| String::from_utf8_lossy(&s.name) == "Main")
                .unwrap_or(segs.len());
            segs.insert(
                at,
                scripts::Segment {
                    id: next_id,
                    name: bridge_name.clone(),
                    code,
                    name_utf8: true,
                    // 桥脚本是纯 ASCII；裸字节串（ASCII-8BIT）和 RM 自己的 code 段一致
                    code_utf8: false,
                },
            );
        }
    }

    let bytes = scripts::write_segments(&segs);
    if bytes.len() <= raw.len() {
        return Err(sdk::RpcError::with_detail(
            sdk::E_IO,
            "产物比原文件小，说明重新编码时丢了字节，已中止",
            json!({ "original": raw.len(), "artifact": bytes.len() }),
        ));
    }

    // 自校验：段数、末段名、解压内容都要对上
    let check = scripts::read_segments(&bytes)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("产物自校验失败: {e}")))?;
    if check.len() != segs.len() {
        return Err(sdk::RpcError::new(
            sdk::E_IO,
            format!("产物段数不一致：{} != {}", check.len(), segs.len()),
        ));
    }
    let placed = check
        .iter()
        .find(|s| s.name == bridge_name)
        .ok_or_else(|| sdk::RpcError::new(sdk::E_IO, "产物自校验失败：找不到 YouGuan Bridge 段"))?;
    let back = inflate(&placed.code)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("桥脚本回读失败: {e}")))?;
    if back != src {
        return Err(sdk::RpcError::new(
            sdk::E_IO,
            "产物自校验失败：桥脚本解压后与源不一致",
        ));
    }

    guard_out_dir(&game_dir, &out_dir)?;
    fs::create_dir_all(&out_dir)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;

    // 有归档就必须改归档：实测 `Game.ini` 的 `Scripts=` 只做存在性检查，
    // 运行时固定从归档读 `Data/Scripts.rvdata2`。把新脚本放磁盘上没用。
    if let Some(archive_path) = find_archive(&game_dir) {
        let name = archive_path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .ok_or_else(|| sdk::RpcError::new(sdk::E_IO, "归档文件名异常"))?;
        let out_archive = out_dir.join(&name);
        rgssad::clone_with_entry(&archive_path, &out_archive, "Data/Scripts.rvdata2", &bytes)?;

        // 自校验：新归档能打开、条目数不变、脚本条目解出来与产物一致
        let before = rgssad::open(&archive_path)?;
        let after = rgssad::open(&out_archive)?;
        if before.entries.len() != after.entries.len() {
            return Err(sdk::RpcError::new(
                sdk::E_IO,
                format!(
                    "归档自校验失败：条目数 {} -> {}",
                    before.entries.len(),
                    after.entries.len()
                ),
            ));
        }
        let entry = after
            .entries
            .iter()
            .find(|e| e.path.eq_ignore_ascii_case("Data/Scripts.rvdata2"))
            .ok_or_else(|| sdk::RpcError::new(sdk::E_IO, "新归档里找不到脚本条目"))?;
        let back = rgssad::extract(&out_archive, entry)?;
        if back != bytes {
            return Err(sdk::RpcError::new(
                sdk::E_IO,
                "归档自校验失败：脚本条目解出的字节与产物不一致",
            ));
        }

        return Ok(json!({
            "mode": "archive",
            "artifact": out_archive.to_string_lossy(),
            "source": source,
            "archive": name,
            "entries": after.entries.len(),
            "originalSegments": original,
            "segments": segs.len(),
            "bridgeBytes": src.len(),
            "artifactBytes": bytes.len(),
            "plan": {
                "copy": [
                    { "from": out_archive.to_string_lossy(), "to": name }
                ],
                "ini": Value::Null,
                "restore": ["用备份恢复归档"],
                "assumption": "归档内的 Data/Scripts.rvdata2 被整体替换；旧数据留在归档尾部成为空洞，RGSS 按 offset/size 读取不受影响"
            }
        }));
    }

    // 散装工程：Data/Scripts.rvdata2 就在磁盘上，直接替换（宿主会先备份）
    let art = out_dir.join("Scripts.rvdata2");
    fs::write(&art, &bytes)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写工件失败: {e}")))?;

    Ok(json!({
        "mode": "loose",
        "artifact": art.to_string_lossy(),
        "source": source,
        "originalSegments": original,
        "segments": segs.len(),
        "bridgeBytes": src.len(),
        "artifactBytes": bytes.len(),
        "plan": {
            "copy": [
                { "from": art.to_string_lossy(), "to": "Data/Scripts.rvdata2" }
            ],
            "ini": Value::Null,
            "restore": ["用备份恢复 Data/Scripts.rvdata2"],
            "assumption": "散装工程直接从磁盘读 Data/Scripts.rvdata2"
        }
    }))
}

/// 读原始 Scripts.rvdata2：加密归档优先，其次散装 Data/Scripts.rvdata2。
fn read_scripts_bytes(game_dir: &Path) -> Result<(Vec<u8>, String), sdk::RpcError> {
    if let Some(archive_path) = find_archive(game_dir) {
        let archive = rgssad::open(&archive_path)?;
        let entry = archive
            .entries
            .iter()
            .find(|e| e.path.to_lowercase().ends_with("data/scripts.rvdata2"))
            .ok_or_else(|| {
                sdk::RpcError::new(sdk::E_INVALID_FORMAT, "归档里没有 Data/Scripts.rvdata2")
            })?;
        let raw = rgssad::extract(&archive_path, entry)?;
        return Ok((raw, archive.kind.label().to_string()));
    }
    let loose = game_dir.join("Data").join("Scripts.rvdata2");
    if loose.is_file() {
        let raw = fs::read(&loose).map_err(|e| {
            sdk::RpcError::new(sdk::E_IO, format!("读 {} 失败: {e}", loose.display()))
        })?;
        return Ok((raw, "loose".to_string()));
    }
    Err(sdk::RpcError::new(
        sdk::E_INVALID_FORMAT,
        "既没有 RGSSAD 归档，也没有 Data/Scripts.rvdata2",
    ))
}

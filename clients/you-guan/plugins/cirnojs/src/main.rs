//! YouGuan 引擎插件：RPG Maker MV/MZ
//!
//! 和其它插件一样是独立进程、同一套 NDJSON 协议、同一张能力表。
//! 不同的是**能力通道**：清单里写 `channel: "live"`，表示角色 / 物品 / 地图 /
//! 变量 / 开关 / 事件 / 实时翻译这些能力由「注入游戏后的 HTTP 服务」执行，
//! 不是由本进程执行。本进程只负责一件事：**认工程结构**（`probe`）。
//!
//! 这样 MV/MZ 不再享受宿主里的硬编码特例：它出现在插件清单里、可以被禁用、
//! 可以被同 id 的其它实现替换，能力也由 `plugin.json` 声明而不是写死在 Rust 里。
//!
//! 诚实标注：
//! - 【实测】probe 对本机 MZ 部署版样本（`E:/EroGame/UT1767476931885/Game`，
//!   根目录 `index.html` + `js/rmmz_core.js` + `data/`）命中 `rpgmaker-mz`。
//! - 【实测】`www/index.html` + `js/rpg_core.js` 的 MV 标准包结构由单测覆盖。
//! - 【已知边界】只有 `index.html`、找不到内核 js 时按 MV 处理（置信度 0.6）：
//!   加密或改名过的工程仍可能注入成功，所以不直接判负。

use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use youguan_plugin_sdk as sdk;

const PLUGIN_ID: &str = "cirno-js";
const VERSION: &str = env!("CARGO_PKG_VERSION");

/// RPC 方法。
///
/// - `probe`   —— 认工程结构
/// - `prepare` —— 启动前生成注入工件（修补后的 index.html + 脚本本体），
///                由宿主落盘、备份、写清单；读写能力仍走游戏的 /game、/translate 端点
const CAPABILITIES: [&str; 2] = ["probe", "prepare"];

/// 注入标记。有它才能安全地重复准备：每次都先剥掉旧标记再插一次。
const MARKER: &str = "<!-- cirno-mod-inject -->";
const INJECT_TAG: &str = "<!-- cirno-mod-inject --><script src=\"cirno-mod.js\"></script>";
/// 旧版（前端硬编码注入）留下的原件备份。见到它就说明需要迁移。
const LEGACY_BAK: &str = "index.html.cirno.bak";
const SCRIPT_NAME: &str = "cirno-mod.js";

/// 面向用户的能力：MV/MZ 的运行时通道最全。
///
/// 没有 `translate.file` / `archive.unpack`：
/// - MV/MZ 的翻译走运行时（`translate.live`），文件回写是给没有运行时通道的引擎准备的另一条路；
/// - MV/MZ 没有需要解包的归档（加密资源属于另一件事，未实现就不声明）。
const PROVIDES: [&str; 11] = [
    "engine.probe",
    "translate.live",
    "editor.dashboard",
    "editor.actors",
    "editor.items",
    "editor.maps",
    "editor.variables",
    "editor.switches",
    "editor.events",
    "editor.console",
    "editor.shortcuts",
];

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
        let resp = dispatch(req);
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

fn dispatch(req: sdk::RpcRequest) -> sdk::RpcResponse {
    let id = req.id;
    let res: Result<Value, sdk::RpcError> = match req.method.as_str() {
        "hello" => Ok(json!({
            "pluginId": PLUGIN_ID,
            "apiVersion": sdk::API_VERSION,
            "version": VERSION,
            "channel": "live",
            "capabilities": CAPABILITIES,
            "provides": PROVIDES,
        })),
        "probe" => cmd_probe(&req.params),
        "prepare" => cmd_prepare(&req.params),
        "shutdown" => Ok(json!({ "ok": true })),
        other => Err(sdk::RpcError::new(
            sdk::E_UNKNOWN_METHOD,
            format!(
                "{PLUGIN_ID} 只实现 probe / prepare；{other} 属于运行时通道，请走 /game 与 /translate 端点"
            ),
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

fn cmd_probe(params: &Value) -> Result<Value, sdk::RpcError> {
    let dir = PathBuf::from(param_str(params, "gameDir")?);
    if !dir.is_dir() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("gameDir 不是目录: {}", dir.display()),
        ));
    }
    Ok(probe(&dir))
}

/// 启动前准备：生成「原 index.html + 一行 script」和脚本本体，交给宿主落盘。
///
/// 插件只负责**怎么改**（注入点、标记、www 还是根目录），
/// **怎么落地**（备份、清单、还原）全部由宿主决定 —— 这是能力契约的分界线。
///
/// 幂等：已有旧注入就剥掉再插；旧版备份 `index.html.cirno.bak` 存在时以它为准，
/// 并在安装完成后由宿主删除（`plan.cleanup`）。
fn cmd_prepare(params: &Value) -> Result<Value, sdk::RpcError> {
    let game_dir = PathBuf::from(param_str(params, "gameDir")?);
    let out_dir = PathBuf::from(param_str(params, "outDir")?);
    if !game_dir.is_dir() {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("gameDir 不是目录: {}", game_dir.display()),
        ));
    }
    // 工件必须落在游戏目录外：宿主的 install_plan 会拒绝游戏目录内的源文件
    if out_dir.starts_with(&game_dir) {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("outDir 不能位于游戏目录内: {}", out_dir.display()),
        ));
    }

    let script = params
        .get("assets")
        .and_then(|a| a.get(SCRIPT_NAME))
        .and_then(|v| v.as_str())
        .ok_or_else(|| {
            sdk::RpcError::new(
                sdk::E_BAD_PARAMS,
                format!("缺少 assets[\"{SCRIPT_NAME}\"]：注入脚本内容由调用方提供"),
            )
        })?;

    let (root, deployed) = web_root(&game_dir).ok_or_else(|| {
        sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            "没有 www/index.html（也没有根目录 index.html），无法注入",
        )
    })?;
    let prefix = if deployed { "" } else { "www/" };

    // 旧版备份是**原始未注入**的 index.html，优先拿它当源，避免把旧标记带进新文件
    let legacy = root.join(LEGACY_BAK);
    let legacy_used = legacy.is_file();
    let source_path = if legacy_used { &legacy } else { &root.join("index.html") };
    let source = fs::read_to_string(source_path).map_err(|e| {
        sdk::RpcError::new(
            sdk::E_IO,
            format!("读 {} 失败: {e}", source_path.display()),
        )
    })?;

    let patched = insert_inject(&strip_inject(&source));

    fs::create_dir_all(&out_dir)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("创建工作目录失败: {e}")))?;
    let js_path = out_dir.join(SCRIPT_NAME);
    let html_path = out_dir.join("index.patched.html");
    fs::write(&js_path, script.as_bytes())
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写脚本工件失败: {e}")))?;
    fs::write(&html_path, patched.as_bytes())
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("写 index.html 工件失败: {e}")))?;

    let cleanup: Vec<String> = if legacy_used {
        vec![format!("{prefix}{LEGACY_BAK}")]
    } else {
        Vec::new()
    };
    // 旧机制下 index.html 里已经是注入版，原件在 .cirno.bak。
    // 必须显式告诉宿主「备份要取哪个文件」，否则还原会把注入版当成原件写回去。
    let backup_sources = if legacy_used {
        json!([{ "to": format!("{prefix}index.html"), "from": format!("{prefix}{LEGACY_BAK}") }])
    } else {
        json!([])
    };

    Ok(json!({
        "mode": if deployed { "deployed" } else { "www" },
        "scriptBytes": script.len(),
        "htmlBytes": patched.len(),
        "plan": {
            "copy": [
                { "from": js_path.to_string_lossy(), "to": format!("{prefix}{SCRIPT_NAME}") },
                { "from": html_path.to_string_lossy(), "to": format!("{prefix}index.html") }
            ],
            "ini": Value::Null,
            // 宿主在安装成功后删除这些相对路径（旧机制留下的文件）
            "cleanup": cleanup,
            // 覆盖已有文件时，备份内容从哪个文件读（迁移旧注入时用）
            "backupSources": backup_sources,
            "restore": [
                "用备份恢复 index.html",
                format!("删除 {prefix}{SCRIPT_NAME}")
            ],
            "assumption": "在 index.html 的 <head> 内插入 <script src=\"cirno-mod.js\"></script>；游戏按相对路径加载同目录脚本"
        }
    }))
}

/// 剥掉旧的注入标记及其 script。旧版可能写成内联 script，所以范围取到 `</script>`。
fn strip_inject(html: &str) -> String {
    let mut out = html.to_string();
    while let Some(pos) = out.find(MARKER) {
        let Some(rel_end) = out[pos..].find("</script>") else {
            break; // 标记残缺：不硬删，交给下面原样写回
        };
        let mut end = pos + rel_end + "</script>".len();
        // 顺带吃掉换行，避免反复准备后文件里堆空行
        while end < out.len() && out.as_bytes()[end].is_ascii_whitespace() {
            end += 1;
        }
        out.replace_range(pos..end, "");
    }
    out
}

/// 插到 `<head>` 开标签之后；没有 head 就放到文件最前面。
fn insert_inject(html: &str) -> String {
    let lower = html.to_ascii_lowercase();
    if let Some(at) = lower.find("<head") {
        if let Some(gt) = html[at..].find('>') {
            let insert_at = at + gt + 1;
            return format!("{}{}{}", &html[..insert_at], INJECT_TAG, &html[insert_at..]);
        }
    }
    format!("{INJECT_TAG}{html}")
}

/// 承载 `index.html` 的目录：标准包在 `www/`，部署模式直接在根目录。
fn web_root(game_dir: &Path) -> Option<(PathBuf, bool)> {
    let www = game_dir.join("www");
    if www.join("index.html").is_file() {
        return Some((www, false));
    }
    if game_dir.join("index.html").is_file() {
        return Some((game_dir.to_path_buf(), true));
    }
    None
}

/// 按目录特征认 MV/MZ。**只读结构，不执行游戏、不改任何文件。**
fn probe(game_dir: &Path) -> Value {
    let Some((root, deployed)) = web_root(game_dir) else {
        return json!({
            "matched": false,
            "reason": "没有 www/index.html（也没有根目录 index.html），不是网页内核的 RM",
        });
    };

    let js = root.join("js");
    let is_mz = js.join("rmmz_core.js").is_file();
    let is_mv = js.join("rpg_core.js").is_file();

    let mut evidence: Vec<String> = Vec::new();
    evidence.push(if deployed {
        "根目录 index.html（部署模式）".to_string()
    } else {
        "www/index.html".to_string()
    });

    let (engine_id, display, variant, confidence) = if is_mz {
        evidence.push("js/rmmz_core.js → MZ 内核".to_string());
        ("rpgmaker-mz", "RPG Maker MZ", "rmmz", 0.98)
    } else if is_mv {
        evidence.push("js/rpg_core.js → MV 内核".to_string());
        ("rpgmaker-mv", "RPG Maker MV", "rpgm-mv", 0.98)
    } else {
        // 只有 index.html：可能是加密/改名过的工程，仍值得尝试注入
        evidence.push("未找到 js/rpg_core.js 或 js/rmmz_core.js，按 MV 处理".to_string());
        ("rpgmaker-mv", "RPG Maker MV", "unknown", 0.6)
    };

    json!({
        "matched": true,
        "engineId": engine_id,
        "displayName": display,
        "confidence": confidence,
        "evidence": evidence,
        "variant": variant,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    static SEQ: AtomicU32 = AtomicU32::new(0);

    fn tmp(tag: &str) -> PathBuf {
        let n = SEQ.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "yg_cirno_{tag}_{}_{n}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn touch(p: &Path) {
        if let Some(parent) = p.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(p, b"//").unwrap();
    }

    #[test]
    fn detects_mz_deployment_layout() {
        let dir = tmp("mz");
        touch(&dir.join("index.html"));
        touch(&dir.join("js/rmmz_core.js"));
        let r = probe(&dir);
        assert_eq!(r["matched"], true);
        assert_eq!(r["engineId"], "rpgmaker-mz");
        assert_eq!(r["variant"], "rmmz");
        assert_eq!(r["confidence"], 0.98);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn detects_mv_under_www() {
        let dir = tmp("mv");
        touch(&dir.join("www/index.html"));
        touch(&dir.join("www/js/rpg_core.js"));
        let r = probe(&dir);
        assert_eq!(r["matched"], true);
        assert_eq!(r["engineId"], "rpgmaker-mv");
        assert_eq!(r["variant"], "rpgm-mv");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn www_wins_over_root_when_both_exist() {
        let dir = tmp("both");
        touch(&dir.join("index.html"));
        touch(&dir.join("js/rpg_core.js"));
        touch(&dir.join("www/index.html"));
        touch(&dir.join("www/js/rmmz_core.js"));
        let r = probe(&dir);
        assert_eq!(r["engineId"], "rpgmaker-mz");
        let ev = r["evidence"].as_array().unwrap();
        assert!(ev.iter().any(|e| e.as_str().unwrap().contains("www/index.html")));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn shell_index_without_core_js_is_low_confidence_mv() {
        let dir = tmp("shell");
        touch(&dir.join("index.html"));
        let r = probe(&dir);
        assert_eq!(r["matched"], true);
        assert_eq!(r["engineId"], "rpgmaker-mv");
        assert_eq!(r["variant"], "unknown");
        assert_eq!(r["confidence"], 0.6);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn plain_directory_is_not_matched() {
        let dir = tmp("none");
        touch(&dir.join("Game.exe"));
        touch(&dir.join("js/rpg_core.js")); // 没有 index.html 不算网页工程
        let r = probe(&dir);
        assert_eq!(r["matched"], false);
        assert!(r["reason"].as_str().unwrap().contains("index.html"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rpc_probe_returns_result_and_missing_param_is_bad_params() {
        let dir = tmp("rpc");
        touch(&dir.join("index.html"));
        touch(&dir.join("js/rmmz_core.js"));

        let req: sdk::RpcRequest = serde_json::from_value(json!({
            "id": 7,
            "method": "probe",
            "params": { "gameDir": dir.to_string_lossy() },
        }))
        .unwrap();
        let resp = dispatch(req);
        assert_eq!(resp.id, 7);
        assert!(resp.error.is_none());
        assert_eq!(resp.result.unwrap()["engineId"], "rpgmaker-mz");

        let bad: sdk::RpcRequest =
            serde_json::from_value(json!({ "id": 8, "method": "probe", "params": {} })).unwrap();
        let resp = dispatch(bad);
        assert_eq!(resp.error.unwrap().code, sdk::E_BAD_PARAMS);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn unknown_method_points_at_runtime_channel() {
        let req: sdk::RpcRequest =
            serde_json::from_value(json!({ "id": 9, "method": "collect", "params": {} })).unwrap();
        let err = dispatch(req).error.unwrap();
        assert_eq!(err.code, sdk::E_UNKNOWN_METHOD);
        assert!(err.message.contains("运行时通道"), "{}", err.message);
    }

    #[test]
    fn hello_declares_live_channel() {
        let req: sdk::RpcRequest =
            serde_json::from_value(json!({ "id": 1, "method": "hello", "params": {} })).unwrap();
        let r = dispatch(req).result.unwrap();
        assert_eq!(r["channel"], "live");
        assert_eq!(r["capabilities"], json!(CAPABILITIES));
    }

    /// 清单不能和代码漂移：id / 能力 / 通道 / 指向用户的能力都要对得上。
    #[test]
    fn manifest_matches_source_of_truth() {
        let m: sdk::Manifest =
            serde_json::from_str(include_str!("../plugin.json")).expect("plugin.json 必须能被 SDK 解析");
        assert_eq!(m.id, PLUGIN_ID);
        assert_eq!(m.api_version, sdk::API_VERSION);
        assert_eq!(m.channel(), "live");
        assert_eq!(m.capabilities, CAPABILITIES);
        assert_eq!(m.provides, PROVIDES);
        assert_eq!(m.engines, vec!["rpgmaker-mv", "rpgmaker-mz"]);
        assert_eq!(m.entry.kind, "exe");
        assert!(m.entry.path.ends_with("youguan-plugin-cirnojs.exe"));
    }

    fn prepare_params(game: &Path, out: &Path, script: &str) -> Value {
        json!({
            "gameDir": game.to_string_lossy(),
            "outDir": out.to_string_lossy(),
            "assets": { "cirno-mod.js": script }
        })
    }

    #[test]
    fn prepare_patches_www_index_and_returns_plan() {
        let root = tmp("prep_www");
        let game = root.join("game");
        let www = game.join("www");
        std::fs::create_dir_all(&www).unwrap();
        std::fs::write(
            www.join("index.html"),
            "<html><head><title>x</title></head><body></body></html>",
        )
        .unwrap();
        let out = root.join("work");

        let r = cmd_prepare(&prepare_params(&game, &out, "//injected")).unwrap();
        assert_eq!(r["mode"], "www");
        assert_eq!(r["plan"]["copy"][0]["to"], "www/cirno-mod.js");
        assert_eq!(r["plan"]["copy"][1]["to"], "www/index.html");

        let html = std::fs::read_to_string(out.join("index.patched.html")).unwrap();
        assert_eq!(html.matches("cirno-mod-inject").count(), 1);
        // 必须插在 head 之后，不能跑到 <html> 前面
        assert!(html.find("<head>").unwrap() < html.find("cirno-mod-inject").unwrap());
        assert_eq!(
            std::fs::read_to_string(out.join("cirno-mod.js")).unwrap(),
            "//injected"
        );
    }

    /// 旧机制（前端硬编码）留下的 `.cirno.bak` 要能迁移：以备份为源重新生成，
    /// 并且只留一个注入标记。
    #[test]
    fn prepare_migrates_legacy_bak_without_stacking_markers() {
        let root = tmp("prep_legacy");
        let game = root.join("game");
        let www = game.join("www");
        std::fs::create_dir_all(&www).unwrap();
        std::fs::write(
            www.join("index.html"),
            "<html><head><!-- cirno-mod-inject --><script src=\"cirno-mod.js\"></script><title>y</title></head></html>",
        )
        .unwrap();
        std::fs::write(
            www.join("index.html.cirno.bak"),
            "<html><head><title>y</title></head></html>",
        )
        .unwrap();
        let out = root.join("work");

        let r = cmd_prepare(&prepare_params(&game, &out, "//v2")).unwrap();
        assert_eq!(r["plan"]["cleanup"][0], "www/index.html.cirno.bak");
        // 备份来源必须指向原件，否则还原会把旧注入版写回去
        assert_eq!(r["plan"]["backupSources"][0]["from"], "www/index.html.cirno.bak");
        assert_eq!(r["plan"]["backupSources"][0]["to"], "www/index.html");

        let html = std::fs::read_to_string(out.join("index.patched.html")).unwrap();
        assert_eq!(html.matches("cirno-mod-inject").count(), 1, "不能叠加注入标记");
        assert_eq!(
            html.matches("<script src=\"cirno-mod.js\"></script>").count(),
            1
        );
        assert!(html.contains("<title>y</title>"));
    }

    #[test]
    fn prepare_handles_deployed_layout() {
        let root = tmp("prep_deployed");
        let game = root.join("game");
        std::fs::create_dir_all(&game).unwrap();
        std::fs::write(game.join("index.html"), "<html><head></head></html>").unwrap();
        let out = root.join("work");

        let r = cmd_prepare(&prepare_params(&game, &out, "//x")).unwrap();
        assert_eq!(r["mode"], "deployed");
        assert_eq!(r["plan"]["copy"][0]["to"], "cirno-mod.js");
        assert_eq!(r["plan"]["copy"][1]["to"], "index.html");
    }

    #[test]
    fn prepare_rejects_outdir_inside_game() {
        let root = tmp("prep_inside");
        let game = root.join("game");
        let www = game.join("www");
        std::fs::create_dir_all(&www).unwrap();
        std::fs::write(www.join("index.html"), "<html><head></head></html>").unwrap();

        let err = cmd_prepare(&prepare_params(&game, &game.join("work"), "//x")).unwrap_err();
        assert_eq!(err.code, sdk::E_BAD_PARAMS);
    }
}

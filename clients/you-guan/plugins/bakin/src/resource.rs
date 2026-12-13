//! 资源发现与分类 —— Bakin 插件的文件通道入口。
//!
//! 无真实样本，按公开结构规范实现，未真机验证。
//!
//! 原则（来自 MTool 逆向结论与本文档安全契约）：
//! - Bakin 用 `AgtkHook.dll` 依赖 `mozjs-33.dll`（进程内 SpiderMonkey），MTool 用
//!   `<MToolEval>` 标记 + doEvals 队列在运行时 patch。我们**不碰进程、不注入 DLL**。
//! - 工程核心 `*.agtb` 是二进制，无法离线可靠解析；一律 `UNSUPPORTED_VARIANT`，不猜字节。
//! - 只把"可识别的文本资源"（JSON / *.agsproj / 常见文本扩展名）纳入文件通道；
//!   其余文件同样记为 `UNSUPPORTED_VARIANT` 跳过，并给出可读原因。

use std::fs;
use std::path::{Path, PathBuf};

use youguan_plugin_sdk as sdk;

/// JSON 家族：按 JSON 解析后取字段/回写。
const JSON_EXTS: &[&str] = &["json", "agsproj"];
/// 文本家族：逐行处理。JSON 家族也在这里，先按 JSON 解析，失败再退回文本行。
const TEXT_EXTS: &[&str] = &[
    "json", "agsproj", "txt", "js", "ts", "csv", "xml", "yaml", "yml", "ini", "md", "log",
];
/// Bakin 工程常见的目录名，用于结构证据（不靠它单独判定命中）。
const STRUCTURAL_DIRS: &[&str] = &[
    "data", "project", "image", "sound", "font", "script", "movie", "save",
];
/// 遍历时跳过的无关目录（构建产物/版本库/系统元数据）。
const SKIP_DIRS: &[&str] = &[".git", "target", "node_modules", "__macosx"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ResourceKind {
    Json,
    Text,
}

#[derive(Debug, Clone)]
pub struct Resource {
    /// 游戏目录相对路径，统一正斜杠（写入 outDir 与 plan.copy.to 都用它）
    pub rel: String,
    pub abs: PathBuf,
    pub kind: ResourceKind,
    pub size: u64,
}

#[derive(Debug, Clone)]
pub struct Skipped {
    pub rel: String,
    pub reason: String,
}

#[derive(Debug, Default)]
pub struct Survey {
    pub resources: Vec<Resource>,
    pub skipped: Vec<Skipped>,
    // ── probe 用的特征线索 ──────────────────────────────────────
    pub has_agtb: bool,
    pub has_agsproj: bool,
    pub has_agtk_dll: bool,
    pub has_mozjs_dll: bool,
    pub has_data_dir: bool,
    pub structural_dirs: usize,
    pub dll_hits: Vec<String>,
    pub agtb_files: Vec<String>,
    pub agsproj_files: Vec<String>,
}

/// 解码为 UTF-8 文本。BOM 会被剥掉，但通过返回值告知调用方以便回写时还原。
///
/// UTF-16 BOM 是显式声明而非"猜字节"，但 Bakin 工程文本资源实测约定未知，
/// 这里保守地按 UNSUPPORTED_VARIANT 处理，避免把半截字节当文本写回。
pub fn decode_text(bytes: &[u8]) -> Result<(String, bool), String> {
    if bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF]) {
        return Err(format!(
            "{}: UTF-16 BOM 的文本资源按 UNSUPPORTED_VARIANT 处理，不猜字节",
            sdk::E_UNSUPPORTED_VARIANT
        ));
    }
    let (body, had_bom) = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        (&bytes[3..], true)
    } else {
        (bytes, false)
    };
    if body.contains(&0) {
        return Err(format!(
            "{}: 含 NUL 字节，不是文本资源，不猜字节",
            sdk::E_UNSUPPORTED_VARIANT
        ));
    }
    String::from_utf8(body.to_vec())
        .map(|s| (s, had_bom))
        .map_err(|e| format!("{}: 不是合法 UTF-8: {e}", sdk::E_UNSUPPORTED_VARIANT))
}

fn rel_of(path: &Path, base: &Path) -> String {
    path.strip_prefix(base)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn is_json_ext(ext: &str) -> bool {
    JSON_EXTS.contains(&ext)
}

fn is_structural_dir(name: &str) -> bool {
    let l = name.to_ascii_lowercase();
    STRUCTURAL_DIRS.contains(&l.as_str())
}

fn walk(dir: &Path, base: &Path, out: &mut Survey) {
    let rd = match fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return,
    };
    for item in rd.flatten() {
        let p = item.path();
        let name = item.file_name().to_string_lossy().to_string();
        let lower = name.to_ascii_lowercase();
        if p.is_dir() {
            if SKIP_DIRS.contains(&lower.as_str()) {
                continue;
            }
            if is_structural_dir(&lower) {
                out.structural_dirs += 1;
                if lower == "data" {
                    out.has_data_dir = true;
                }
            }
            walk(&p, base, out);
        } else if p.is_file() {
            classify_file(&p, base, &name, &lower, out);
        }
    }
}

fn classify_file(abs: &Path, base: &Path, name: &str, lower: &str, out: &mut Survey) {
    let rel = rel_of(abs, base);
    let ext = Path::new(name)
        .extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();

    // 引擎特征（不要求文件能被我们解析，只作为 probe 证据）
    if lower.starts_with("agt") && lower.ends_with(".dll") {
        out.has_agtk_dll = true;
        out.dll_hits.push(name.to_string());
    }
    if lower.starts_with("mozjs") && lower.ends_with(".dll") {
        out.has_mozjs_dll = true;
        out.dll_hits.push(name.to_string());
    }
    if ext == "agtb" {
        out.has_agtb = true;
        out.agtb_files.push(rel.clone());
    }
    if ext == "agsproj" {
        out.has_agsproj = true;
        out.agsproj_files.push(rel.clone());
    }

    // 能力边界：扩展名不在白名单 = 不认识的二进制，明确标注，不读内容
    if !TEXT_EXTS.contains(&ext.as_str()) {
        out.skipped.push(Skipped {
            rel,
            reason: format!(
                "{}: 不识别的资源（扩展名 .{}），按二进制跳过，不猜字节",
                sdk::E_UNSUPPORTED_VARIANT,
                if ext.is_empty() { "无" } else { ext.as_str() }
            ),
        });
        return;
    }

    let bytes = match fs::read(abs) {
        Ok(b) => b,
        Err(e) => {
            out.skipped.push(Skipped {
                rel,
                reason: format!("{}: 读取失败 {e}", sdk::E_IO),
            });
            return;
        }
    };

    let (text, _) = match decode_text(&bytes) {
        Ok(v) => v,
        Err(reason) => {
            out.skipped.push(Skipped { rel, reason });
            return;
        }
    };

    // *.agsproj / *.json 按 JSON 解析；解析失败时退回文本行，不让一个坏文件
    // 拖垮整次调用（仍记一条说明到 skipped 之外的地方由调用方按需上报）。
    let kind = if is_json_ext(&ext) {
        match serde_json::from_str::<serde_json::Value>(&text) {
            Ok(_) => ResourceKind::Json,
            Err(_) => ResourceKind::Text,
        }
    } else {
        ResourceKind::Text
    };

    out.resources.push(Resource {
        rel,
        abs: abs.to_path_buf(),
        kind,
        size: bytes.len() as u64,
    });
}

/// 递归勘察游戏目录。只读，绝不写任何文件。
pub fn survey(game_dir: &Path) -> Survey {
    let mut out = Survey::default();
    walk(game_dir, game_dir, &mut out);
    out.resources.sort_by(|a, b| a.rel.cmp(&b.rel));
    out.skipped.sort_by(|a, b| a.rel.cmp(&b.rel));
    out
}

/// 由勘察结果推导变体标签，probe 与 unpack 共用同一口径。
pub fn variant_of(s: &Survey) -> &'static str {
    if s.has_agtb {
        "agtb-project"
    } else if s.has_agsproj {
        "agsproj-project"
    } else if s.has_agtk_dll || s.has_mozjs_dll {
        "runtime-dll"
    } else if s.has_data_dir {
        "loose-data"
    } else {
        "unknown"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decode_text_strips_bom_and_reports_it() {
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice("こんにちは".as_bytes());
        let (text, bom) = decode_text(&bytes).unwrap();
        assert_eq!(text, "こんにちは");
        assert!(bom);
    }

    #[test]
    fn decode_text_rejects_binary_and_utf16() {
        assert!(decode_text(&[b'a', 0, b'b']).is_err());
        assert!(decode_text(&[0xFF, 0xFE, b'a', 0]).is_err());
        assert!(decode_text(&[0x80, 0x81]).is_err());
    }

    #[test]
    fn survey_classifies_text_json_and_binary() {
        let tmp = std::env::temp_dir().join(format!("bakin-resource-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("Data")).unwrap();
        fs::write(tmp.join("Data").join("main.json"), "{\"text\":\"OK\"}").unwrap();
        fs::write(tmp.join("Data").join("lines.txt"), "hello").unwrap();
        fs::write(tmp.join("Game.agtb"), [0u8, 1, 2]).unwrap();
        let s = survey(&tmp);
        assert_eq!(s.resources.len(), 2);
        let json = s.resources.iter().find(|r| r.rel == "Data/main.json").unwrap();
        let text = s.resources.iter().find(|r| r.rel == "Data/lines.txt").unwrap();
        assert_eq!(json.kind, ResourceKind::Json);
        assert_eq!(text.kind, ResourceKind::Text);
        assert!(s.has_agtb);
        assert!(s.has_data_dir);
        assert!(s.skipped.iter().any(|x| x.reason.contains(sdk::E_UNSUPPORTED_VARIANT)));
        assert_eq!(variant_of(&s), "agtb-project");
        let _ = fs::remove_dir_all(&tmp);
    }
}

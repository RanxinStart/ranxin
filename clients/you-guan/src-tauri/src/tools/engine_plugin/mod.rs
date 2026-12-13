//! 引擎插件宿主
//!
//! 职责边界（这套体系的核心约束）：
//! - **插件**只负责认识某个引擎：探测、解包、取词、回写的数据变换
//! - **宿主**负责动这个游戏：进程生命周期、工作目录、备份、回滚、超时、崩溃隔离
//!
//! 插件是独立可执行文件，宿主通过 stdin/stdout 的 NDJSON 协议调用它。
//! 一次调用 = 一个进程，插件崩溃不会影响宿主，也不会留下状态。
//! 契约定义见 `plugins/sdk`，规范文档见 `docs/standards/engine-plugin-api.md`。

pub mod commands;
pub mod host;
pub mod install;

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

use youguan_plugin_sdk as sdk;

/// 能力目录：UI 据此决定哪些入口可用。
///
/// 这是**面向用户的能力**，不是插件内部的 RPC 方法。插件在清单里用 `provides`
/// 声明自己做得到哪些事；UI 只认这套 id，不认 `collect` / `apply` 之类的实现细节。
pub const FEATURES: &[(&str, &str, &str)] = &[
    // id, 名称, 分组
    ("engine.probe", "识别引擎", "引擎"),
    ("archive.unpack", "解包资源", "引擎"),
    ("translate.live", "实时翻译", "翻译"),
    ("translate.file", "文件翻译", "翻译"),
    ("editor.dashboard", "仪表盘", "编辑器"),
    ("editor.actors", "角色", "编辑器"),
    ("editor.items", "物品", "编辑器"),
    ("editor.maps", "地图", "编辑器"),
    ("editor.variables", "变量", "编辑器"),
    ("editor.switches", "开关", "编辑器"),
    ("editor.events", "事件", "编辑器"),
    ("editor.console", "控制台", "编辑器"),
    ("editor.shortcuts", "快捷键", "编辑器"),
];

pub fn feature_catalog() -> Value {
    Value::Array(
        FEATURES
            .iter()
            .map(|(id, label, group)| json!({ "id": id, "label": label, "group": group }))
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manifest(caps: &[&str], provides: &[&str]) -> sdk::Manifest {
        sdk::Manifest {
            id: "t".into(),
            name: "T".into(),
            version: "0".into(),
            api_version: sdk::API_VERSION,
            description: String::new(),
            engines: vec![],
            capabilities: caps.iter().map(|s| s.to_string()).collect(),
            provides: provides.iter().map(|s| s.to_string()).collect(),
            channel: "process".into(),
            lifecycle: "manual".into(),
            entry: sdk::EntrySpec { kind: "exe".into(), path: "x".into() },
        }
    }

    #[test]
    fn provides_prefers_explicit_list() {
        let m = manifest(&["collect"], &["translate.file", "editor.maps"]);
        assert_eq!(resolve_provides(&m), vec!["translate.file", "editor.maps"]);
    }

    #[test]
    fn provides_derived_from_capabilities_for_old_plugins() {
        let m = manifest(&["probe", "unpack", "collect", "apply"], &[]);
        let got = resolve_provides(&m);
        assert!(got.contains(&"engine.probe".to_string()));
        assert!(got.contains(&"archive.unpack".to_string()));
        // collect / apply 都归到文件翻译，去重后只出现一次
        assert_eq!(got.iter().filter(|x| *x == "translate.file").count(), 1);
    }

    #[test]
    fn channel_defaults_to_process_and_normalizes_unknown() {
        let base = r#"{"id":"x","name":"X","version":"0","apiVersion":1,"entry":{"kind":"exe","path":"x.exe"}}"#;
        let m: sdk::Manifest = serde_json::from_str(base).unwrap();
        assert_eq!(m.channel(), "process", "缺省必须是 process");

        let live = base.replace(r#""apiVersion":1"#, r#""apiVersion":1,"channel":"live""#);
        let m: sdk::Manifest = serde_json::from_str(&live).unwrap();
        assert_eq!(m.channel(), "live");

        let weird = base.replace(r#""apiVersion":1"#, r#""apiVersion":1,"channel":"magic""#);
        let m: sdk::Manifest = serde_json::from_str(&weird).unwrap();
        assert_eq!(m.channel(), "process", "未知通道按 process 处理");
    }

    /// cirno-js 不再保留 id：插件目录里出现就能加载，channel 原样带出来
    #[test]
    fn discover_loads_live_channel_plugin_and_rejects_duplicate_id() {
        let root = std::env::temp_dir().join(format!("yg_discover_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let make = |name: &str, channel: &str| {
            let dir = root.join(name);
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join("entry.exe"), b"MZ").unwrap();
            std::fs::write(
                dir.join("plugin.json"),
                format!(
                    r#"{{"id":"cirno-js","name":"N","version":"0","apiVersion":1,
                        "capabilities":["probe"],"channel":"{channel}",
                        "provides":["engine.probe","translate.live"],
                        "entry":{{"kind":"exe","path":"entry.exe"}}}}"#
                ),
            )
            .unwrap();
            dir
        };
        make("a", "live");
        make("b", "process");

        // discover 还会扫 cwd 附近的 plugins/（测试时是仓库根），所以只看本次临时目录
        let (found, rejected) = discover(Some(root.clone()));
        let hits: Vec<_> = found
            .iter()
            .filter(|p| p.id() == "cirno-js" && p.dir.starts_with(&root))
            .collect();
        assert_eq!(hits.len(), 1, "同 id 先到先得");
        assert_eq!(hits[0].manifest.channel(), "live");
        assert_eq!(hits[0].to_json()["channel"], "live");
        assert!(rejected
            .iter()
            .any(|r| r["dir"].as_str().unwrap().starts_with(root.to_string_lossy().as_ref())
                && r["reason"].as_str().unwrap().contains("已加载")));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn feature_catalog_ids_are_unique() {
        let mut ids: Vec<&str> = FEATURES.iter().map(|(id, _, _)| *id).collect();
        let n = ids.len();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), n);
    }
}

/// 清单里没写 `provides` 时，按旧的 `capabilities`（RPC 方法名）推导，
/// 保证老插件不改 plugin.json 也能被能力表识别。
pub fn resolve_provides(manifest: &sdk::Manifest) -> Vec<String> {
    if !manifest.provides.is_empty() {
        return manifest.provides.clone();
    }
    let mut out: Vec<String> = Vec::new();
    for c in &manifest.capabilities {
        let id = match c.as_str() {
            "probe" => Some("engine.probe"),
            "unpack" => Some("archive.unpack"),
            "collect" | "apply" => Some("translate.file"),
            _ => None,
        };
        if let Some(id) = id {
            if !out.iter().any(|x| x == id) {
                out.push(id.to_string());
            }
        }
    }
    out
}

/// 一个已通过校验、可被调用的插件
#[derive(Debug, Clone)]
pub struct PluginRecord {
    pub manifest: sdk::Manifest,
    pub dir: PathBuf,
    pub exe: PathBuf,
}

impl PluginRecord {
    pub fn id(&self) -> &str {
        &self.manifest.id
    }

    pub fn supports(&self, capability: &str) -> bool {
        self.manifest.capabilities.iter().any(|c| c == capability)
    }

    pub fn to_json(&self) -> Value {
        json!({
            "id": self.manifest.id,
            "name": self.manifest.name,
            "version": self.manifest.version,
            "apiVersion": self.manifest.api_version,
            "description": self.manifest.description,
            "engines": self.manifest.engines,
            "capabilities": self.manifest.capabilities,
            "provides": resolve_provides(&self.manifest),
            // 能力通道：process = 本进程 RPC；live = 游戏内运行时（注入后起 HTTP 服务）
            "channel": self.manifest.channel(),
            // 生命周期：managed = 宿主托管启动准备与退出还原；manual = 用户手动安装
            "lifecycle": self.manifest.lifecycle(),
            "dir": self.dir.to_string_lossy(),
            "exe": self.exe.to_string_lossy(),
        })
    }
}

/// 解析插件入口。清单里写 `target/release/x.exe` 时，找不到就回落到 `target/debug`，
/// 这样开发期不用每次编 release。
fn resolve_exe(dir: &Path, entry: &sdk::EntrySpec) -> Option<PathBuf> {
    let direct = dir.join(&entry.path);
    if direct.is_file() {
        return Some(direct);
    }
    let base = Path::new(&entry.path).file_name()?.to_owned();
    for sub in ["target/release", "target/debug"] {
        let p = dir.join(sub).join(&base);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

/// 插件搜索路径，按优先级排列，去重后只保留存在的目录。
fn candidate_roots(app_plugins_dir: Option<PathBuf>) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();

    if let Ok(raw) = std::env::var("YOUGUAN_PLUGIN_DIRS") {
        for part in raw.split(';') {
            let p = part.trim();
            if !p.is_empty() {
                roots.push(PathBuf::from(p));
            }
        }
    }
    if let Some(p) = app_plugins_dir {
        roots.push(p);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            roots.push(dir.join("plugins"));
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        roots.push(cwd.join("plugins"));
        if let Some(parent) = cwd.parent() {
            roots.push(parent.join("plugins"));
        }
    }

    let mut seen: HashSet<PathBuf> = HashSet::new();
    roots.retain(|p| {
        if !p.is_dir() {
            return false;
        }
        let key = p.canonicalize().unwrap_or_else(|_| p.clone());
        seen.insert(key)
    });
    roots
}

/// 扫描所有插件根目录。返回（可用插件，被拒绝的插件及原因）。
/// 同一 id 只保留第一个（按根目录优先级），重复项记为 rejected。
pub fn discover(app_plugins_dir: Option<PathBuf>) -> (Vec<PluginRecord>, Vec<Value>) {
    let mut found: Vec<PluginRecord> = Vec::new();
    let mut rejected: Vec<Value> = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();

    for root in candidate_roots(app_plugins_dir) {
        let read = match std::fs::read_dir(&root) {
            Ok(r) => r,
            Err(_) => continue,
        };
        let mut dirs: Vec<PathBuf> = read.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        dirs.sort();

        for dir in dirs {
            let manifest_path = dir.join("plugin.json");
            if !manifest_path.is_file() {
                continue;
            }
            let dir_label = dir.to_string_lossy().to_string();

            let text = match std::fs::read_to_string(&manifest_path) {
                Ok(t) => t,
                Err(e) => {
                    rejected.push(json!({
                        "dir": dir_label,
                        "reason": format!("读取 plugin.json 失败: {e}"),
                    }));
                    continue;
                }
            };

            let manifest: sdk::Manifest = match serde_json::from_str(&text) {
                Ok(m) => m,
                Err(e) => {
                    rejected.push(json!({ "dir": dir_label, "reason": format!("plugin.json 解析失败: {e}") }));
                    continue;
                }
            };

            if manifest.api_version != sdk::API_VERSION {
                rejected.push(json!({
                    "id": manifest.id,
                    "dir": dir_label,
                    "reason": format!(
                        "契约版本不匹配：插件 {}，宿主 {}",
                        manifest.api_version,
                        sdk::API_VERSION
                    ),
                }));
                continue;
            }

            if !seen_ids.insert(manifest.id.clone()) {
                rejected.push(json!({
                    "id": manifest.id,
                    "dir": dir_label,
                    "reason": "同一 id 的插件已加载（先到先得）",
                }));
                continue;
            }

            let exe = match resolve_exe(&dir, &manifest.entry) {
                Some(p) => p,
                None => {
                    rejected.push(json!({
                        "id": manifest.id,
                        "dir": dir_label,
                        "reason": format!("入口不存在：{}（也未在 target/release 或 target/debug 找到）", manifest.entry.path),
                    }));
                    continue;
                }
            };

            found.push(PluginRecord { manifest, dir, exe });
        }
    }

    (found, rejected)
}

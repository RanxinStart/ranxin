//! 引擎补丁的安装 / 还原 —— **宿主侧唯一的破坏性动作**
//!
//! 插件只产出字节，落盘由这里做。所有写操作都围绕一个可逆清单：
//!
//! ```text
//! 安装：.youguan-install.json（先写，作为"我动过这个目录"的凭据）
//!       Data/Cirno.rvdata2      原脚本 + 翻译加载器
//!       Data/Cirno.trs.txt      翻译表
//!       Game.ini.youguan.bak    Game.ini 的原始字节
//!       Game.ini                Scripts= 改指向 Cirno.rvdata2
//! 还原：备份覆盖回 Game.ini → 删两个数据文件 → 删备份与清单
//! ```
//!
//! 两个刻意的设计：
//! 1. **清单最先写**。任何一步之后进程挂掉，还原都还能做（数据文件缺失时跳过）。
//! 2. **Game.ini 只改一个值，逐字节保留其余内容**。ini 可能是 ANSI/Shift-JIS，
//!    重新生成文本会毁掉日文注释与键序，所以按字节切片替换。
//!
//! 运行库文件名的耦合点：`TRS_REL` 必须与 `plugins/vxace/src/loader.rb` 里的
//! `TRS_PATH` 一致，否则加载器读不到翻译表（游戏能跑，但一个字都不翻）。

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// 安装清单文件名（放在游戏目录根部）
pub const MANIFEST: &str = ".youguan-install.json";
/// Game.ini 的原始字节备份
pub const INI_BACKUP: &str = "Game.ini.youguan.bak";
/// 补丁文件（相对游戏目录，正斜杠）
pub const ARTIFACT_REL: &str = "Data/Cirno.rvdata2";
pub const TRS_REL: &str = "Data/Cirno.trs.txt";
/// 清单版本
const MANIFEST_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallManifest {
    pub version: u32,
    /// Unix 秒
    pub installed_at: u64,
    pub game_dir: String,
    /// 安装进去的文件（相对路径，正斜杠）
    pub files: Vec<String>,
    pub ini_key: String,
    pub original_value: Option<String>,
    pub patched_value: String,
    /// 备份文件名（相对路径），None 表示没做备份
    pub ini_backup: Option<String>,
    /// 被修改的 ini 文件名（默认 Game.ini）。非 RGSS 引擎可能用别的配置
    #[serde(default = "default_ini_file")]
    pub ini_file: String,
    /// 发起安装的插件 id，仅用于报告
    #[serde(default)]
    pub plugin_id: String,
    /// 安装时覆盖了原有文件：相对路径 → 备份文件名。还原时先恢复再删
    #[serde(default)]
    pub replaced: Vec<ReplacedFile>,
    /// 宿主托管：启动前自动安装、退出后自动还原。
    /// 手动安装（用户点按钮）保持 false —— 那种补丁是用户明确要留着的，不能悄悄删。
    #[serde(default)]
    pub managed_by_host: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplacedFile {
    /// 游戏内的相对路径
    pub to: String,
    /// 原始字节的备份文件名（游戏根目录）
    pub backup: String,
}

fn default_ini_file() -> String {
    "Game.ini".to_string()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallReport {
    pub installed: bool,
    pub files: Vec<String>,
    pub ini_key: String,
    pub original_value: Option<String>,
    pub patched_value: String,
    pub backup: Option<String>,
    pub manifest: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreReport {
    pub restored: bool,
    pub ini_restored: bool,
    pub removed: Vec<String>,
    pub warnings: Vec<String>,
}

fn manifest_path(game_dir: &Path) -> PathBuf {
    game_dir.join(MANIFEST)
}

pub fn read_manifest(game_dir: &Path) -> Option<InstallManifest> {
    let raw = fs::read(manifest_path(game_dir)).ok()?;
    serde_json::from_slice(&raw).ok()
}

/// 校验计划里的相对路径：必须留在游戏目录内，不接受绝对路径、盘符、UNC 与 `..`。
/// 具体允许哪些文件由清单决定（清单是安装时写的，不是插件运行时给的字符串）。
fn plan_rel(rel: &str) -> Option<PathBuf> {
    let p = Path::new(rel);
    if p.is_absolute() || rel.starts_with('/') || rel.contains("..") || rel.contains(':') || rel.starts_with('\\') {
        return None;
    }
    // 统一成正斜杠，避免 Windows 反斜杠绕过检查
    if rel.contains('\\') {
        return None;
    }
    Some(PathBuf::from(rel))
}

/// 只允许删除**我们自己装的**那两个文件。
///
/// 早先的实现是"只要在 Data/ 下且不含 `..` 就放行"，但清单是磁盘上的 JSON，
/// 任何人都能改；只要把它改成 `Data/Scripts.rvdata2`，点一次"还原"就会把
/// 游戏原脚本删掉。改成白名单之后，清单被篡改最多是"删不掉"，不会误删。
fn safe_rel(rel: &str) -> Option<PathBuf> {
    if rel == ARTIFACT_REL || rel == TRS_REL {
        Some(PathBuf::from(rel))
    } else {
        None
    }
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn is_space(b: u8) -> bool {
    b == b' ' || b == b'\t'
}

/// 按字节把 `key=value` 这一行的值换掉，**其余字节原样保留**。
///
/// 只认行首（允许 BOM、缩进）；行尾的 `\r\n` 或 `\n` 原样带回。
/// 返回替换后的完整内容；找不到这一行就报错（宁可不装，也不猜）。
pub fn patch_ini_value(bytes: &[u8], key: &str, value: &str) -> Result<Vec<u8>, String> {
    let key_b = key.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len() + value.len() + 8);
    let mut done = false;

    for chunk in bytes.split_inclusive(|b| *b == b'\n') {
        if !done {
            let mut j = 0usize;
            if chunk.starts_with(&[0xEF, 0xBB, 0xBF]) {
                j = 3;
            }
            while j < chunk.len() && is_space(chunk[j]) {
                j += 1;
            }
            let rest = &chunk[j..];
            if rest.len() > key_b.len()
                && rest[..key_b.len()].eq_ignore_ascii_case(key_b)
            {
                let after = &rest[key_b.len()..];
                let mut k = 0usize;
                while k < after.len() && is_space(after[k]) {
                    k += 1;
                }
                if after.get(k) == Some(&b'=') {
                    // 值到行尾终止符为止
                    let mut end = chunk.len();
                    while end > j && (chunk[end - 1] == b'\n' || chunk[end - 1] == b'\r') {
                        end -= 1;
                    }
                    out.extend_from_slice(&chunk[..j]);
                    out.extend_from_slice(key_b);
                    out.push(b'=');
                    out.extend_from_slice(value.as_bytes());
                    out.extend_from_slice(&chunk[end..]);
                    done = true;
                    continue;
                }
            }
        }
        out.extend_from_slice(chunk);
    }

    if !done {
        return Err(format!("Game.ini 里找不到 {key}= 这一行"));
    }
    Ok(out)
}

/// 读出 ini 里某个键的值（只用于报告与还原兜底）
pub fn read_ini_value(bytes: &[u8], key: &str) -> Option<String> {
    for chunk in bytes.split_inclusive(|b| *b == b'\n') {
        let mut j = 0usize;
        if chunk.starts_with(&[0xEF, 0xBB, 0xBF]) {
            j = 3;
        }
        while j < chunk.len() && is_space(chunk[j]) {
            j += 1;
        }
        let rest = &chunk[j..];
        if rest.len() > key.len() && rest[..key.len()].eq_ignore_ascii_case(key.as_bytes()) {
            let after = &rest[key.len()..];
            let mut k = 0usize;
            while k < after.len() && is_space(after[k]) {
                k += 1;
            }
            if after.get(k) == Some(&b'=') {
                let mut end = chunk.len();
                while end > 0 && (chunk[end - 1] == b'\n' || chunk[end - 1] == b'\r') {
                    end -= 1;
                }
                let start = j + key.len() + k + 1;
                if start <= end {
                    return Some(String::from_utf8_lossy(&chunk[start..end]).to_string());
                }
                return Some(String::new());
            }
        }
    }
    None
}

pub fn install(
    game_dir: &Path,
    artifact: &Path,
    trs: &Path,
    script_value: &str,
) -> Result<InstallReport, String> {
    let game_dir = game_dir
        .canonicalize()
        .map_err(|e| format!("游戏目录不存在: {} ({e})", game_dir.display()))?;
    let ini = game_dir.join("Game.ini");
    if !ini.is_file() {
        return Err(format!("不是 RGSS 游戏目录（缺 Game.ini）: {}", game_dir.display()));
    }
    if !game_dir.join("Data").is_dir() {
        return Err(format!("缺 Data 目录: {}", game_dir.display()));
    }
    if manifest_path(&game_dir).exists() {
        return Err("这个游戏已安装过补丁，请先还原再安装".to_string());
    }
    if game_dir.join(INI_BACKUP).exists() {
        return Err(format!(
            "发现残留备份 {INI_BACKUP} 但没有安装清单，请手动确认后再操作"
        ));
    }

    for rel in [ARTIFACT_REL, TRS_REL] {
        if game_dir.join(rel).exists() {
            return Err(format!(
                "{rel} 已存在但没有安装清单，可能上次没清理干净，请手动确认后再操作"
            ));
        }
    }

    let art_bytes = fs::read(artifact)
        .map_err(|e| format!("读工件失败 {}: {e}", artifact.display()))?;
    if art_bytes.len() < 2 || art_bytes[0] != 0x04 || art_bytes[1] != 0x08 {
        return Err(format!(
            "工件不是 Marshal 4.8 数据（头 {:02X?}），拒绝安装",
            &art_bytes[..2.min(art_bytes.len())]
        ));
    }
    // 末段的段名以明文存在流里，可以当作指纹：装错文件（比如误传 Map001.rvdata2）
    // 会在这里被挡住，而不是等游戏起不来才发现
    const FINGERPRINT: &[u8] = b"CirnoTRS";
    if !art_bytes
        .windows(FINGERPRINT.len())
        .any(|w| w == FINGERPRINT)
    {
        return Err("工件里找不到 CirnoTRS 段，不像本工具生成的补丁".to_string());
    }

    let trs_bytes = fs::read(trs).map_err(|e| format!("读翻译表失败 {}: {e}", trs.display()))?;
    if trs_bytes.is_empty() {
        return Err("翻译表是空文件，拒绝安装".to_string());
    }

    let ini_bytes = fs::read(&ini).map_err(|e| format!("读 Game.ini 失败: {e}"))?;
    let original = read_ini_value(&ini_bytes, "Scripts");
    let patched = patch_ini_value(&ini_bytes, "Scripts", script_value)?;

    let files = vec![ARTIFACT_REL.to_string(), TRS_REL.to_string()];
    let manifest = InstallManifest {
        version: MANIFEST_VERSION,
        installed_at: now_secs(),
        game_dir: game_dir.to_string_lossy().to_string(),
        files: files.clone(),
        ini_key: "Scripts".to_string(),
        original_value: original.clone(),
        patched_value: script_value.to_string(),
        ini_backup: Some(INI_BACKUP.to_string()),
        ini_file: default_ini_file(),
        plugin_id: "vxace".to_string(),
        replaced: Vec::new(),
        managed_by_host: false,
    };

    let mut warnings: Vec<String> = Vec::new();

    // 1. 清单先落盘：从这个点起，任何中断都可以还原
    let mraw = serde_json::to_vec_pretty(&manifest)
        .map_err(|e| format!("序列化清单失败: {e}"))?;
    fs::write(manifest_path(&game_dir), &mraw).map_err(|e| format!("写清单失败: {e}"))?;

    // 2. 数据文件
    let data = game_dir.join("Data");
    fs::write(data.join("Cirno.rvdata2"), &art_bytes)
        .map_err(|e| format!("写 Cirno.rvdata2 失败: {e}"))?;
    fs::write(data.join("Cirno.trs.txt"), &trs_bytes)
        .map_err(|e| format!("写 Cirno.trs.txt 失败: {e}"))?;

    // 3. 备份 + 改写 ini（最后一步，才是真正"生效"）
    fs::write(game_dir.join(INI_BACKUP), &ini_bytes)
        .map_err(|e| format!("备份 Game.ini 失败: {e}"))?;
    if let Err(e) = fs::write(&ini, &patched) {
        // ini 没写成，但备份与数据文件都在，交给还原兜底
        return Err(format!("写 Game.ini 失败: {e}（清单已写入，可执行还原）"));
    }

    if original.as_deref() != Some(script_value) {
        warnings.push(format!(
            "Scripts 从 {:?} 改为 {:?}",
            original.clone().unwrap_or_default(),
            script_value
        ));
    }

    Ok(InstallReport {
        installed: true,
        files,
        ini_key: "Scripts".to_string(),
        original_value: original,
        patched_value: script_value.to_string(),
        backup: Some(INI_BACKUP.to_string()),
        manifest: MANIFEST.to_string(),
        warnings,
    })
}

/// 通用安装：按插件 `apply` 给出的计划落盘。
///
/// 计划形如：
/// ```json
/// { "copy": [{"from":"<工作目录绝对路径>","to":"Data/Cirno.rvdata2"}],
///   "ini": {"file":"Game.ini","key":"Scripts","to":"Data\\Cirno.rvdata2"},
///   "pluginId": "vxace" }
/// ```
///
/// 安全边界与 RGSS 专用安装一致：
/// - `to` 只能是游戏目录内的相对路径（`plan_rel` 校验）
/// - `from` 不能位于游戏目录内（否则等于把游戏文件复制成自己）
/// - 目标已存在 → 先按字节备份，写进清单的 `replaced`，还原时恢复
/// - 清单**最先写**，任何一步中断都能还原
pub fn install_plan(game_dir: &Path, plan: &serde_json::Value) -> Result<InstallReport, String> {
    use serde_json::Value;

    let game_dir = game_dir
        .canonicalize()
        .map_err(|e| format!("游戏目录不存在: {} ({e})", game_dir.display()))?;

    if read_manifest(&game_dir).is_some() {
        return Err("这个游戏已安装过补丁，请先还原再安装".to_string());
    }

    let copies = plan
        .get("copy")
        .and_then(Value::as_array)
        .ok_or_else(|| "安装计划缺少 copy 数组".to_string())?;
    if copies.is_empty() {
        return Err("安装计划的 copy 是空的".to_string());
    }

    // 先全部校验，再写任何文件
    let mut staged: Vec<(PathBuf, PathBuf)> = Vec::new(); // (from, 游戏内绝对路径)
    for c in copies {
        let from_s = c.get("from").and_then(Value::as_str)
            .ok_or_else(|| "copy 项缺少 from".to_string())?;
        let to_s = c.get("to").and_then(Value::as_str)
            .ok_or_else(|| "copy 项缺少 to".to_string())?;
        let to_rel = plan_rel(to_s)
            .ok_or_else(|| format!("copy 目标路径不合法: {to_s}"))?;
        let from = PathBuf::from(from_s).canonicalize()
            .map_err(|e| format!("读工件失败 {from_s}: {e}"))?;
        if !from.is_file() {
            return Err(format!("工件不是文件: {}", from.display()));
        }
        // 游戏目录内的文件不能当工件源（防止自复制/路径混淆）
        if from.starts_with(&game_dir) {
            return Err(format!("工件不能位于游戏目录内: {}", from.display()));
        }
        let target = game_dir.join(&to_rel);
        if let Some(parent) = target.parent() {
            if !parent.starts_with(&game_dir) {
                return Err(format!("copy 目标逃出游戏目录: {to_s}"));
            }
        }
        staged.push((from, target));
    }

    // ini（可选）：非 RGSS 引擎可能没有 ini 或不改 ini
    let ini_spec = plan.get("ini").filter(|v| !v.is_null());
    let mut ini_file_name = String::new();
    let mut ini_key = String::new();
    let mut ini_to = String::new();
    let mut ini_original: Option<String> = None;
    let mut ini_bytes: Vec<u8> = Vec::new();
    let mut ini_patched: Vec<u8> = Vec::new();
    let mut ini_backup_name: Option<String> = None;
    if let Some(spec) = ini_spec {
        ini_file_name = spec.get("file").and_then(Value::as_str)
            .ok_or_else(|| "ini 计划缺少 file".to_string())?.to_string();
        if ini_file_name.contains(['/', '\\', ':']) || ini_file_name == ".." {
            return Err(format!("ini 文件名不合法: {ini_file_name}"));
        }
        ini_key = spec.get("key").and_then(Value::as_str)
            .ok_or_else(|| "ini 计划缺少 key".to_string())?.to_string();
        ini_to = spec.get("to").and_then(Value::as_str)
            .ok_or_else(|| "ini 计划缺少 to".to_string())?.to_string();
        let ini_path = game_dir.join(&ini_file_name);
        if !ini_path.is_file() {
            return Err(format!("找不到 {ini_file_name}"));
        }
        ini_bytes = fs::read(&ini_path).map_err(|e| format!("读 {ini_file_name} 失败: {e}"))?;
        ini_original = read_ini_value(&ini_bytes, &ini_key);
        ini_patched = patch_ini_value(&ini_bytes, &ini_key, &ini_to)?;
        ini_backup_name = Some(format!("{ini_file_name}.youguan.bak"));
        if game_dir.join(ini_backup_name.as_ref().unwrap()).exists() {
            return Err("发现残留 ini 备份但没有安装清单，请手动确认后再操作".to_string());
        }
    }

    // 迁移场景：目标文件现在的内容是「旧的注入版」，原件在别处（例如
    // `www/index.html.cirno.bak`）。计划可以显式指定备份来源，
    // 否则会把旧注入版当成原件备份，还原时还原不干净。
    let backup_sources: HashMap<String, String> = plan
        .get("backupSources")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|v| {
                    let to = v.get("to")?.as_str()?.to_string();
                    let from = v.get("from")?.as_str()?.to_string();
                    Some((to, from))
                })
                .collect()
        })
        .unwrap_or_default();

    // 目标冲突检查：已有文件必须能备份（记入 replaced），否则拒绝
    let mut replaced: Vec<ReplacedFile> = Vec::new();
    for (_from, target) in &staged {
        if target.exists() {
            let rel = target.strip_prefix(&game_dir).unwrap().to_string_lossy().replace('\\', "/");
            // 用完整相对路径生成备份名，避免 Data/a.ks 与 Other/a.ks 的备份互相覆盖
            let backup = format!("{}.youguan.bak", rel.replace('/', "__"));
            if game_dir.join(&backup).exists() {
                return Err(format!("已有备份 {backup}，拒绝覆盖"));
            }
            replaced.push(ReplacedFile { to: rel, backup });
        }
    }

    // files 只记录"新写入、还原时应删除"的文件。被覆盖的原有文件进 replaced，
    // 还原时用备份恢复，绝不能当成待删文件（否则会把刚恢复的归档删掉）。
    let replaced_targets: Vec<String> = replaced.iter().map(|r| r.to.clone()).collect();
    let files: Vec<String> = staged
        .iter()
        .map(|(_, t)| t.strip_prefix(&game_dir).unwrap().to_string_lossy().replace('\\', "/"))
        .filter(|rel| !replaced_targets.iter().any(|r| r == rel))
        .collect();

    let manifest = InstallManifest {
        version: MANIFEST_VERSION + 1,
        installed_at: now_secs(),
        game_dir: game_dir.to_string_lossy().to_string(),
        files: files.clone(),
        ini_key: ini_key.clone(),
        original_value: ini_original.clone(),
        patched_value: ini_to.clone(),
        ini_backup: ini_backup_name.clone(),
        ini_file: if ini_file_name.is_empty() { default_ini_file() } else { ini_file_name.clone() },
        plugin_id: plan.get("pluginId").and_then(Value::as_str).unwrap_or("").to_string(),
        replaced: replaced.clone(),
        // 生命周期层在调用前注入 managedByHost；手动安装的计划没有这个字段
        managed_by_host: plan.get("managedByHost").and_then(Value::as_bool).unwrap_or(false),
    };

    let mut warnings: Vec<String> = Vec::new();
    // 1. 清单最先落盘
    let mraw = serde_json::to_vec_pretty(&manifest)
        .map_err(|e| format!("序列化清单失败: {e}"))?;
    fs::write(manifest_path(&game_dir), &mraw).map_err(|e| format!("写清单失败: {e}"))?;

    // 2. 被覆盖的原文件先备份
    for rep in &replaced {
        // 有 backupSources 就用它指定的原件，没写才读目标当前内容
        let src_rel = backup_sources.get(&rep.to).map(String::as_str).unwrap_or(rep.to.as_str());
        let src = game_dir.join(plan_rel(src_rel).unwrap());
        let bytes = fs::read(&src).map_err(|e| format!("备份 {} 失败: {e}", src_rel))?;
        fs::write(game_dir.join(plan_rel(&rep.backup).unwrap()), bytes)
            .map_err(|e| format!("写备份 {} 失败: {e}", rep.backup))?;
        warnings.push(format!("覆盖了原有文件 {}，已备份为 {}", rep.to, rep.backup));
    }

    // 3. 工件落盘
    for (from, target) in &staged {
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
        }
        let bytes = fs::read(from).map_err(|e| format!("读工件失败: {e}"))?;
        fs::write(target, bytes).map_err(|e| format!("写 {} 失败: {e}", target.display()))?;
    }

    // 4. ini 备份 + 改写（最后一步才生效）
    if let Some(backup) = &ini_backup_name {
        fs::write(game_dir.join(backup), &ini_bytes)
            .map_err(|e| format!("备份 ini 失败: {e}"))?;
        let ini_path = game_dir.join(&ini_file_name);
        if let Err(e) = fs::write(&ini_path, &ini_patched) {
            return Err(format!("写 ini 失败: {e}（清单已写入，可执行还原）"));
        }
        if ini_original.as_deref() != Some(ini_to.as_str()) {
            warnings.push(format!("{} 的 {} 从 {:?} 改为 {:?}",
                ini_file_name, ini_key, ini_original.clone().unwrap_or_default(), ini_to));
        }
    }

    Ok(InstallReport {
        installed: true,
        files,
        ini_key,
        original_value: ini_original,
        patched_value: ini_to,
        backup: ini_backup_name,
        manifest: MANIFEST.to_string(),
        warnings,
    })
}

pub fn restore(game_dir: &Path) -> Result<RestoreReport, String> {
    let game_dir = game_dir
        .canonicalize()
        .map_err(|e| format!("游戏目录不存在: {} ({e})", game_dir.display()))?;
    let Some(manifest) = read_manifest(&game_dir) else {
        return Ok(RestoreReport {
            restored: false,
            ini_restored: false,
            removed: Vec::new(),
            warnings: vec!["没有安装记录，未做任何改动".to_string()],
        });
    };

    let mut warnings: Vec<String> = Vec::new();
    let mut removed: Vec<String> = Vec::new();

    // 1. Game.ini：优先用备份（逐字节还原），没有备份才按记录改回
    let ini = game_dir.join(&manifest.ini_file);
    let backup = manifest
        .ini_backup
        .as_deref()
        .and_then(safe_rel_allow_root)
        .map(|p| game_dir.join(p));
    let mut ini_restored = false;
    match backup.as_ref().filter(|p| p.is_file()) {
        Some(bp) => {
            let bytes = fs::read(bp).map_err(|e| format!("读备份失败: {e}"))?;
            fs::write(&ini, bytes).map_err(|e| format!("还原 Game.ini 失败: {e}"))?;
            ini_restored = true;
        }
        _ => {
            if let Some(orig) = &manifest.original_value {
                if let Ok(cur) = fs::read(&ini) {
                    match patch_ini_value(&cur, &manifest.ini_key, orig) {
                        Ok(fixed) => {
                            fs::write(&ini, fixed)
                                .map_err(|e| format!("还原 Game.ini 失败: {e}"))?;
                            ini_restored = true;
                        }
                        Err(e) => warnings.push(format!("改回 Scripts 失败: {e}")),
                    }
                }
            } else {
                warnings.push("既没有备份也没有原始值，Game.ini 未改动".to_string());
            }
        }
    }

    // 2a. 先恢复安装时被覆盖的原文件（通用计划）
    for rep in &manifest.replaced {
        let Some(rel) = plan_rel(&rep.to) else {
            warnings.push(format!("清单里的路径不合法，已跳过: {}", rep.to));
            continue;
        };
        let Some(backup_name) = safe_rel_allow_root(&rep.backup) else {
            warnings.push(format!("备份文件名不合法，已跳过: {}", rep.backup));
            continue;
        };
        let backup = game_dir.join(backup_name);
        if backup.is_file() {
            match fs::read(&backup).and_then(|b| fs::write(game_dir.join(rel), b)) {
                Ok(_) => {
                    let _ = fs::remove_file(&backup);
                    warnings.push(format!("已恢复 {}", rep.to));
                }
                Err(e) => warnings.push(format!("恢复 {} 失败: {e}", rep.to)),
            }
        }
    }

    // 2b. 删除补丁新增的文件。v1 清单只认两个白名单文件；v2 认清单自己记录的
    for rel in &manifest.files {
        let p = if manifest.version >= 2 {
            plan_rel(rel)
        } else {
            safe_rel(rel)
        };
        let Some(p) = p else {
            warnings.push(format!("清单里的路径不合法，已跳过: {rel}"));
            continue;
        };
        // 被恢复过的文件不再删
        if manifest.replaced.iter().any(|r| r.to == *rel) {
            continue;
        }
        let full = game_dir.join(p);
        if full.is_file() {
            match fs::remove_file(&full) {
                Ok(_) => removed.push(rel.clone()),
                Err(e) => warnings.push(format!("删除 {rel} 失败: {e}")),
            }
        }
    }

    // 3. 备份与清单
    if let Some(bp) = backup {
        if bp.is_file() {
            let _ = fs::remove_file(&bp);
        }
    }
    let _ = fs::remove_file(manifest_path(&game_dir));

    Ok(RestoreReport { restored: true, ini_restored, removed, warnings })
}

/// 备份文件名在游戏根目录（不在 Data/ 下），单独一个宽松校验
fn safe_rel_allow_root(rel: &str) -> Option<PathBuf> {
    if rel.contains("..") || rel.contains('/') || rel.contains('\\') || rel.contains(':') {
        return None;
    }
    Some(PathBuf::from(rel))
}

#[cfg(test)]
mod tests {
    use super::*;

    const INI: &[u8] = b"\xef\xbb\xbf[Game]\r\nRTP=Standard\r\nLibrary=System\\RGSS300.dll\r\nScripts=Data\\Scripts.rvdata2\r\nTitle=\x83^\x83\x43\x83g\x83\x8b\r\n";

    #[test]
    fn patch_only_touches_scripts_line() {
        let out = patch_ini_value(INI, "Scripts", "Data\\Cirno.rvdata2").unwrap();
        let s = String::from_utf8_lossy(&out);
        assert!(s.contains("Scripts=Data\\Cirno.rvdata2\r\n"), "实际: {s:?}");
        // 其余行、BOM、CRLF、Shift-JIS 字节都必须原样保留
        assert!(out.starts_with(&[0xEF, 0xBB, 0xBF]));
        assert!(s.contains("Library=System\\RGSS300.dll\r\n"));
        assert_eq!(out.len(), INI.len() + "Data\\Cirno.rvdata2".len() - "Data\\Scripts.rvdata2".len());
        assert!(out.ends_with(b"\x83\x8b\r\n"));
    }

    #[test]
    fn patch_is_idempotent_and_reversible() {
        let once = patch_ini_value(INI, "Scripts", "Data\\Cirno.rvdata2").unwrap();
        let twice = patch_ini_value(&once, "Scripts", "Data\\Cirno.rvdata2").unwrap();
        assert_eq!(once, twice);
        let back = patch_ini_value(&once, "Scripts", "Data\\Scripts.rvdata2").unwrap();
        assert_eq!(back, INI.to_vec());
    }

    #[test]
    fn patch_reports_missing_key() {
        let err = patch_ini_value(b"[Game]\nRTP=Standard\n", "Scripts", "x").unwrap_err();
        assert!(err.contains("找不到"), "{err}");
    }

    #[test]
    fn read_value_roundtrip() {
        assert_eq!(read_ini_value(INI, "Scripts").as_deref(), Some("Data\\Scripts.rvdata2"));
        assert_eq!(read_ini_value(INI, "Library").as_deref(), Some("System\\RGSS300.dll"));
        assert_eq!(read_ini_value(INI, "Nope"), None);
    }

    #[test]
    fn safe_rel_only_allows_our_two_files() {
        assert!(safe_rel(ARTIFACT_REL).is_some());
        assert!(safe_rel(TRS_REL).is_some());
        // 关键用例：清单被改成游戏原脚本时，绝不能删
        assert!(safe_rel("Data/Scripts.rvdata2").is_none());
        assert!(safe_rel("Data/Map001.rvdata2").is_none());
        assert!(safe_rel("../evil.txt").is_none());
        assert!(safe_rel("Data/../../evil").is_none());
        assert!(safe_rel("C:/Windows/x").is_none());
    }

    /// 端到端：装 → 拒绝重复装 → 还原（逐字节） → 再还原（幂等）。
    /// 全程在系统临时目录里造一个假游戏，不碰任何真实游戏目录。
    #[test]
    fn install_then_restore_is_byte_exact() {
        let root = std::env::temp_dir().join(format!("youguan-install-e2e-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let game = root.join("game");
        fs::create_dir_all(game.join("Data")).unwrap();
        fs::write(game.join("Game.ini"), INI).unwrap();

        let art = root.join("Cirno.rvdata2");
        let trs = root.join("Cirno.trs.txt");
        // 必须有 CirnoTRS 指纹，否则安装会被拒（见 install 的校验）
        let mut art_bytes = vec![0x04u8, 0x08, b'[', 0x00];
        art_bytes.extend_from_slice(b"CirnoTRS");
        fs::write(&art, &art_bytes).unwrap();
        fs::write(&trs, b"a\tb\n").unwrap();

        let before = fs::read(game.join("Game.ini")).unwrap();

        let rep = install(&game, &art, &trs, "Data\\Cirno.rvdata2").unwrap();
        assert!(rep.installed);
        assert_eq!(rep.original_value.as_deref(), Some("Data\\Scripts.rvdata2"));

        let now = fs::read(game.join("Game.ini")).unwrap();
        assert_eq!(
            read_ini_value(&now, "Scripts").as_deref(),
            Some("Data\\Cirno.rvdata2")
        );
        assert!(game.join("Data").join("Cirno.rvdata2").is_file());
        assert!(game.join("Data").join("Cirno.trs.txt").is_file());
        assert!(game.join(MANIFEST).is_file());
        assert!(read_manifest(&game).is_some());

        // 已装状态下重复安装必须被拒，避免把备份覆盖成"已改过的 ini"
        assert!(install(&game, &art, &trs, "Data\\Cirno.rvdata2").is_err());

        let r = restore(&game).unwrap();
        assert!(r.restored && r.ini_restored);
        assert_eq!(fs::read(game.join("Game.ini")).unwrap(), before);
        assert!(!game.join("Data").join("Cirno.rvdata2").exists());
        assert!(!game.join("Data").join("Cirno.trs.txt").exists());
        assert!(!game.join(MANIFEST).exists());
        assert!(!game.join(INI_BACKUP).exists());

        // 幂等：再还原一次不报错、不改动
        let r2 = restore(&game).unwrap();
        assert!(!r2.restored);
        assert_eq!(fs::read(game.join("Game.ini")).unwrap(), before);

        let _ = fs::remove_dir_all(&root);
    }

    fn fixture(tag: &str) -> (PathBuf, PathBuf, PathBuf) {
        let root = std::env::temp_dir()
            .join(format!("youguan-install-{}-{}", tag, std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let game = root.join("game");
        fs::create_dir_all(game.join("Data")).unwrap();
        fs::write(game.join("Game.ini"), INI).unwrap();
        let art = root.join("Cirno.rvdata2");
        let mut b = vec![0x04u8, 0x08, b'[', 0x00];
        b.extend_from_slice(b"CirnoTRS");
        fs::write(&art, b).unwrap();
        let trs = root.join("Cirno.trs.txt");
        fs::write(&trs, b"a\tb\n").unwrap();
        (game, art, trs)
    }

    #[test]
    fn install_plan_restores_overwritten_file() {
        let (game, _art, _trs) = fixture("plan");
        // 工作目录在游戏目录外
        let work = game.parent().unwrap().join("work");
        fs::create_dir_all(&work).unwrap();
        let new_file = work.join("new.txt");
        fs::write(&new_file, b"patched").unwrap();
        // 目标已存在 → 必须备份
        let existing = game.join("Data").join("existing.txt");
        fs::write(&existing, b"original").unwrap();

        let plan = serde_json::json!({
            "copy": [
                { "from": new_file.to_string_lossy(), "to": "Data/new.txt" },
                { "from": new_file.to_string_lossy(), "to": "Data/existing.txt" }
            ],
            "ini": { "file": "Game.ini", "key": "Scripts", "to": "Data\\Cirno.rvdata2" },
            "pluginId": "test"
        });
        let report = install_plan(&game, &plan).unwrap();
        // existing.txt 是"覆盖已有文件"：进 replaced（还原时用备份恢复），
        // 不进 files —— 否则还原会先恢复备份、再把恢复出来的文件删掉。
        assert_eq!(report.files, vec!["Data/new.txt"]);
        assert_eq!(fs::read(&existing).unwrap(), b"patched");
        assert_eq!(fs::read(game.join("Data__existing.txt.youguan.bak")).unwrap(), b"original");

        let rest = restore(&game).unwrap();
        assert!(rest.restored);
        assert_eq!(fs::read(&existing).unwrap(), b"original");
        assert!(!game.join("Data/new.txt").exists());
        assert!(!game.join(MANIFEST).exists());
        let _ = fs::remove_dir_all(game.parent().unwrap());
    }

    /// 迁移旧注入时必须从 `backupSources` 取原件，不能把「当前已注入的文件」当原件备份 ——
    /// 否则还原得到的是旧注入版，游戏目录永远回不到干净状态。
    #[test]
    fn install_plan_backup_source_points_at_pristine_file() {
        let (game, _art, _trs) = fixture("backup_src");
        let work = game.parent().unwrap().join("work");
        fs::create_dir_all(&work).unwrap();
        let patched = work.join("index.html");
        fs::write(&patched, b"new-inject").unwrap();

        let target = game.join("index.html");
        fs::write(&target, b"old-inject").unwrap();
        fs::write(game.join("index.html.cirno.bak"), b"pristine").unwrap();

        let plan = serde_json::json!({
            "copy": [{ "from": patched.to_string_lossy(), "to": "index.html" }],
            "ini": null,
            "cleanup": ["index.html.cirno.bak"],
            "backupSources": [{ "to": "index.html", "from": "index.html.cirno.bak" }],
            "pluginId": "cirno-js"
        });
        install_plan(&game, &plan).unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"new-inject");
        assert_eq!(
            fs::read(game.join("index.html.youguan.bak")).unwrap(),
            b"pristine",
            "备份内容必须来自 backupSources 指定的原件"
        );

        restore(&game).unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"pristine");
        let _ = fs::remove_dir_all(game.parent().unwrap());
    }

    #[test]
    fn install_plan_accepts_canonicalized_windows_path() {
        // 插件用 canonicalize 得到 \\?\D:/... 形式的路径（renpy/krkr 实测如此），
        // 宿主必须能照常读取，不能因为前缀把它当成非法路径。
        let (game, _art, _trs) = fixture("canon");
        let work = game.parent().unwrap().join("work");
        fs::create_dir_all(&work).unwrap();
        let f = work.join("a.rpy");
        fs::write(&f, b"e \"hi\"\n").unwrap();
        let canon = f.canonicalize().unwrap();
        let from_s = canon.to_string_lossy().to_string();
        if !from_s.starts_with("\\\\?\\") {
            // 非 Windows 或路径形式不同，跳过断言但仍验证能安装
            let plan = serde_json::json!({ "copy": [{ "from": from_s, "to": "game/a.rpy" }] });
            assert!(install_plan(&game, &plan).is_ok());
            let _ = fs::remove_dir_all(game.parent().unwrap());
            return;
        }
        assert!(from_s.starts_with("\\\\?\\"));
        let plan = serde_json::json!({ "copy": [{ "from": from_s, "to": "game/a.rpy" }] });
        let report = install_plan(&game, &plan).unwrap();
        assert_eq!(report.files, vec!["game/a.rpy"]);
        assert_eq!(fs::read(game.join("game/a.rpy")).unwrap(), b"e \"hi\"\n");
        let _ = fs::remove_dir_all(game.parent().unwrap());
    }

    #[test]
    fn install_plan_rejects_escape_and_self_copy() {
        let (game, art, trs) = fixture("escape");
        let work = game.parent().unwrap().join("work");
        fs::create_dir_all(&work).unwrap();
        let f = work.join("x.txt");
        fs::write(&f, b"x").unwrap();
        for bad in ["../evil.txt", "C:/evil.txt", "/evil.txt", "Data/sub/../evil.txt"] {
            let plan = serde_json::json!({ "copy": [{ "from": f.to_string_lossy(), "to": bad }] });
            let err = install_plan(&game, &plan).unwrap_err();
            assert!(err.contains("不合法"), "{bad} → {err}");
            assert!(!game.join(MANIFEST).exists());
        }
        // 工件不能来自游戏目录内
        let plan = serde_json::json!({
            "copy": [{ "from": art.to_string_lossy(), "to": "Data/x.txt" },
                     { "from": game.join("Game.ini").to_string_lossy(), "to": "Data/y.txt" }]
        });
        assert!(install_plan(&game, &plan).unwrap_err().contains("游戏目录内"));
        let _ = fs::remove_dir_all(game.parent().unwrap());
    }

    #[test]
    fn install_plan_without_ini_is_allowed() {
        let (game, _art, _trs) = fixture("noini");
        let work = game.parent().unwrap().join("work");
        fs::create_dir_all(&work).unwrap();
        let f = work.join("a.ks");
        fs::write(&f, b"hello").unwrap();
        let before = fs::read(game.join("Game.ini")).unwrap();
        let plan = serde_json::json!({ "copy": [{ "from": f.to_string_lossy(), "to": "Data/a.ks" }] });
        let report = install_plan(&game, &plan).unwrap();
        assert!(report.backup.is_none());
        assert_eq!(fs::read(game.join("Game.ini")).unwrap(), before);
        let _ = fs::remove_dir_all(game.parent().unwrap());
    }

    #[test]
    fn install_rejects_artifact_without_fingerprint() {
        let (game, _art, trs) = fixture("fp");
        let foreign = game.parent().unwrap().join("Map001.rvdata2");
        fs::write(&foreign, [0x04u8, 0x08, b'[', 0x00]).unwrap();
        let err = install(&game, &foreign, &trs, "Data\\Cirno.rvdata2").unwrap_err();
        assert!(err.contains("CirnoTRS"), "{err}");
        // 拒绝时不能留下任何痕迹
        assert!(!game.join(MANIFEST).exists());
        assert!(!game.join(ARTIFACT_REL).exists());
        let _ = fs::remove_dir_all(game.parent().unwrap());
    }

    #[test]
    fn install_refuses_when_target_already_present() {
        let (game, art, trs) = fixture("stale");
        fs::write(game.join(ARTIFACT_REL), b"leftover").unwrap();
        let err = install(&game, &art, &trs, "Data\\Cirno.rvdata2").unwrap_err();
        assert!(err.contains("已存在"), "{err}");
        assert!(!game.join(MANIFEST).exists());
        let _ = fs::remove_dir_all(game.parent().unwrap());
    }
}

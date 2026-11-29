use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    io::{Cursor, Read, Write},
    path::Path,
};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

pub const MAX_PACKAGE: usize = 16 * 1024 * 1024;
const MAX_FILES: usize = 256;
const MAX_EXPANDED: usize = 32 * 1024 * 1024;
const MAX_FILE: usize = 8 * 1024 * 1024;

#[derive(Debug, Deserialize)]
pub struct Metadata {
    pub name: String,
    pub description: String,
}

pub struct Package {
    pub info: Metadata,
    pub files: BTreeMap<String, Vec<u8>>,
}

pub fn sha256(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

pub fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name.split('-').all(|part| {
            !part.is_empty()
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
        })
}

pub fn valid_version(version: &str) -> bool {
    version.len() <= 64
        && version.split('.').count() == 3
        && version.split('.').all(|part| {
            part.parse::<u32>().is_ok()
                && (part == "0" || !part.starts_with('0'))
                && part.bytes().all(|byte| byte.is_ascii_digit())
        })
}

fn safe_path(path: &str) -> bool {
    path.len() <= 240
        && path.split('/').all(|part| {
            let base = part
                .split('.')
                .next()
                .unwrap_or_default()
                .to_ascii_uppercase();
            !part.is_empty()
                && part.len() <= 100
                && !part.starts_with('.')
                && !part.ends_with('.')
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.'))
                && !matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
                && !((base.starts_with("COM") || base.starts_with("LPT"))
                    && base.len() == 4
                    && base.as_bytes()[3].is_ascii_digit())
        })
}

pub fn read_package(bytes: &[u8]) -> Result<Package, String> {
    if bytes.is_empty() || bytes.len() > MAX_PACKAGE {
        return Err("技能包大小超出限制".into());
    }
    let mut zip = ZipArchive::new(Cursor::new(bytes)).map_err(|_| "无效的 ZIP 文件")?;
    if zip.len() > MAX_FILES {
        return Err("ZIP 文件条目过多".into());
    }
    let mut files = BTreeMap::new();
    let mut paths = BTreeMap::new();
    let mut entries = std::collections::HashSet::new();
    let mut remaining = MAX_EXPANDED;
    for index in 0..zip.len() {
        let entry = zip.by_index(index).map_err(|_| "无法读取 ZIP 条目")?;
        let path = entry
            .name()
            .strip_suffix('/')
            .unwrap_or(entry.name())
            .to_owned();
        let directory = entry.is_dir();
        let kind = entry.unix_mode().unwrap_or_default() & 0o170000;
        if !safe_path(&path)
            || entry.enclosed_name().is_none()
            || !(kind == 0 || kind == if directory { 0o040000 } else { 0o100000 })
        {
            return Err(format!("ZIP 含无效路径或链接：{path}"));
        }
        if !entries.insert(path.to_ascii_lowercase()) {
            return Err("ZIP 条目重名".into());
        }
        let mut prefix = String::new();
        let mut parts = path.split('/').peekable();
        while let Some(part) = parts.next() {
            if !prefix.is_empty() {
                prefix.push('/');
            }
            prefix.push_str(part);
            let key = prefix.to_ascii_lowercase();
            let is_directory = parts.peek().is_some() || directory;
            let previous = paths
                .entry(key)
                .or_insert_with(|| (prefix.clone(), is_directory));
            if previous.0 != prefix || previous.1 != is_directory {
                return Err("ZIP 路径冲突".into());
            }
        }
        if directory {
            continue;
        }
        let limit = remaining.min(MAX_FILE);
        if entry.size() > limit as u64 {
            return Err("解压后大小超出限制".into());
        }
        let mut data = Vec::new();
        entry
            .take(limit as u64 + 1)
            .read_to_end(&mut data)
            .map_err(|_| "ZIP 数据损坏")?;
        if data.len() > limit {
            return Err("解压后大小超出限制".into());
        }
        reject_private_key(&data)?;
        remaining -= data.len();
        files.insert(path, data);
    }
    if !files.contains_key("SKILL.md") {
        if let Some((root, _)) = files.keys().next().and_then(|path| path.split_once('/')) {
            let prefix = format!("{root}/");
            if files.keys().all(|path| path.starts_with(&prefix)) {
                files = files
                    .into_iter()
                    .map(|(path, data)| (path[prefix.len()..].to_owned(), data))
                    .collect();
            }
        }
    }
    let document = files.get("SKILL.md").ok_or("ZIP 根目录缺少 SKILL.md")?;
    if document.len() > 64 * 1024 {
        return Err("SKILL.md 超过 64 KiB".into());
    }
    let document = std::str::from_utf8(document).map_err(|_| "SKILL.md 必须是 UTF-8")?;
    let mut lines = document.lines();
    if lines.next() != Some("---") {
        return Err("SKILL.md 缺少 YAML frontmatter".into());
    }
    let yaml = lines
        .by_ref()
        .take_while(|line| *line != "---")
        .collect::<Vec<_>>()
        .join("\n");
    if lines.all(|line| line.trim().is_empty()) {
        return Err("SKILL.md 正文不能为空".into());
    }
    let info: Metadata =
        serde_yaml::from_str(&yaml).map_err(|_| "SKILL.md 需要 name 和 description")?;
    if !valid_name(&info.name)
        || info.description.trim().is_empty()
        || info.description.chars().count() > 1024
    {
        return Err("SKILL.md 的 name 或 description 不符合规范".into());
    }
    Ok(Package { info, files })
}

fn reject_private_key(data: &[u8]) -> Result<(), String> {
    if std::str::from_utf8(data).is_ok_and(|text| {
        text.lines().any(|line| {
            let line = line.trim();
            line.starts_with("-----BEGIN ") && line.ends_with("PRIVATE KEY-----")
        })
    }) {
        return Err("技能包包含私钥标记，请移除凭证后重试".into());
    }
    Ok(())
}

pub fn from_folder(files: BTreeMap<String, Vec<u8>>) -> Result<Vec<u8>, String> {
    if files.len() > MAX_FILES
        || files
            .iter()
            .any(|(path, data)| !safe_path(path) || data.len() > MAX_FILE)
    {
        return Err("目录含无效路径、超大文件或过多文件".into());
    }
    if !files.contains_key("SKILL.md") {
        return Err("目录根部缺少 SKILL.md".into());
    }
    pack_files(&files)
}

pub fn repack(package: &Package) -> Result<Vec<u8>, String> {
    pack_files(&package.files)
}

fn pack_files(files: &BTreeMap<String, Vec<u8>>) -> Result<Vec<u8>, String> {
    let mut out = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    for (path, bytes) in files {
        out.start_file(path, options)
            .map_err(|_| "无法生成 ZIP 文件")?;
        out.write_all(bytes).map_err(|_| "无法写入 ZIP 数据")?;
    }
    let bytes = out.finish().map_err(|_| "无法完成 ZIP 文件")?.into_inner();
    if bytes.len() > MAX_PACKAGE {
        return Err("生成的技能包超过大小限制".into());
    }
    Ok(bytes)
}

pub fn unpack(package: &Package, directory: &Path) -> std::io::Result<()> {
    for (path, bytes) in &package.files {
        let destination = directory.join(path);
        if let Some(parent) = destination.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut file = std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(destination)?;
        file.write_all(bytes)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_and_reject_unsafe_paths() {
        let files = [
            (
                "SKILL.md".into(),
                b"---\nname: hello\ndescription: Sample\n---\n# Hello".to_vec(),
            ),
            ("scripts/hello.ps1".into(), b"Write-Output hello".to_vec()),
        ]
        .into();
        let package = Package {
            info: Metadata {
                name: "hello".into(),
                description: "Sample".into(),
            },
            files,
        };
        let bytes = repack(&package).unwrap();
        assert_eq!(read_package(&bytes).unwrap().files, package.files);
        assert_eq!(repack(&read_package(&bytes).unwrap()).unwrap(), bytes);
        assert!(!safe_path("scripts/../escape"));
        assert!(!safe_path("scripts/CON.txt"));
        assert!(!safe_path("scripts\\escape"));
        assert!(!safe_path("C:/escape"));
    }

    /// web/public 下的安装描述必须包含完整 Skill，并与 SKILL.md 的 metadata 一致。
    #[test]
    fn published_http_skill_install_manifest_is_valid() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../web/public/skill/install"
        );
        let text =
            std::fs::read_to_string(path).expect("先运行 python scripts/build-http-skill.py");
        let value: serde_json::Value = serde_json::from_str(&text).expect("安装描述必须是 JSON");
        assert_eq!(value["type"], "skill.install");
        assert_eq!(value["schemaVersion"], "1.0");
        assert_eq!(value["name"], "ranxin-skill");

        let version = value["version"].as_str().unwrap();
        let source = value["source"].as_str().unwrap();
        assert!(source.ends_with("/skill/install"));

        let files = value["files"].as_array().unwrap();
        let skill = files
            .iter()
            .find(|file| file["path"] == "SKILL.md")
            .expect("安装描述缺少 SKILL.md");
        let content = skill["content"].as_str().unwrap();
        assert!(content.starts_with("---\nname: ranxin-skill"));
        assert!(content.contains(&format!("version: \"{version}\"")));
        assert!(content.contains(&format!("install-url: \"{source}\"")));
        assert!(content.contains("## 技能维护"));
        assert!(files
            .iter()
            .any(|file| file["path"] == "scripts/agent-call.sh"));
        assert!(files.iter().any(|file| file["path"] == "scripts/prepare-skill.py"));
        for file in files {
            let content = file["content"].as_str().unwrap();
            let path = file["path"].as_str().unwrap();
            if path.starts_with("scripts/") {
                let source = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join(path);
                assert_eq!(content, std::fs::read_to_string(source).unwrap().replace("\r\n", "\n"));
            }
            assert_eq!(file["sha256"].as_str().unwrap(), sha256(content.as_bytes()));
            assert_eq!(file["executable"].as_bool().unwrap(), file["path"] == "scripts/agent-call.sh");
        }
    }
}
pub fn valid_filename(filename: &str) -> bool {
    filename.len() <= 128
        && filename.strip_suffix(".skill").is_some_and(|stem| {
            !stem.is_empty()
                && stem
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
        })
}

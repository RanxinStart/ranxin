use ranxin_skill::package::{read_package, sha256, unpack, MAX_PACKAGE};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

pub fn private_dir(path: &Path) -> io::Result<()> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.create(path)
}

pub struct CachedSkill {
    pub path: PathBuf,
    pub files: Vec<String>,
    pub document: String,
}

fn details(path: &Path, package: ranxin_skill::package::Package) -> Result<CachedSkill, String> {
    let mut files = package.files;
    let document = files.remove("SKILL.md").ok_or("技能包缺少 SKILL.md")?;
    Ok(CachedSkill {
        path: path.to_path_buf(),
        files: files.into_keys().collect(),
        document: String::from_utf8(document).map_err(|_| "无法读取 SKILL.md")?,
    })
}

pub fn checked(path: &Path, digest: &str) -> Option<CachedSkill> {
    if !fs::symlink_metadata(path).ok()?.is_dir() {
        return None;
    }
    let bytes = read_regular(&path.join(".origin.skill"), MAX_PACKAGE)?;
    if sha256(&bytes) != digest {
        return None;
    }
    let package = read_package(&bytes).ok()?;
    for (name, expected) in &package.files {
        let mut file = path.to_path_buf();
        let mut parts = name.split('/').peekable();
        while let Some(part) = parts.next() {
            file.push(part);
            if parts.peek().is_some() && !fs::symlink_metadata(&file).ok()?.is_dir() {
                return None;
            }
        }
        if !read_regular(&file, expected.len()).is_some_and(|content| content == *expected) {
            return None;
        }
    }
    details(path, package).ok()
}

fn read_regular(path: &Path, limit: usize) -> Option<Vec<u8>> {
    use std::io::Read;
    let info = fs::symlink_metadata(path).ok()?;
    if !info.is_file() || info.len() > limit as u64 {
        return None;
    }
    let mut bytes = Vec::new();
    fs::File::open(path)
        .ok()?
        .take(limit as u64 + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() <= limit).then_some(bytes)
}

pub fn install(
    destination: &Path,
    name: &str,
    digest: &str,
    bytes: &[u8],
) -> Result<CachedSkill, String> {
    if sha256(bytes) != digest {
        return Err("下载的技能包摘要不一致".into());
    }
    let package = read_package(bytes)?;
    if package.info.name != name {
        return Err("下载的技能包名称不一致".into());
    }
    let temporary = destination.with_file_name(format!(".{}-pending", uuid::Uuid::new_v4()));
    fs::create_dir(&temporary).map_err(|_| "无法创建缓存暂存目录")?;
    let result = (|| -> io::Result<()> {
        unpack(&package, &temporary)?;
        fs::write(temporary.join(".origin.skill"), bytes)?;
        match fs::rename(&temporary, destination) {
            Ok(()) => Ok(()),
            Err(_) if checked(destination, digest).is_some() => Ok(()),
            Err(_) if destination.exists() => {
                let quarantine =
                    destination.with_file_name(format!(".{}-replaced", uuid::Uuid::new_v4()));
                fs::rename(destination, &quarantine)?;
                let result = fs::rename(&temporary, destination);
                if result.is_err() && !checked(destination, digest).is_some() {
                    let _ = fs::rename(&quarantine, destination);
                    return result;
                }
                let _ = fs::remove_dir_all(quarantine);
                Ok(())
            }
            Err(error) => Err(error),
        }
    })();
    if temporary.exists() {
        let _ = fs::remove_dir_all(&temporary);
    }
    result.map_err(|_| "无法原子安装技能缓存")?;
    details(destination, package)
}

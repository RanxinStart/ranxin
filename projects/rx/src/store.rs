use std::{
    env, fs,
    hash::{BuildHasher, RandomState},
    io::{self, Write},
    path::PathBuf,
    time::{Duration, SystemTime},
};

pub const MAX_LOG: usize = 32 * 1024 * 1024;
const TOTAL: u64 = 256 * 1024 * 1024;
const TTL: Duration = Duration::from_secs(24 * 3600);

fn dir() -> io::Result<PathBuf> {
    let root = match env::var_os("RX_CACHE_DIR") {
        Some(p) if !p.is_empty() => PathBuf::from(p),
        _ => std::env::home_dir()
            .ok_or_else(|| io::Error::other("no home directory"))?
            .join(".cache/rx"),
    };
    Ok(root.join("v1"))
}

fn valid(id: &str) -> bool {
    id.len() == 12 && id.bytes().all(|b| b.is_ascii_hexdigit())
}

fn prune(incoming: usize) -> io::Result<()> {
    let mut logs = Vec::new();
    for e in fs::read_dir(dir()?)?.flatten() {
        let name = e.file_name();
        if !name
            .to_string_lossy()
            .strip_suffix(".log")
            .is_some_and(valid)
            || !e.file_type().is_ok_and(|f| f.is_file())
        {
            continue;
        }
        if let Ok(meta) = e.metadata() {
            logs.push((meta.modified()?, meta.len(), e.path()));
        }
    }
    logs.sort_unstable_by_key(|log| std::cmp::Reverse(log.0));
    let mut size = incoming as u64;
    for (modified, len, path) in logs {
        size = size.saturating_add(len);
        if size > TOTAL || modified.elapsed().unwrap_or_default() > TTL {
            let _ = fs::remove_file(path);
        }
    }
    Ok(())
}

pub fn save(text: &str) -> io::Result<String> {
    let path = dir()?;
    let mut dirs = fs::DirBuilder::new();
    dirs.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        dirs.mode(0o700);
    }
    dirs.create(&path)?;
    prune(text.len())?;
    let hash = RandomState::new().hash_one((std::process::id(), SystemTime::now()));
    let id = format!("{:012x}", hash & 0xffff_ffff_ffff);
    let file = path.join(format!("{id}.log"));
    let mut options = fs::OpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut out = options.open(&file)?;
    if let Err(e) = out.write_all(text.as_bytes()) {
        drop(out);
        let _ = fs::remove_file(file);
        return Err(e);
    }
    Ok(id)
}

pub fn read(id: &str) -> io::Result<String> {
    if !valid(id) {
        return Err(io::Error::other("invalid result ID"));
    }
    let path = dir()?.join(format!("{id}.log"));
    let meta =
        fs::symlink_metadata(&path).map_err(|_| io::Error::other("result missing or expired"))?;
    if !meta.is_file()
        || meta.len() > (MAX_LOG + 65536) as u64
        || meta.modified()?.elapsed().unwrap_or_default() > TTL
    {
        return Err(io::Error::other("result expired or invalid"));
    }
    fs::read_to_string(path)
}

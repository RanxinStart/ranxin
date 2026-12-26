use std::{
    env, fs,
    hash::{BuildHasher, RandomState},
    io::{self, BufRead, BufReader, Read, Write},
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
            .rsplit_once('.')
            .is_some_and(|(id, ext)| valid(id) && matches!(ext, "rx" | "log"))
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

pub fn save(text: &str, details: &str) -> io::Result<String> {
    let path = dir()?;
    let mut dirs = fs::DirBuilder::new();
    dirs.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        dirs.mode(0o700);
    }
    dirs.create(&path)?;
    prune(text.len() + details.len() + 1)?;
    let hash = RandomState::new().hash_one((std::process::id(), SystemTime::now()));
    let id = format!("{:012x}", hash & 0xffff_ffff_ffff);
    // Keep metadata and text in one file. Old .log entries remain plain text.
    let file = path.join(format!("{id}.rx"));
    let mut options = fs::OpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut out = options.open(&file)?;
    if let Err(e) = writeln!(out, "{details}").and_then(|_| out.write_all(text.as_bytes())) {
        drop(out);
        let _ = fs::remove_file(file);
        return Err(e);
    }
    Ok(id)
}

fn open(id: &str) -> io::Result<(Option<String>, BufReader<fs::File>)> {
    if !valid(id) {
        return Err(io::Error::other("invalid result ID"));
    }
    let mut path = dir()?.join(format!("{id}.rx"));
    let legacy = !path.try_exists()?;
    if legacy {
        path.set_extension("log");
    }
    let meta =
        fs::symlink_metadata(&path).map_err(|_| io::Error::other("result missing or expired"))?;
    if !meta.is_file()
        || meta.len() > (MAX_LOG + 65536) as u64
        || meta.modified()?.elapsed().unwrap_or_default() > TTL
    {
        return Err(io::Error::other("result expired or invalid"));
    }
    let mut reader = BufReader::new(fs::File::open(path)?);
    if legacy {
        return Ok((None, reader));
    }
    let mut header = String::new();
    reader.by_ref().take(256).read_line(&mut header)?;
    if !header.ends_with('\n') || !header.starts_with("exit=") {
        return Err(io::Error::other("invalid result header"));
    }
    header.pop();
    Ok((Some(header), reader))
}

pub fn info(id: &str) -> io::Result<String> {
    let (header, reader) = open(id)?;
    match header {
        Some(details) => Ok(format!("[rx id={id} {details}]")),
        None => Ok(format!(
            "[rx id={id} bytes={} legacy=yes]",
            reader.get_ref().metadata()?.len()
        )),
    }
}

pub fn read(id: &str) -> io::Result<String> {
    let (_, mut reader) = open(id)?;
    let mut text = String::new();
    reader.read_to_string(&mut text)?;
    Ok(text)
}

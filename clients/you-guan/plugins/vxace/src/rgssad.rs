//! RGSSAD 归档读写（v1 / v2 / v3）
//!
//! 算法来源：`fux2` 在 Project1 公开的 RGSS3A 说明，加上对 14 个真实归档的实测验证
//! （全部解出正确路径 `Data/Actors.rvdata2`，数据魔数命中 8/8）。
//!
//! v3 与 v1 的关键差异：
//! - v3 元数据密钥 = `base_key * 9 + 3`，**读表期间不推进**，每条记录 16 字节：
//!   `offset / size / file_key / name_len`（各自与元数据密钥异或）
//! - v3 用 `offset == 0` 作结束哨兵；文件名用元数据密钥的 **4 字节滚动** XOR
//! - v3 每条记录自带 `file_key`，数据用它按 4 字节一组异或，每组 `*7+3`
//! - v1/v2 是流式布局，密钥从 `0xDEADCAFE` 起、逐字段 `*7+3`，文件名逐字节推进密钥
//!
//! 未支持：`Fux2Pack`（自定义加壳包，魔数不是 RGSSAD）。

use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;

use youguan_plugin_sdk as sdk;

const MAGIC: &[u8] = b"RGSSAD\0";
const V1_KEY: u32 = 0xDEAD_CAFE;
/// 单条记录名字长度上限，超过视为布局错乱
const MAX_NAME_LEN: u32 = 4096;
/// 条目数上限，防御性
const MAX_ENTRIES: usize = 500_000;
/// 跳过项列表上限，避免异常归档把响应撑爆
const MAX_SKIPPED: usize = 200;

fn push_skip(list: &mut Vec<String>, msg: String) {
    if list.len() < MAX_SKIPPED {
        list.push(msg);
    } else if list.len() == MAX_SKIPPED {
        list.push("……更多跳过项已省略".to_string());
    }
}

fn hex_preview(raw: &[u8]) -> String {
    let head: Vec<String> = raw.iter().take(16).map(|b| format!("{b:02x}")).collect();
    if raw.len() > 16 {
        format!("{} …", head.join(" "))
    } else {
        head.join(" ")
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    V1,
    V2,
    V3,
}

impl Kind {
    pub fn label(&self) -> &'static str {
        match self {
            Kind::V1 => "rgssad-v1",
            Kind::V2 => "rgssad-v2",
            Kind::V3 => "rgssad-v3",
        }
    }
}

#[derive(Debug, Clone)]
pub struct Entry {
    /// 归档内路径，已统一为正斜杠
    pub path: String,
    pub size: u64,
    pub offset: u64,
    /// 该条目数据的起始密钥
    pub key: u32,
}

#[derive(Debug, Clone)]
pub struct Archive {
    pub kind: Kind,
    pub entries: Vec<Entry>,
    /// 无法解析的条目（名字非 UTF-8 相对路径等）。单条坏数据不应当毁掉整个归档。
    pub skipped: Vec<String>,
}

fn io_err(what: &str, e: std::io::Error) -> sdk::RpcError {
    sdk::RpcError::new(sdk::E_IO, format!("{what}: {e}"))
}

fn read_u32(f: &mut File) -> Result<u32, sdk::RpcError> {
    let mut b = [0u8; 4];
    f.read_exact(&mut b).map_err(|e| io_err("读取 32 位字段失败", e))?;
    Ok(u32::from_le_bytes(b))
}

fn advance(mut k: u32, times: u64) -> u32 {
    for _ in 0..times {
        k = k.wrapping_mul(7).wrapping_add(3);
    }
    k
}

/// 归档内路径净化：拒绝绝对路径、上跳、盘符、控制字符。
fn sanitize(raw: &[u8]) -> Option<String> {
    let s = std::str::from_utf8(raw).ok()?.replace('\\', "/");
    if s.is_empty() || s.starts_with('/') || s.contains("..") || s.contains(':') {
        return None;
    }
    if s.chars().any(|c| (c as u32) < 0x20) {
        return None;
    }
    Some(s)
}

pub fn open(path: &Path) -> Result<Archive, sdk::RpcError> {
    let file_len = std::fs::metadata(path).map_err(|e| io_err("读取归档大小失败", e))?.len();
    let mut f = File::open(path).map_err(|e| io_err("打开归档失败", e))?;

    let mut head = [0u8; 8];
    f.read_exact(&mut head).map_err(|e| io_err("读取文件头失败", e))?;

    if &head[..7] != MAGIC {
        if head.starts_with(b"Fux2Pack") {
            return Err(sdk::RpcError::with_detail(
                sdk::E_UNSUPPORTED_VARIANT,
                "归档为 Fux2Pack 自定义加壳包，不是标准 RGSSAD",
                serde_json::json!({ "magic": String::from_utf8_lossy(&head).to_string() }),
            ));
        }
        return Err(sdk::RpcError::with_detail(
            sdk::E_INVALID_FORMAT,
            "文件头不是 RGSSAD",
            serde_json::json!({ "magic": head.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(" ") }),
        ));
    }

    match head[7] {
        3 => parse_v3(&mut f, file_len),
        1 => parse_v1(&mut f, file_len, Kind::V1),
        2 => parse_v1(&mut f, file_len, Kind::V2),
        v => Err(sdk::RpcError::with_detail(
            sdk::E_UNSUPPORTED_VARIANT,
            format!("未支持的 RGSSAD 版本字节: {v}"),
            serde_json::json!({ "version": v }),
        )),
    }
}

fn parse_v3(f: &mut File, file_len: u64) -> Result<Archive, sdk::RpcError> {
    let base = read_u32(f)?;
    let meta_key = base.wrapping_mul(9).wrapping_add(3);
    let kb = meta_key.to_le_bytes();

    let mut entries: Vec<Entry> = Vec::new();
    let mut skipped: Vec<String> = Vec::new();
    let mut index = 0usize;
    loop {
        let offset = read_u32(f)? ^ meta_key;
        let size = read_u32(f)? ^ meta_key;
        let key = read_u32(f)? ^ meta_key;
        let name_len = read_u32(f)? ^ meta_key;

        if offset == 0 {
            break; // 结束哨兵
        }
        if name_len > MAX_NAME_LEN {
            return Err(sdk::RpcError::with_detail(
                sdk::E_INVALID_FORMAT,
                format!("条目名长度异常: {name_len}"),
                serde_json::json!({ "nameLen": name_len, "entries": entries.len() }),
            ));
        }

        let mut raw = vec![0u8; name_len as usize];
        f.read_exact(&mut raw).map_err(|e| io_err("读取条目名失败", e))?;
        for (i, b) in raw.iter_mut().enumerate() {
            *b ^= kb[i % 4];
        }
        index += 1;

        let path = match sanitize(&raw) {
            Some(p) => p,
            None => {
                push_skip(&mut skipped, format!("#{index} 名字非 UTF-8 相对路径: {}", hex_preview(&raw)));
                continue;
            }
        };

        if offset as u64 + size as u64 > file_len {
            push_skip(
                &mut skipped,
                format!("#{index} {path}: offset+size 越界（{offset}+{size} > {file_len}）"),
            );
            continue;
        }

        entries.push(Entry { path, size: size as u64, offset: offset as u64, key });
        if entries.len() > MAX_ENTRIES {
            return Err(sdk::RpcError::new(sdk::E_INVALID_FORMAT, "条目数超过防御上限，疑似布局错乱"));
        }
    }

    Ok(Archive { kind: Kind::V3, entries, skipped })
}

fn parse_v1(f: &mut File, _file_len: u64, kind: Kind) -> Result<Archive, sdk::RpcError> {
    let mut key = V1_KEY;
    let mut entries: Vec<Entry> = Vec::new();
    let mut skipped: Vec<String> = Vec::new();
    let mut index = 0usize;

    loop {
        let mut probe = [0u8; 4];
        if f.read_exact(&mut probe).is_err() {
            break; // 到文件末尾
        }
        let name_len = u32::from_le_bytes(probe) ^ key;
        key = key.wrapping_mul(7).wrapping_add(3);

        if name_len == 0 || name_len > MAX_NAME_LEN {
            break;
        }

        let mut raw = vec![0u8; name_len as usize];
        f.read_exact(&mut raw).map_err(|e| io_err("读取条目名失败", e))?;
        let mut k = key;
        for b in raw.iter_mut() {
            *b ^= (k & 0xFF) as u8;
            k = k.wrapping_mul(7).wrapping_add(3);
        }
        key = k;

        let size = read_u32(f)? ^ key;
        key = key.wrapping_mul(7).wrapping_add(3);
        index += 1;

        let offset = f.stream_position().map_err(|e| io_err("读取归档位置失败", e))?;

        match sanitize(&raw) {
            Some(path) => entries.push(Entry { path, size: size as u64, offset, key }),
            None => push_skip(
                &mut skipped,
                format!("#{index} 名字非 UTF-8 相对路径: {}", hex_preview(&raw)),
            ),
        }

        // v1 是流式布局：跳过数据，密钥同步推进（含末尾不足 4 字节的那组）
        let groups = (size as u64 + 3) / 4;
        key = advance(key, groups);
        f.seek(SeekFrom::Current(size as i64)).map_err(|e| io_err("跳过条目数据失败", e))?;

        if entries.len() > MAX_ENTRIES {
            break;
        }
    }

    Ok(Archive { kind, entries, skipped })
}

/// 按 4 字节一组加密（`extract` 的逆运算）。末组不足 4 字节按字节异或。
fn encrypt(key: u32, data: &[u8]) -> Vec<u8> {
    let mut out = data.to_vec();
    let mut k = key;
    for chunk in out.chunks_mut(4) {
        let kb = k.to_le_bytes();
        for (i, b) in chunk.iter_mut().enumerate() {
            *b ^= kb[i];
        }
        k = k.wrapping_mul(7).wrapping_add(3);
    }
    out
}

/// 复制归档到 `out`，并把 `target` 条目的数据替换成 `new_data`（仅 v3）。
///
/// 为什么不重打包整个归档：`open` 只保留能按 UTF-8 解出相对路径的条目，
/// 非 UTF-8 文件名会被记进 `skipped`。照 `entries` 重写会把这些条目丢掉，
/// 游戏里表现为「部分素材消失」。这里只追加数据 + 改目标条目的目录记录，
/// 其余字节（包括被跳过的条目）原样复制。
///
/// 旧数据不删除，成为归档里的空洞；RGSS 按 offset/size 读，不受影响。
pub fn clone_with_entry(
    src: &Path,
    out: &Path,
    target: &str,
    new_data: &[u8],
) -> Result<u64, sdk::RpcError> {
    if new_data.len() > u32::MAX as usize {
        return Err(sdk::RpcError::new(
            sdk::E_BAD_PARAMS,
            format!("替换数据过大（{} 字节）", new_data.len()),
        ));
    }
    std::fs::copy(src, out).map_err(|e| io_err("复制归档失败", e))?;

    let mut f = OpenOptions::new()
        .read(true)
        .write(true)
        .open(out)
        .map_err(|e| io_err("打开归档副本失败", e))?;

    let mut head = [0u8; 8];
    f.read_exact(&mut head).map_err(|e| io_err("读取文件头失败", e))?;
    if &head[..7] != MAGIC {
        return Err(sdk::RpcError::new(sdk::E_INVALID_FORMAT, "不是 RGSSAD 归档"));
    }
    if head[7] != 3 {
        return Err(sdk::RpcError::with_detail(
            sdk::E_UNSUPPORTED_VARIANT,
            format!(
                "只有 RGSS3A（v3）支持原地替换条目，当前版本字节为 {}",
                head[7]
            ),
            serde_json::json!({ "version": head[7] }),
        ));
    }

    let base = read_u32(&mut f)?;
    let meta_key = base.wrapping_mul(9).wrapping_add(3);
    let kb = meta_key.to_le_bytes();

    // 目录里目标条目的记录位置与数据密钥
    let mut target_record: Option<(u64, u32)> = None;
    loop {
        let record_pos = f.stream_position().map_err(|e| io_err("读取归档位置失败", e))?;
        let offset = read_u32(&mut f)? ^ meta_key;
        let _size = read_u32(&mut f)? ^ meta_key;
        let key = read_u32(&mut f)? ^ meta_key;
        let name_len = read_u32(&mut f)? ^ meta_key;

        if offset == 0 {
            break;
        }
        if name_len > MAX_NAME_LEN {
            return Err(sdk::RpcError::new(
                sdk::E_INVALID_FORMAT,
                format!("条目名长度异常: {name_len}"),
            ));
        }
        let mut raw = vec![0u8; name_len as usize];
        f.read_exact(&mut raw).map_err(|e| io_err("读取条目名失败", e))?;
        for (i, b) in raw.iter_mut().enumerate() {
            *b ^= kb[i % 4];
        }
        if let Some(path) = sanitize(&raw) {
            if path.eq_ignore_ascii_case(target) {
                target_record = Some((record_pos, key));
            }
        }
    }

    let (record_pos, key) = target_record.ok_or_else(|| {
        sdk::RpcError::new(
            sdk::E_INVALID_FORMAT,
            format!("归档里没有 {target}"),
        )
    })?;

    // 追加新数据：4 字节对齐（不强制，但让下一份写入也整齐）
    let len = f.metadata().map_err(|e| io_err("读取归档大小失败", e))?.len();
    let new_offset = (len + 3) & !3u64;
    if new_offset > len {
        f.seek(SeekFrom::Start(len)).map_err(|e| io_err("定位归档末尾失败", e))?;
        f.write_all(&[0u8; 3][..(new_offset - len) as usize])
            .map_err(|e| io_err("对齐归档末尾失败", e))?;
    }
    f.seek(SeekFrom::Start(new_offset))
        .map_err(|e| io_err("定位归档末尾失败", e))?;
    let encrypted = encrypt(key, new_data);
    f.write_all(&encrypted)
        .map_err(|e| io_err("写入替换数据失败", e))?;

    // 改目录记录：offset / size / key 三个 u32，name_len 保持原值
    f.seek(SeekFrom::Start(record_pos))
        .map_err(|e| io_err("定位目录记录失败", e))?;
    f.write_all(&((new_offset as u32) ^ meta_key).to_le_bytes())
        .map_err(|e| io_err("写 offset 失败", e))?;
    f.write_all(&((new_data.len() as u32) ^ meta_key).to_le_bytes())
        .map_err(|e| io_err("写 size 失败", e))?;
    f.write_all(&(key ^ meta_key).to_le_bytes())
        .map_err(|e| io_err("写 key 失败", e))?;
    f.flush().map_err(|e| io_err("刷新归档失败", e))?;

    Ok(new_offset + new_data.len() as u64)
}

/// 读出并解密单条数据。密钥按 4 字节一组推进，末组不足 4 字节按字节异或。
pub fn extract(path: &Path, e: &Entry) -> Result<Vec<u8>, sdk::RpcError> {
    let mut f = File::open(path).map_err(|e| io_err("打开归档失败", e))?;
    f.seek(SeekFrom::Start(e.offset)).map_err(|e| io_err("定位条目失败", e))?;
    let mut buf = vec![0u8; e.size as usize];
    f.read_exact(&mut buf).map_err(|e| io_err("读取条目数据失败", e))?;

    let mut k = e.key;
    for chunk in buf.chunks_mut(4) {
        let kb = k.to_le_bytes();
        for (i, b) in chunk.iter_mut().enumerate() {
            *b ^= kb[i];
        }
        k = k.wrapping_mul(7).wrapping_add(3);
    }
    Ok(buf)
}

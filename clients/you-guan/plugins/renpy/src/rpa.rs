//! Ren'Py RPA-3.0 归档：头、zlib 索引、Python marshal 子集解析。
//!
//! 本机无真实样本，按公开格式规范实现，未真机验证。
//!
//! 头格式：`RPA-3.0 ` + 16 位十六进制偏移 + `\n`（共 25 字节）。
//! 偏移处是 zlib 压缩的 marshal 对象，典型结构为
//! `{文件名: (偏移, 长度)}` 的 dict；`prefixNNN` 条目是后续文件的共享前缀块。
//! 只实现 RPA-3.0 与取索引所需的最小 marshal 类型集；遇到未知类型/版本明确报错，
//! 不猜字节。索引若未压缩也能读（回退为裸 marshal）。

use std::io::Read;

pub const MAGIC: &[u8; 8] = b"RPA-3.0 ";
pub const HEADER_LEN: usize = 25;

#[derive(Debug, Clone, Copy)]
pub struct Header {
    pub offset: u64,
}

pub fn parse_header(data: &[u8]) -> Result<Header, String> {
    if data.len() < HEADER_LEN {
        return Err(format!("RPA 头不足 {HEADER_LEN} 字节（实际 {}）", data.len()));
    }
    if &data[..8] != MAGIC {
        let magic = String::from_utf8_lossy(&data[..8.min(data.len())]);
        return Err(format!("不是 RPA-3.0 头（前 8 字节为 {magic:?}）；不支持 RPA-2.0/4.0 变体"));
    }
    let hex = std::str::from_utf8(&data[8..24])
        .map_err(|e| format!("RPA 头偏移不是 ASCII: {e}"))?;
    if !hex.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!("RPA 头偏移不是 16 位十六进制: {hex:?}"));
    }
    if data[24] != b'\n' {
        return Err(format!("RPA 头缺少换行符（第 25 字节为 {:#04x}）", data[24]));
    }
    let offset = u64::from_str_radix(hex, 16)
        .map_err(|e| format!("RPA 头偏移解析失败: {e}"))?;
    Ok(Header { offset })
}

// ── Python marshal 子集 ────────────────────────────────────────────

#[derive(Debug, Clone)]
enum PyVal {
    Null,
    None,
    Bool,
    Int(i64),
    Str(String),
    Seq(Vec<PyVal>),
    Dict(Vec<(PyVal, PyVal)>),
}

impl PyVal {
    fn as_str(&self) -> Option<&str> {
        if let PyVal::Str(s) = self { Some(s) } else { None }
    }
    fn as_int(&self) -> Option<i64> {
        if let PyVal::Int(i) = self { Some(*i) } else { None }
    }
    fn as_seq(&self) -> Option<&[PyVal]> {
        if let PyVal::Seq(s) = self { Some(s) } else { None }
    }
}

struct Reader<'a> {
    data: &'a [u8],
    pos: usize,
    refs: Vec<PyVal>,
}

impl<'a> Reader<'a> {
    fn new(data: &'a [u8]) -> Self {
        Self { data, pos: 0, refs: Vec::new() }
    }

    fn byte(&mut self) -> Result<u8, String> {
        let b = *self.data.get(self.pos).ok_or_else(|| format!("marshal 数据提前结束 @ {}", self.pos))?;
        self.pos += 1;
        Ok(b)
    }

    fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        let end = self.pos.checked_add(n).ok_or_else(|| "marshal 长度溢出".to_string())?;
        let s = self.data.get(self.pos..end).ok_or_else(|| format!("marshal 数据不足 {n} 字节 @ {}", self.pos))?;
        self.pos = end;
        Ok(s)
    }

    fn u16(&mut self) -> Result<u16, String> {
        let b = self.take(2)?;
        Ok(u16::from_le_bytes([b[0], b[1]]))
    }

    fn u32(&mut self) -> Result<u32, String> {
        let b = self.take(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }

    fn i32(&mut self) -> Result<i32, String> {
        Ok(self.u32()? as i32)
    }

    fn i64(&mut self) -> Result<i64, String> {
        let b = self.take(8)?;
        Ok(i64::from_le_bytes([b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7]]))
    }

    fn store(&mut self, v: PyVal, flag: bool) -> PyVal {
        if flag {
            self.refs.push(v.clone());
        }
        v
    }

    fn value(&mut self) -> Result<PyVal, String> {
        let raw = self.byte()?;
        let flag = raw & 0x80 != 0;
        let t = raw & 0x7f;
        match t {
            0x30 => Ok(PyVal::Null), // dict 结束标记
            0x4e => Ok(PyVal::None),
            0x54 => Ok(PyVal::Bool),
            0x46 => Ok(PyVal::Bool),
            0x69 => {
                let v = PyVal::Int(self.i32()? as i64);
                Ok(self.store(v, flag))
            }
            0x49 => {
                let v = PyVal::Int(self.i64()?);
                Ok(self.store(v, flag))
            }
            0x6c => {
                // Python long：4 字节带符号位数，后接 n 个 16-bit 基数 2^15 的数字
                let digits = self.i32()?;
                let mut acc: i128 = 0;
                for i in 0..digits.unsigned_abs() {
                    let d = self.u16()? as i128;
                    acc = acc.saturating_add(d << (15 * i.min(8)));
                }
                if digits < 0 {
                    acc = -acc;
                }
                let v = PyVal::Int(acc.clamp(i64::MIN as i128, i64::MAX as i128) as i64);
                Ok(self.store(v, flag))
            }
            0x73 | 0x74 | 0x75 | 0x61 | 0x41 => {
                let n = self.u32()? as usize;
                let bytes = self.take(n)?;
                // Python 3 的 unicode marshal 用 UTF-8；Python 2 的 UCS-2 构建用 16 位码元。
                // 含 NUL 且长度为偶数时按 UTF-16LE 解，否则按 UTF-8 解。
                let s = if t == 0x75 && bytes.len() % 2 == 0 && bytes.iter().any(|&b| b == 0) {
                    let units: Vec<u16> = bytes
                        .chunks(2)
                        .map(|c| u16::from_le_bytes([c[0], c[1]]))
                        .collect();
                    String::from_utf16_lossy(&units)
                } else {
                    String::from_utf8_lossy(bytes).into_owned()
                };
                let v = PyVal::Str(s);
                // 内部化的字符串（t/A）即使不带 FLAG_REF 也进引用表
                Ok(self.store(v, flag || t == 0x74 || t == 0x41))
            }
            0x7a | 0x5a => {
                let n = self.byte()? as usize;
                let bytes = self.take(n)?;
                let v = PyVal::Str(String::from_utf8_lossy(bytes).into_owned());
                Ok(self.store(v, flag || t == 0x5a))
            }
            0x52 => {
                let idx = self.u32()? as usize;
                self.refs.get(idx).cloned().ok_or_else(|| format!("marshal 引用索引越界: {idx}"))
            }
            0x28 | 0x5b | 0x3c | 0x3e => {
                let n = self.u32()? as usize;
                if n > 1_000_000 {
                    return Err(format!("marshal 序列长度异常: {n}"));
                }
                let mut items = Vec::with_capacity(n.min(4096));
                for _ in 0..n {
                    items.push(self.value()?);
                }
                Ok(self.store(PyVal::Seq(items), flag))
            }
            0x29 => {
                let n = self.byte()? as usize;
                let mut items = Vec::with_capacity(n);
                for _ in 0..n {
                    items.push(self.value()?);
                }
                Ok(self.store(PyVal::Seq(items), flag))
            }
            0x7b => {
                let mut pairs = Vec::new();
                loop {
                    let key = self.value()?;
                    if matches!(key, PyVal::Null) {
                        break;
                    }
                    let value = self.value()?;
                    pairs.push((key, value));
                }
                Ok(self.store(PyVal::Dict(pairs), flag))
            }
            other => Err(format!("不支持的 marshal 类型 0x{other:02x} @ {}", self.pos - 1)),
        }
    }
}

// ── RPA 归档 ───────────────────────────────────────────────────────

#[derive(Debug, Clone)]
pub struct Entry {
    pub name: String,
    pub offset: u64,
    pub len: u64,
    /// `prefixNNN` 共享前缀块，读取时拼接在该条目数据前。
    pub prefix: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct Archive {
    pub entries: Vec<Entry>,
    /// 名字/偏移异常被跳过的条目，调用方要如实展示给用户。
    pub skipped: Vec<String>,
}

fn inflate(data: &[u8]) -> Result<Vec<u8>, String> {
    let mut dec = flate2::read::ZlibDecoder::new(data);
    let mut out = Vec::new();
    dec.read_to_end(&mut out).map_err(|e| format!("zlib 索引解压失败: {e}"))?;
    Ok(out)
}

pub fn parse(archive: &[u8]) -> Result<Archive, String> {
    let header = parse_header(archive)?;
    let start = header.offset as usize;
    if start >= archive.len() {
        return Err(format!("索引偏移 {} 超出文件大小 {}", header.offset, archive.len()));
    }
    let raw = &archive[start..];
    // 绝大多数 RPA-3.0 索引是 zlib 压缩的；未压缩的也接受（回退为裸 marshal）。
    let index = inflate(raw).unwrap_or_else(|_| raw.to_vec());
    let mut rd = Reader::new(&index);
    let root = rd.value()?;
    let dict = match root {
        PyVal::Dict(d) => d,
        _ => return Err("RPA 索引顶层不是 marshal dict".to_string()),
    };

    let mut entries = Vec::new();
    let mut skipped = Vec::new();
    let mut prefix: Vec<u8> = Vec::new();
    for (key, val) in dict {
        let name = match key.as_str() {
            Some(s) => s.to_string(),
            None => {
                skipped.push("索引里有一个非字符串键，已跳过".to_string());
                continue;
            }
        };
        let pair = match val.as_seq() {
            Some(p) if p.len() >= 2 => p,
            _ => {
                skipped.push(format!("{name}: 索引值不是 (偏移, 长度) 对，已跳过"));
                continue;
            }
        };
        let (off, len) = match (pair[0].as_int(), pair[1].as_int()) {
            (Some(o), Some(l)) if o >= 0 && l >= 0 => (o as u64, l as u64),
            _ => {
                skipped.push(format!("{name}: 偏移/长度不是非负整数，已跳过"));
                continue;
            }
        };
        let end = match off.checked_add(len) {
            Some(e) => e,
            None => {
                skipped.push(format!("{name}: 偏移 + 长度溢出，已跳过"));
                continue;
            }
        };
        if end > archive.len() as u64 {
            skipped.push(format!("{name}: 数据区间 [{off}, {end}) 超出文件大小，已跳过"));
            continue;
        }
        if name.starts_with("prefix") {
            // 共享前缀块：按索引顺序附加到下一个真实条目（与 rpatool 口径一致）
            prefix = archive[off as usize..end as usize].to_vec();
            continue;
        }
        entries.push(Entry {
            name,
            offset: off,
            len,
            prefix: std::mem::take(&mut prefix),
        });
    }
    Ok(Archive { entries, skipped })
}

pub fn extract(archive: &[u8], entry: &Entry) -> Vec<u8> {
    let mut out = Vec::with_capacity(entry.prefix.len() + entry.len as usize);
    out.extend_from_slice(&entry.prefix);
    let start = entry.offset as usize;
    let end = start + entry.len as usize;
    if end <= archive.len() {
        out.extend_from_slice(&archive[start..end]);
    }
    out
}

/// 归档内路径净化：拒绝绝对路径、`..`、盘符与控制字符，统一正斜杠。
pub fn sanitize(rel: &str) -> Option<String> {
    if rel.is_empty() || rel.starts_with('/') || rel.starts_with('\\') {
        return None;
    }
    if rel.chars().any(|c| c.is_control()) {
        return None;
    }
    let bytes = rel.as_bytes();
    if bytes.len() >= 2 && bytes[1] == b':' && bytes[0].is_ascii_alphabetic() {
        return None;
    }
    let mut parts: Vec<&str> = Vec::new();
    let normalized = rel.replace('\\', "/");
    for part in normalized.split('/') {
        match part {
            "" | "." => continue,
            ".." => return None,
            p => parts.push(p),
        }
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("/"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::write::ZlibEncoder;
    use flate2::Compression;
    use std::io::Write;

    fn header(offset: usize) -> Vec<u8> {
        let mut h = b"RPA-3.0 ".to_vec();
        h.extend_from_slice(format!("{offset:016X}").as_bytes());
        h.push(b'\n');
        h
    }

    /// 数据区固定从 64 字节处开始，索引偏移写成 64 + 相对位置，便于构造夹具。
    const DATA_BASE: usize = 128;

    fn marshal_index(items: &[(&str, usize, usize)]) -> Vec<u8> {
        let mut d = vec![b'{'];
        for (name, off, len) in items {
            d.push(b'u'); // TYPE_UNICODE
            d.extend_from_slice(&(name.len() as u32).to_le_bytes());
            d.extend_from_slice(name.as_bytes());
            d.push(b')'); // TYPE_SMALL_TUPLE
            d.push(2);
            for n in [*off, *len] {
                d.push(b'i');
                d.extend_from_slice(&(n as i32).to_le_bytes());
            }
        }
        d.push(b'0'); // TYPE_NULL，dict 结束
        d
    }

    fn build(items: &[(&str, usize, usize)], data: &[u8]) -> Vec<u8> {
        let adjusted: Vec<(&str, usize, usize)> = items
            .iter()
            .map(|(name, off, len)| (*name, DATA_BASE + *off, *len))
            .collect();
        let mut enc = ZlibEncoder::new(Vec::new(), Compression::best());
        enc.write_all(&marshal_index(&adjusted)).unwrap();
        let mut f = header(25);
        f.extend_from_slice(&enc.finish().unwrap());
        f.resize(DATA_BASE, 0);
        f.extend_from_slice(data);
        f
    }

    #[test]
    fn header_parses_and_rejects_bad_variants() {
        let h = header(25);
        assert_eq!(parse_header(&h).unwrap().offset, 25);
        let mut bad = h.clone();
        bad[0] = b'X';
        assert!(parse_header(&bad).unwrap_err().contains("RPA-3.0"));
        let mut bad = h.clone();
        bad[8] = b'G';
        assert!(parse_header(&bad).unwrap_err().contains("十六进制"));
        assert!(parse_header(&h[..10]).is_err());
    }

    #[test]
    fn parses_zlib_index_and_extracts_bytes() {
        let file = build(&[("story.rpy", 0, 5)], b"hello");
        let ar = parse(&file).unwrap();
        assert_eq!(ar.entries.len(), 1);
        assert_eq!(ar.entries[0].name, "story.rpy");
        assert_eq!(extract(&file, &ar.entries[0]), b"hello");
    }

    #[test]
    fn prefix_entries_are_attached_to_next_file() {
        let file = build(&[("prefix001", 0, 2), ("a.rpy", 2, 3)], b"HEllo");
        let ar = parse(&file).unwrap();
        assert_eq!(ar.entries.len(), 1); // prefix 条目不单列
        assert_eq!(extract(&file, &ar.entries[0]), b"HEllo");
    }

    #[test]
    fn sanitize_rejects_traversal_and_absolute_paths() {
        assert_eq!(sanitize("game/script.rpy"), Some("game/script.rpy".to_string()));
        assert_eq!(sanitize("game\\sub\\a.rpy"), Some("game/sub/a.rpy".to_string()));
        assert!(sanitize("../evil.rpy").is_none());
        assert!(sanitize("C:/evil.rpy").is_none());
        assert!(sanitize("/etc/passwd").is_none());
        assert!(sanitize("a/../b").is_none());
        assert!(sanitize("a\0b").is_none());
    }

    #[test]
    fn rejects_unknown_marshal_type() {
        let mut file = header(25);
        let mut index = vec![b'{', 0xEE, b'0'];
        let mut enc = ZlibEncoder::new(Vec::new(), Compression::best());
        enc.write_all(&index).unwrap();
        index = enc.finish().unwrap();
        file.extend_from_slice(&index);
        let err = parse(&file).unwrap_err();
        assert!(err.contains("marshal"), "{err}");
    }
}

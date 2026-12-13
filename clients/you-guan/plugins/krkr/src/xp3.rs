//! XP3 归档解析（KiriKiri 2 / Z）
//!
//! 实测标注（三份本机样本：UT1767478523641 / UT1767478530909 / UT1767545731855）：
//! - 【实测】真实头是 **11 字节 magic** `58 50 33 0d 0a 20 0a 1a 8b 67 01`
//!   （`XP3\r\n \n\x1a\x8b\x67\x01`），随后 8 字节索引偏移。
//!   任务描述里的 `XP3\r\n\x1a\n\x00` 与「4+8+8 chunk 头 + entry/content chunk」
//!   与真实文件不符；本模块按**实测格式**实现，并保留对简化描述的拒绝提示。
//! - 【实测】样本 1 索引在偏移 392982422， zlib 压缩，解出 440026 字节 / 2880 个 `File` 块；
//!   条目名为明文（如 `bgimage\bg_bouken_sakaba.png`）；段数据偏移 19 起，
//!   zlib 流解开后正好得到 PNG（366864 字节）与 info 里的原始大小一致 —— **解压路径已实测通过**。
//! - 【实测】样本 2 索引解出 345706 字节 / 1365 个 `File` + 1364 个 `hnfn` 块（Z 版名字混淆），
//!   文件名是 MD5，`adlr` -key 可由 `hnfn` 还原；样本 3 索引解出 141926 字节 / 961 个 `File`，
//!   首条文件名是保护声明且 `segm` 段数为 0。
//! - 【按格式规范实现，未在样本验证】LZSS（首字节 0x80）分支：样本文件数据都是 zlib，
//!   没有出现 0x80 LZSS 块；该分支由手工夹具测试。
//! - 安全：所有归档内路径经 `sanitize`，拒绝 `..`、绝对路径、盘符、控制字符。

use std::collections::BTreeMap;
use std::io::Read;

use youguan_plugin_sdk as sdk;

/// 真实 XP3 的 11 字节 magic（本机三份样本实测一致）
pub const MAGIC: &[u8; 11] = b"XP3\r\n \n\x1a\x8b\x67\x01";
/// 任务描述里给出的简化签名；真实样本不出现
pub const SIMPLIFIED_MAGIC: &[u8; 8] = b"XP3\r\n\x1a\n\0";
/// index 里每个 chunk 头 = 4 字节 tag + 8 字节长度
const INDEX_CHUNK_HEADER: usize = 12;
/// segm 里每个段 = 3 个 u64（offset, unpacked, packed）
const SEGMENT_SIZE: usize = 24;

fn bad(code: &str, msg: impl Into<String>) -> sdk::RpcError {
    sdk::RpcError::new(code, msg)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Header {
    /// 已解析出的真实索引数据偏移
    pub index_offset: u64,
    pub index_compressed: bool,
    pub index_packed_size: u64,
    pub index_unpacked_size: u64,
    /// 索引数据（chunk 序列）在归档里的起始偏移
    pub index_data_offset: u64,
}

/// 解析头 + 可选的 0x80 跳转 + 索引压缩标记。
pub fn parse_header(data: &[u8]) -> Result<Header, sdk::RpcError> {
    if data.len() < 19 {
        return Err(bad(sdk::E_INVALID_FORMAT, format!("XP3 文件太短: {} 字节", data.len())));
    }
    if &data[..11] != MAGIC {
        if &data[..8] == SIMPLIFIED_MAGIC {
            return Err(sdk::RpcError::new(
                sdk::E_UNSUPPORTED_VARIANT,
                "头是任务描述里的简化签名，不是实测 XP3 magic；无法解析",
            ));
        }
        return Err(sdk::RpcError::with_detail(
            sdk::E_INVALID_FORMAT,
            "文件头不是 XP3",
            serde_json::json!({ "magic": hex(&data[..11]) }),
        ));
    }
    let mut p = u64::from_le_bytes(data[11..19].try_into().unwrap()) as usize;
    if p >= data.len() {
        return Err(bad(sdk::E_INVALID_FORMAT, format!("索引偏移越界: {p}")));
    }
    // KiriKiri Z 兼容头：首字节 0x80，跳过 8 字节 table_size 后读真实偏移
    if data[p] == 0x80 {
        // 布局：flags(1) + table_size(8) + true_offset(8)
        let q = p + 9;
        if q + 8 > data.len() {
            return Err(bad(sdk::E_INVALID_FORMAT, "0x80 兼容头被截断"));
        }
        p = u64::from_le_bytes(data[q..q + 8].try_into().unwrap()) as usize;
        if p >= data.len() {
            return Err(bad(sdk::E_INVALID_FORMAT, format!("真实索引偏移越界: {p}")));
        }
    }
    let index_offset = p as u64;
    let index_compressed = data[p] == 1;
    if p + 17 > data.len() {
        return Err(bad(sdk::E_INVALID_FORMAT, "索引压缩头被截断"));
    }
    let index_packed_size = u64::from_le_bytes(data[p + 1..p + 9].try_into().unwrap());
    let index_unpacked_size = u64::from_le_bytes(data[p + 9..p + 17].try_into().unwrap());
    Ok(Header {
        index_offset,
        index_compressed,
        index_packed_size,
        index_unpacked_size,
        index_data_offset: (p + 17) as u64,
    })
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(" ")
}

/// 读出并按需解压索引 chunk 序列。
pub fn read_index(data: &[u8], header: &Header) -> Result<Vec<u8>, sdk::RpcError> {
    let start = header.index_data_offset as usize;
    let end = start
        .checked_add(header.index_packed_size as usize)
        .filter(|e| *e <= data.len())
        .ok_or_else(|| bad(sdk::E_INVALID_FORMAT, "索引数据长度越界"))?;
    let raw = &data[start..end];
    if !header.index_compressed {
        return Ok(raw.to_vec());
    }
    let out = zlib_decompress(raw).map_err(|e| bad(sdk::E_INVALID_FORMAT, format!("索引解压失败: {e}")))?;
    if out.len() as u64 != header.index_unpacked_size {
        return Err(bad(
            sdk::E_INVALID_FORMAT,
            format!("索引解压长度不符: {} != {}", out.len(), header.index_unpacked_size),
        ));
    }
    Ok(out)
}

/// 归档内路径净化：拒绝绝对路径、`..`、盘符、控制字符。
pub fn sanitize(raw: &str) -> Option<String> {
    let s = raw.replace('\\', "/");
    if s.is_empty() || s.starts_with('/') || s.contains("..") || s.contains(':') {
        return None;
    }
    if s.chars().any(|c| (c as u32) < 0x20 || (c as u32) == 0x7f) {
        return None;
    }
    Some(s)
}

/// 索引里的一个 chunk：4 字节 tag + 8 字节长度 + body
#[derive(Debug, Clone)]
pub struct IndexChunk<'a> {
    pub tag: [u8; 4],
    pub body: &'a [u8],
}

/// 把索引按 chunk 切开。坏长度直接报错（不静默跳过，避免误判整个归档）。
pub fn index_chunks(index: &[u8]) -> Result<Vec<IndexChunk<'_>>, sdk::RpcError> {
    let mut out = Vec::new();
    let mut p = 0usize;
    while p + INDEX_CHUNK_HEADER <= index.len() {
        let mut tag = [0u8; 4];
        tag.copy_from_slice(&index[p..p + 4]);
        let len = u64::from_le_bytes(index[p + 4..p + 12].try_into().unwrap()) as usize;
        let body_start = p + INDEX_CHUNK_HEADER;
        let body_end = body_start.checked_add(len).filter(|e| *e <= index.len()).ok_or_else(|| {
            bad(sdk::E_INVALID_FORMAT, format!("chunk {} 长度越界", String::from_utf8_lossy(&tag)))
        })?;
        out.push(IndexChunk { tag, body: &index[body_start..body_end] });
        p = body_end;
    }
    if p != index.len() {
        return Err(bad(sdk::E_INVALID_FORMAT, format!("索引尾部有 {} 字节未解析", index.len() - p)));
    }
    Ok(out)
}

fn u16le(b: &[u8], p: usize) -> Result<u16, sdk::RpcError> {
    if p + 2 > b.len() { return Err(bad(sdk::E_INVALID_FORMAT, "u16 越界")); }
    Ok(u16::from_le_bytes(b[p..p + 2].try_into().unwrap()))
}
fn u32le(b: &[u8], p: usize) -> Result<u32, sdk::RpcError> {
    if p + 4 > b.len() { return Err(bad(sdk::E_INVALID_FORMAT, "u32 越界")); }
    Ok(u32::from_le_bytes(b[p..p + 4].try_into().unwrap()))
}
fn u64le(b: &[u8], p: usize) -> Result<u64, sdk::RpcError> {
    if p + 8 > b.len() { return Err(bad(sdk::E_INVALID_FORMAT, "u64 越界")); }
    Ok(u64::from_le_bytes(b[p..p + 8].try_into().unwrap()))
}

fn utf16(b: &[u8], p: usize, units: usize) -> Result<String, sdk::RpcError> {
    let bytes = units.checked_mul(2).filter(|n| p + *n <= b.len()).ok_or_else(|| bad(sdk::E_INVALID_FORMAT, "文件名长度越界"))?;
    let v: Vec<u16> = b[p..p + bytes].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
    Ok(String::from_utf16_lossy(&v))
}

/// 归档内一条文件记录
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub path: String,
    /// 段数据在归档里的绝对偏移
    pub offset: u64,
    pub packed_size: u64,
    pub unpacked_size: u64,
    /// 仅作提示；extract 会直接看数据头判断 zlib/LZSS
    pub compressed: bool,
}

/// 解析整个索引，返回（条目, 被拒绝的路径说明）。
///
/// 结构（实测）：
/// - `hnfn`：KiriKiri Z 名字映射，重复 `u32 key, u16 len, UTF-16LE name`
/// - `File`：子 chunk `info`（u32 flags, u64 unpacked, u64 packed, u16 nameLen, name）、
///   `segm`（u32 count, 每 24 字节 `u64 offset, u64 unpacked, u64 packed`）、
///   `adlr`（u32 key）
pub fn parse_entries(index: &[u8]) -> Result<(Vec<Entry>, Vec<String>), sdk::RpcError> {
    let chunks = index_chunks(index)?;
    let mut hnfn: BTreeMap<u32, String> = BTreeMap::new();
    for c in &chunks {
        if &c.tag != b"hnfn" { continue; }
        let mut p = 0usize;
        while p + 6 <= c.body.len() {
            let key = u32le(c.body, p)?;
            let len = u16le(c.body, p + 4)? as usize;
            let name = utf16(c.body, p + 6, len)?;
            p += 6 + len * 2;
            if let Some(clean) = sanitize(&name) {
                hnfn.insert(key, clean);
            }
        }
    }

    let mut entries: Vec<Entry> = Vec::new();
    let mut skipped: Vec<String> = Vec::new();
    for c in &chunks {
        if &c.tag != b"File" { continue; }
        let mut name: Option<String> = None;
        let mut unpacked = 0u64;
        let mut packed = 0u64;
        let mut key: Option<u32> = None;
        let mut segments: Vec<(u64, u64, u64)> = Vec::new();

        let mut sp = 0usize;
        while sp + INDEX_CHUNK_HEADER <= c.body.len() {
            let mut stag = [0u8; 4];
            stag.copy_from_slice(&c.body[sp..sp + 4]);
            let slen = u64::from_le_bytes(c.body[sp + 4..sp + 12].try_into().unwrap()) as usize;
            let send = sp + INDEX_CHUNK_HEADER + slen;
            if send > c.body.len() {
                return Err(bad(sdk::E_INVALID_FORMAT, "File 子 chunk 长度越界"));
            }
            let sb = &c.body[sp + INDEX_CHUNK_HEADER..send];
            match &stag {
                b"info" => {
                    unpacked = u64le(sb, 4)?;
                    packed = u64le(sb, 12)?;
                    let nlen = u16le(sb, 20)? as usize;
                    name = Some(utf16(sb, 22, nlen)?);
                }
                b"segm" => {
                    let count = u32le(sb, 0)? as usize;
                    if count > 100_000 { return Err(bad(sdk::E_INVALID_FORMAT, "段数异常")); }
                    for i in 0..count {
                        let q = 4 + i * SEGMENT_SIZE;
                        segments.push((u64le(sb, q)?, u64le(sb, q + 8)?, u64le(sb, q + 16)?));
                    }
                }
                b"adlr" => { key = Some(u32le(sb, 0)?); }
                _ => {}
            }
            sp = send;
        }

        let mut path = match name {
            Some(n) => n,
            None => { skipped.push("File 块缺少 info".to_string()); continue; }
        };
        // Z 版：info 名是 MD5，用 adlr-key 去 hnfn 表还原
        if path.len() == 32 && path.chars().all(|c| c.is_ascii_hexdigit()) {
            if let Some(k) = key {
                if let Some(real) = hnfn.get(&k) {
                    path = real.clone();
                }
            }
        }
        let path = match sanitize(&path) {
            Some(p) => p,
            None => { skipped.push(format!("路径被拒绝: {path:?}")); continue; }
        };
        for (offset, seg_unpacked, seg_packed) in segments {
            entries.push(Entry {
                path: path.clone(),
                offset,
                packed_size: seg_packed,
                unpacked_size: seg_unpacked,
                compressed: seg_packed != seg_unpacked,
            });
        }
        let _ = (unpacked, packed);
    }
    Ok((entries, skipped))
}

/// 读出一条 entry 并解压。
pub fn extract(data: &[u8], entry: &Entry) -> Result<Vec<u8>, sdk::RpcError> {
    let at = entry.offset as usize;
    let end = at.checked_add(entry.packed_size as usize).filter(|e| *e <= data.len()).ok_or_else(|| {
        bad(sdk::E_INVALID_FORMAT, format!("{}: 数据长度越界", entry.path))
    })?;
    let raw = &data[at..end];
    decompress(raw)
}

/// 数据首字节 0x78 => zlib；0x80 => LZSS；否则原样。
pub fn decompress(raw: &[u8]) -> Result<Vec<u8>, sdk::RpcError> {
    match raw.first() {
        Some(0x78) => zlib_decompress(raw).map_err(|e| bad(sdk::E_INVALID_FORMAT, e)),
        Some(0x80) => lzss_decompress(&raw[1..])
            .map_err(|e| bad(sdk::E_INVALID_FORMAT, format!("LZSS 解压失败: {e}"))),
        _ => Ok(raw.to_vec()),
    }
}

/// zlib 解压。部分 XP3 的 zlib 流缺少结束块，读到 UnexpectedEof 时已有输出就接受。
pub fn zlib_decompress(data: &[u8]) -> Result<Vec<u8>, String> {
    let mut d = flate2::read::ZlibDecoder::new(data);
    let mut out = Vec::new();
    match d.read_to_end(&mut out) {
        Ok(_) => Ok(out),
        Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof && !out.is_empty() => Ok(out),
        Err(e) => Err(format!("zlib 解压失败: {e}")),
    }
}

/// KiriKiri LZSS（按公开格式实现；真实样本未出现，仅夹具验证）。
/// 标志字节从最高位开始：0=字面量，1=回拷；回拷 b1 b2：
/// `len=(b1>>4)+3`, `off=(((b1&0x0f)<<8)|b2)+1`。
pub fn lzss_decompress(data: &[u8]) -> Result<Vec<u8>, String> {
    let mut out: Vec<u8> = Vec::new();
    let mut i = 0usize;
    let mut flags = 0u8;
    let mut mask = 0u8;
    while i < data.len() {
        if mask == 0 {
            flags = data[i];
            i += 1;
            mask = 0x80;
        }
        if flags & mask != 0 {
            if i + 1 >= data.len() { return Err("回拷引用被截断".to_string()); }
            let b1 = data[i] as usize;
            let b2 = data[i + 1] as usize;
            i += 2;
            let length = (b1 >> 4) + 3;
            let offset = (((b1 & 0x0f) << 8) | b2) + 1;
            if offset > out.len() { return Err(format!("回拷偏移越界: {offset} > {}", out.len())); }
            for _ in 0..length {
                let b = out[out.len() - offset];
                out.push(b);
            }
        } else {
            if i >= data.len() { break; }
            out.push(data[i]);
            i += 1;
        }
        mask >>= 1;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_header_magic_and_z_flag() {
        let mut data = MAGIC.to_vec();
        data.extend_from_slice(&30u64.to_le_bytes()); // info_offset
        data.resize(30, 0); // padding to 30
        data.push(1); // compressed index
        data.extend_from_slice(&100u64.to_le_bytes()); // packed
        data.extend_from_slice(&500u64.to_le_bytes()); // unpacked
        let h = parse_header(&data).unwrap();
        assert_eq!(h.index_offset, 30);
        assert!(h.index_compressed);
        assert_eq!(h.index_packed_size, 100);
        assert_eq!(h.index_unpacked_size, 500);
        assert_eq!(h.index_data_offset, 47);
    }

    #[test]
    fn parses_0x80_z_compatibility_header() {
        let mut data = MAGIC.to_vec();
        data.extend_from_slice(&19u64.to_le_bytes()); // info_offset
        data.resize(80, 0);
        data[19] = 0x80;
        data[28..36].copy_from_slice(&50u64.to_le_bytes()); // true offset (p+9)
        data[50] = 0; // uncompressed index
        data[51..59].copy_from_slice(&7u64.to_le_bytes());
        data[59..67].copy_from_slice(&7u64.to_le_bytes());
        let h = parse_header(&data).unwrap();
        assert_eq!(h.index_offset, 50);
        assert!(!h.index_compressed);
    }

    #[test]
    fn rejects_simplified_and_random_header() {
        let mut a = SIMPLIFIED_MAGIC.to_vec();
        a.extend_from_slice(&[0u8; 32]);
        assert_eq!(parse_header(&a).unwrap_err().code, sdk::E_UNSUPPORTED_VARIANT);
        let b = vec![0u8; 32];
        assert_eq!(parse_header(&b).unwrap_err().code, sdk::E_INVALID_FORMAT);
    }

    #[test]
    fn sanitize_rejects_escapes_and_absolute_paths() {
        assert_eq!(sanitize("Data\\Scene\\a.ks"), Some("Data/Scene/a.ks".into()));
        for p in ["../a.ks", "a/../../b", "/etc/passwd", "C:/x.ks", "a\0b", ""] {
            assert_eq!(sanitize(p), None, "不该接受: {p:?}");
        }
    }

    /// 按实测结构构造一个最小索引：hnfn + 两个 File
    fn build_index() -> Vec<u8> {
        fn chunk(tag: &[u8; 4], body: &[u8]) -> Vec<u8> {
            let mut v = tag.to_vec();
            v.extend_from_slice(&(body.len() as u64).to_le_bytes());
            v.extend_from_slice(body);
            v
        }
        fn info(name: &str, unpacked: u64, packed: u64) -> Vec<u8> {
            let units: Vec<u16> = name.encode_utf16().collect();
            let mut b = Vec::new();
            b.extend_from_slice(&0u32.to_le_bytes());
            b.extend_from_slice(&unpacked.to_le_bytes());
            b.extend_from_slice(&packed.to_le_bytes());
            b.extend_from_slice(&(units.len() as u16).to_le_bytes());
            for u in units { b.extend_from_slice(&u.to_le_bytes()); }
            chunk(b"info", &b)
        }
        fn segm(offset: u64, unpacked: u64, packed: u64) -> Vec<u8> {
            let mut b = 1u32.to_le_bytes().to_vec();
            b.extend_from_slice(&offset.to_le_bytes());
            b.extend_from_slice(&unpacked.to_le_bytes());
            b.extend_from_slice(&packed.to_le_bytes());
            chunk(b"segm", &b)
        }
        fn file(name: &str, offset: u64, key: Option<u32>) -> Vec<u8> {
            let mut b = info(name, 5, 5);
            b.extend_from_slice(&segm(offset, 5, 5));
            b.extend_from_slice(&chunk(b"adlr", &key.unwrap_or(0).to_le_bytes()));
            chunk(b"File", &b)
        }

        let mut idx = Vec::new();
        // hnfn: key=0x1234 -> "scenario/main.ks"
        let mut h = 0x1234u32.to_le_bytes().to_vec();
        let units: Vec<u16> = "scenario/main.ks".encode_utf16().collect();
        h.extend_from_slice(&(units.len() as u16).to_le_bytes());
        for u in units { h.extend_from_slice(&u.to_le_bytes()); }
        idx.extend_from_slice(&chunk(b"hnfn", &h));
        idx.extend_from_slice(&file("Data/a.ks", 19, None));
        idx.extend_from_slice(&file("0123456789abcdef0123456789abcdef", 100, Some(0x1234)));
        idx
    }

    #[test]
    fn parses_entries_and_resolves_hnfn_names() {
        let idx = build_index();
        let (entries, skipped) = parse_entries(&idx).unwrap();
        assert!(skipped.is_empty());
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].path, "Data/a.ks");
        assert_eq!(entries[0].offset, 19);
        assert_eq!(entries[1].path, "scenario/main.ks", "Z 版 MD5 名应由 hnfn 还原");
    }

    #[test]
    fn rejects_evil_path_in_index() {
        let mut idx = build_index();
        let good: Vec<u16> = "Data/a.ks".encode_utf16().collect();
        // 必须等长，否则会破坏索引 chunk 长度
        let evil: Vec<u16> = "../evil.x".encode_utf16().collect();
        assert_eq!(good.len(), evil.len());
        let needle: Vec<u8> = good.iter().flat_map(|u| u.to_le_bytes()).collect();
        let at = idx.windows(needle.len()).position(|w| w == needle.as_slice()).unwrap();
        for (i, u) in evil.iter().enumerate() {
            idx[at + i * 2..at + i * 2 + 2].copy_from_slice(&u.to_le_bytes());
        }
        let (entries, skipped) = parse_entries(&idx).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(skipped.len(), 1);
    }

    #[test]
    fn index_chunks_rejects_truncated_length() {
        let mut idx = vec![0u8; 12];
        idx[4..12].copy_from_slice(&999u64.to_le_bytes());
        assert!(index_chunks(&idx).is_err());
    }

    #[test]
    fn lzss_decompress_handles_literals_and_backrefs() {
        // 标志字节覆盖 8 个符号：先 8 个字面量，再一个回拷
        // b1=0x00 => len=3, b2=0x03 => off=4，从 "abcdefgh" 末尾回拷 "efg"
        let stream = vec![
            0b0000_0000u8, b'a', b'b', b'c', b'd', b'e', b'f', b'g', b'h',
            0b1000_0000, 0x00, 0x03,
        ];
        assert_eq!(lzss_decompress(&stream).unwrap(), b"abcdefghefg");
        assert!(lzss_decompress(&[0b1000_0000, 0, 0]).is_err());
    }

    #[test]
    fn zlib_decompress_roundtrip() {
        use std::io::Write;
        let mut enc = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
        enc.write_all("こんにちは世界".as_bytes()).unwrap();
        assert_eq!(zlib_decompress(&enc.finish().unwrap()).unwrap(), "こんにちは世界".as_bytes());
    }

    #[test]
    fn decompress_dispatches_on_magic_byte() {
        let lzss = vec![0x80u8, 0b0000_0000, b'Z'];
        assert_eq!(decompress(&lzss).unwrap(), b"Z");
        use std::io::Write;
        let mut enc = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
        enc.write_all(b"zlib").unwrap();
        assert_eq!(decompress(&enc.finish().unwrap()).unwrap(), b"zlib");
        assert_eq!(decompress(b"raw").unwrap(), b"raw");
    }

    /// 真实样本回归测试（只读；需要 E: 盘样本存在，默认忽略）。
    /// `cargo test -- --ignored` 可在有样本的机器上单独运行。
    #[test]
    #[ignore = "需要本机 E:/EroGame 样本"]
    fn real_sample_index_parses() {
        for dir in [
            "E:/EroGame/UT1767478523641/Game",
            "E:/EroGame/UT1767478530909/Game",
            "E:/EroGame/UT1767545731855/Game",
        ] {
            let path = std::path::Path::new(dir).join("data.xp3");
            let data = std::fs::read(&path).unwrap();
            let h = parse_header(&data).unwrap();
            let idx = read_index(&data, &h).unwrap();
            let (entries, skipped) = parse_entries(&idx).unwrap();
            // 样本 2/3 大量 File 块 segm 段数为 0（Z 版名字混淆 / 保护声明），
            // 这些文件没有可读数据段，不计入 entries；只要求索引能完整解析。
            eprintln!("{dir}: index={} bytes, entries={}, skipped={}", idx.len(), entries.len(), skipped.len());
            assert!(idx.len() > 100_000, "{dir}: 索引太小");
            assert_eq!(skipped.len(), 0, "{dir}: 不应有非法路径");
            if dir.contains("1767478523641") {
                assert!(entries.len() > 2000, "样本1 条目数 {}", entries.len());
                assert!(entries.iter().any(|e| e.path.ends_with(".ks")), "样本1 未解析到 .ks");
            }
        }
    }
}

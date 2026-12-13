//! `Scripts.rvdata2` 的读写
//!
//! 结构极简，所以**不复用通用 Marshal 读写器**，而是写一个只认
//! 「Array<[Integer, String, String]>」的专用读写器：
//!
//! ```text
//! 04 08            Marshal 4.8
//! "[" n            n 个脚本段
//!   "[" 3
//!     "i" id       Integer
//!     <name>       字符串（可能带编码标记）
//!     <code>       zlib 压缩后的 Ruby 源码（可能带编码标记）
//! ```
//!
//! ## 编码标记必须原样保留
//!
//! Ruby 1.9 给非 ASCII-8BIT 字符串加 `I` 包装并标 `:E`（UTF-8）。实测两类工程行为不同：
//!
//! | 工程 | `name` | `code` |
//! |---|---|---|
//! | UT1768232871047 | `I` 包装（UTF-8） | **裸 `"`（ASCII-8BIT）** |
//! | UT1768325901511 | `I` 包装（UTF-8） | `I` 包装（UTF-8） |
//!
//! 统一按某一种写回都会改变字节，而**改变字节不是"无害差异"**：`code` 被当 UTF-8 解析时，
//! 压缩数据里的非 ASCII 字节会让 Ruby 抛 `invalid byte sequence`。
//! 所以读取时记录标记、写回时复现 —— 只有这样产物才能与原文件逐字节相同。
//!
//! 复用原始段的 `code` 字节（已压缩）而不是解压后重压，也是同一个道理：
//! 保证原有段与游戏原文件完全一致，出问题时可以确定不是我们改的。

#[derive(Debug, Clone)]
pub struct Segment {
    pub id: i64,
    pub name: Vec<u8>,
    /// zlib 压缩后的源码字节，原样保留
    pub code: Vec<u8>,
    /// `name` 是否带 `I` + `:E`（UTF-8）标记
    pub name_utf8: bool,
    /// `code` 是否带 `I` + `:E`（UTF-8）标记
    pub code_utf8: bool,
}

struct Cur<'a> {
    b: &'a [u8],
    p: usize,
}

impl<'a> Cur<'a> {
    fn new(b: &'a [u8]) -> Self {
        Self { b, p: 0 }
    }

    fn u8(&mut self) -> Result<u8, String> {
        let v = *self.b.get(self.p).ok_or("读取越过末尾")?;
        self.p += 1;
        Ok(v)
    }

    fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        if self.p + n > self.b.len() {
            return Err(format!("需要 {n} 字节但只剩 {}", self.b.len() - self.p));
        }
        let s = &self.b[self.p..self.p + n];
        self.p += n;
        Ok(s)
    }

    /// Ruby `r_long`：0 单字节；1..4 → N 字节小端；5..127 → c-5；-128..-5 → c+5
    fn long(&mut self) -> Result<i64, String> {
        let c = self.u8()? as i8;
        if c == 0 {
            return Ok(0);
        }
        if c > 0 {
            if c > 4 {
                return Ok(c as i64 - 5);
            }
            let bytes = self.take(c as usize)?;
            let mut x = 0i64;
            for (i, b) in bytes.iter().enumerate() {
                x |= (*b as i64) << (8 * i);
            }
            return Ok(x);
        }
        if c < -4 {
            return Ok(c as i64 + 5);
        }
        let n = (-c) as usize;
        let bytes = self.take(n)?;
        let mut x = -1i64;
        for (i, b) in bytes.iter().enumerate() {
            x &= !(0xFFi64 << (8 * i));
            x |= (*b as i64) << (8 * i);
        }
        Ok(x)
    }

    fn raw_str(&mut self) -> Result<Vec<u8>, String> {
        if self.u8()? != b'"' {
            return Err("期望字符串前缀 '\"'".to_string());
        }
        let n = self.long()?;
        if n < 0 {
            return Err(format!("字符串长度为负: {n}"));
        }
        Ok(self.take(n as usize)?.to_vec())
    }

    /// 读一个可能带 `I` 包装的字符串，返回 (bytes, 是否 UTF-8)
    fn string(&mut self) -> Result<(Vec<u8>, bool), String> {
        if self.b.get(self.p) != Some(&b'I') {
            return Ok((self.raw_str()?, false));
        }
        self.p += 1;
        let bytes = self.raw_str()?;
        // ivar 表：个数 + (符号, 值)*。RM 只会写 `:E => true`
        let n = self.long()?;
        let mut utf8 = false;
        for _ in 0..n.max(0) {
            let key = self.symbol()?;
            let val = self.simple_value()?;
            if key == "E" && val == Some(true) {
                utf8 = true;
            }
        }
        Ok((bytes, utf8))
    }

    fn symbol(&mut self) -> Result<String, String> {
        match self.u8()? {
            b':' => {
                let n = self.long()?;
                if n < 0 {
                    return Err("符号长度为负".to_string());
                }
                Ok(String::from_utf8_lossy(self.take(n as usize)?).to_string())
            }
            b';' => {
                // 符号表引用。这里只需区分"是不是 E"，号码本身不重要：
                // RM 的字符串 ivar 表里只会出现 E 一个符号
                let _ = self.long()?;
                Ok("E".to_string())
            }
            other => Err(format!("期望符号，得到 0x{other:02X}")),
        }
    }

    /// 只够跳过 RM 会写的那几种简单值
    fn simple_value(&mut self) -> Result<Option<bool>, String> {
        match self.u8()? {
            b'T' => Ok(Some(true)),
            b'F' => Ok(Some(false)),
            b'0' => Ok(None),
            b'i' => {
                let _ = self.long()?;
                Ok(None)
            }
            other => Err(format!("未预期的 ivar 值类型 0x{other:02X}")),
        }
    }
}

/// Ruby 的 `w_long`，**用最短形式**：
/// 0 → 单字节 0；1..122 → c+5；-123..-1 → c-5；
/// 其余用 N 个字节（N 取最短），先写 N（负数写 -N），再写 N 个小端字节。
fn w_long(out: &mut Vec<u8>, v: i64) {
    if v == 0 {
        out.push(0);
        return;
    }
    if (1..123).contains(&v) {
        out.push((v + 5) as u8);
        return;
    }
    if (-123..0).contains(&v) {
        out.push((v - 5) as i8 as u8);
        return;
    }
    let le = v.to_le_bytes();
    let mut n = 0usize;
    if v > 0 {
        while n < 4 && (v >> (8 * n)) > 0 {
            n += 1;
        }
    } else {
        while n < 4 && (v >> (8 * n)) != -1 {
            n += 1;
        }
    }
    let n = n.max(1);
    out.push(if v > 0 { n as u8 } else { (-(n as i8)) as u8 });
    out.extend_from_slice(&le[..n]);
}

/// 写字符串。`utf8` 为 true 时加 `I` + `:E`(UTF-8) 标记。
///
/// 符号只声明一次：第一次用字面量 `:E`，之后用符号表引用 `;0`。
/// 两者语义等价，但引用形式少一个字节 —— 而且只有这样，
/// 重新编码的段才可能与 Ruby 自己 dump 的**逐字节相同**。
fn w_str(out: &mut Vec<u8>, bytes: &[u8], utf8: bool, e_defined: &mut bool) {
    if !utf8 {
        out.push(b'"');
        w_long(out, bytes.len() as i64);
        out.extend_from_slice(bytes);
        return;
    }
    out.push(b'I');
    out.push(b'"');
    w_long(out, bytes.len() as i64);
    out.extend_from_slice(bytes);
    out.push(6); // ivar 个数 = 1
    if *e_defined {
        out.push(b';');
        w_long(out, 0); // 符号表索引 0
    } else {
        out.push(b':');
        w_long(out, 1); // 符号 "E" 的长度
        out.push(b'E');
        *e_defined = true;
    }
    out.push(b'T'); // true
}

pub fn read_segments(raw: &[u8]) -> Result<Vec<Segment>, String> {
    let mut c = Cur::new(raw);
    if c.take(2)? != [0x04, 0x08] {
        return Err("不是 Marshal 4.8".to_string());
    }
    if c.u8()? != b'[' {
        return Err("顶层不是数组".to_string());
    }
    let n = c.long()?;
    if n < 0 {
        return Err(format!("段数为负: {n}"));
    }
    let mut out = Vec::with_capacity(n as usize);
    for i in 0..n {
        if c.u8()? != b'[' {
            return Err(format!("第 {i} 段不是数组"));
        }
        let fields = c.long()?;
        if fields < 3 {
            return Err(format!("第 {i} 段字段数不足 3"));
        }
        if c.u8()? != b'i' {
            return Err(format!("第 {i} 段 id 不是 Integer"));
        }
        let id = c.long()?;
        let (name, name_utf8) = c.string()?;
        let (code, code_utf8) = c.string()?;
        out.push(Segment { id, name, code, name_utf8, code_utf8 });
    }
    Ok(out)
}

pub fn write_segments(segs: &[Segment]) -> Vec<u8> {
    let mut out = Vec::with_capacity(segs.iter().map(|s| s.code.len() + 24).sum());
    out.extend_from_slice(&[0x04, 0x08]);
    out.push(b'[');
    w_long(&mut out, segs.len() as i64);
    let mut e_defined = false;
    for s in segs {
        out.push(b'[');
        w_long(&mut out, 3);
        out.push(b'i');
        w_long(&mut out, s.id);
        w_str(&mut out, &s.name, s.name_utf8, &mut e_defined);
        w_str(&mut out, &s.code, s.code_utf8, &mut e_defined);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seg(id: i64, name: &[u8], code: &[u8], nu: bool, cu: bool) -> Segment {
        Segment { id, name: name.to_vec(), code: code.to_vec(), name_utf8: nu, code_utf8: cu }
    }

    #[test]
    fn long_uses_minimal_form() {
        let enc = |v: i64| {
            let mut o = Vec::new();
            w_long(&mut o, v);
            o
        };
        assert_eq!(enc(0), vec![0]);
        assert_eq!(enc(1), vec![6]);
        assert_eq!(enc(122), vec![127]);
        // 123 起改用「字节数 + 小端」，且字节数取最短
        assert_eq!(enc(123), vec![1, 123]);
        assert_eq!(enc(374), vec![2, 0x76, 0x01]);
        assert_eq!(enc(-124), vec![0xFF, 0x84]);
        // 每个值都能读回来
        for v in [0i64, 1, 122, 123, 374, 65535, 1 << 24, -1, -122, -123, -124, -65535] {
            let buf = enc(v);
            let mut c = Cur::new(&buf);
            assert_eq!(c.long().unwrap(), v, "往返失败: {v}");
        }
    }

    #[test]
    fn roundtrip_preserves_encoding_flags() {
        let segs = vec![
            // name 带 UTF-8 标记、code 是二进制 —— 实测工程里真实存在的组合
            seg(1, b"Vocab", &[0x78, 0x9C, 0x03], true, false),
            seg(2, &[0xE3, 0x81, 0x82], &[9, 8], true, true),
            seg(300, b"", &[], false, false),
        ];
        let bytes = write_segments(&segs);
        let back = read_segments(&bytes).expect("读回失败");
        assert_eq!(back.len(), 3);
        for (a, b) in segs.iter().zip(back.iter()) {
            assert_eq!(a.id, b.id);
            assert_eq!(a.name, b.name);
            assert_eq!(a.code, b.code);
            assert_eq!(a.name_utf8, b.name_utf8, "id={} 的 name 标记丢了", a.id);
            assert_eq!(a.code_utf8, b.code_utf8, "id={} 的 code 标记丢了", a.id);
        }
        // 再写一次必须逐字节相同（符号表记账不能漂）
        assert_eq!(write_segments(&back), bytes);
    }

    #[test]
    fn symbol_is_declared_once() {
        let segs = vec![seg(1, b"A", b"B", true, true), seg(2, b"C", b"D", true, true)];
        let bytes = write_segments(&segs);
        // 第一个字符串用字面量 `:E`，之后用 `;0`
        assert_eq!(bytes.iter().filter(|b| **b == b':').count(), 1);
        assert_eq!(bytes.iter().filter(|b| **b == b';').count(), 3);
    }

    #[test]
    fn rejects_non_array_and_truncated() {
        assert!(read_segments(&[0x04, 0x08, 0x30]).is_err()); // nil 不是数组
        assert!(read_segments(&[0x04, 0x08, b'[', 6, b'[']).is_err()); // 段被截断
        assert!(read_segments(&[0x03, 0x08]).is_err()); // 不是 4.8
    }
}

//! Ruby Marshal 4.8 读取器（只读，够用即止）
//!
//! 只用来看 `.rvdata2` 的结构，不做序列化。刻意保留原始字节（`Value::Str`），
//! 因为 RM 的文本是 UTF-8，而文件名/资源名可能是别的编码，交给调用方决定怎么解。
//!
//! Scripts.rvdata2 的写回不走这里 —— 见 `scripts.rs` 的专用读写器。
//!
//! 实现里有两个坑，都是踩出来的：
//! 1. **类名和 ivar 键是 Marshal Symbol**，流里带 `0x3A` 前缀，不能当裸字符串读
//! 2. **重复出现的符号用符号表引用**（`0x3B` + 索引），不维护符号表的话
//!    第二次出现的 `@list` / `@code` 会解析成垃圾，表现为「对象里根本没有 list 字段」

use std::fmt;

const MAX_DEPTH: usize = 64;

#[derive(Debug, Clone)]
#[allow(dead_code)] // 完整建模 Marshal 的取值域，未必每种都用到
pub enum Value {
    Nil,
    Bool(bool),
    Int(i64),
    Float(f64),
    /// 原始字节（RM 的文本是 UTF-8，但资源名不保证）
    Str(Vec<u8>),
    Sym(String),
    Array(Vec<Value>),
    /// 保序键值对，不用 HashMap（键可能是任意 Value）
    Map(Vec<(Value, Value)>),
    Obj { class: String, ivars: Vec<(String, Value)> },
    /// `u` 类型（RGSS 的 Table / Color / Tone），只记录长度，不解内容
    User { class: String, len: usize },
    /// `@` 对象引用。当前不为它维护对象表，只计数，避免误解析
    Link(usize),
}

impl Value {
    pub fn as_int(&self) -> Option<i64> {
        match self {
            Value::Int(v) => Some(*v),
            _ => None,
        }
    }

    pub fn as_bytes(&self) -> Option<&[u8]> {
        match self {
            Value::Str(b) => Some(b),
            _ => None,
        }
    }

    pub fn as_array(&self) -> Option<&Vec<Value>> {
        match self {
            Value::Array(a) => Some(a),
            _ => None,
        }
    }

    /// 按 ivar 名取字段（名字已去掉 `@` 前缀）
    pub fn field(&self, name: &str) -> Option<&Value> {
        match self {
            Value::Obj { ivars, .. } => ivars.iter().find(|(k, _)| k == name).map(|(_, v)| v),
            _ => None,
        }
    }

    pub fn class_of(&self) -> Option<&str> {
        match self {
            Value::Obj { class, .. } | Value::User { class, .. } => Some(class),
            _ => None,
        }
    }

    /// 文本解码：优先 UTF-8，失败再按 GBK 之外的方式宽松处理
    pub fn text(&self) -> Option<String> {
        match self {
            Value::Str(b) => Some(String::from_utf8_lossy(b).to_string()),
            Value::Sym(s) => Some(s.clone()),
            _ => None,
        }
    }
}

#[derive(Debug)]
pub struct MarshalError {
    pub message: String,
    pub offset: usize,
}

impl fmt::Display for MarshalError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}（偏移 {}）", self.message, self.offset)
    }
}

pub struct Reader<'a> {
    buf: &'a [u8],
    pos: usize,
    symbols: Vec<String>,
    /// 遇到的对象引用个数，用于诊断：为 0 说明这份数据没有用到对象表
    pub links: usize,
}

impl<'a> Reader<'a> {
    pub fn new(buf: &'a [u8]) -> Self {
        Self { buf, pos: 0, symbols: Vec::new(), links: 0 }
    }

    fn err<T>(&self, msg: impl Into<String>) -> Result<T, MarshalError> {
        Err(MarshalError { message: msg.into(), offset: self.pos })
    }

    fn u8(&mut self) -> Result<u8, MarshalError> {
        if self.pos >= self.buf.len() {
            return self.err("读取越过缓冲区末尾");
        }
        let b = self.buf[self.pos];
        self.pos += 1;
        Ok(b)
    }

    fn take(&mut self, n: usize) -> Result<&'a [u8], MarshalError> {
        if self.pos + n > self.buf.len() {
            return self.err(format!("需要 {n} 字节但只剩 {}", self.buf.len() - self.pos));
        }
        let s = &self.buf[self.pos..self.pos + n];
        self.pos += n;
        Ok(s)
    }

    /// Ruby 的 r_long：1..4 → 多字节小端；5..127 → c-5；-4..-1 → 负数多字节；-128..-5 → c+5
    fn long(&mut self) -> Result<i64, MarshalError> {
        let c = self.u8()? as i8;
        if c == 0 {
            return Ok(0);
        }
        if c > 0 {
            if c > 4 {
                return Ok(c as i64 - 5);
            }
            let bytes = self.take(c as usize)?;
            let mut x: i64 = 0;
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
        let mut x: i64 = -1;
        for (i, b) in bytes.iter().enumerate() {
            x &= !(0xFFi64 << (8 * i));
            x |= (*b as i64) << (8 * i);
        }
        Ok(x)
    }

    fn str_raw(&mut self) -> Result<Vec<u8>, MarshalError> {
        let n = self.long()?;
        if n < 0 {
            return self.err(format!("字符串长度为负: {n}"));
        }
        Ok(self.take(n as usize)?.to_vec())
    }

    /// 读一个符号的「正文」并登记到符号表
    fn sym_body(&mut self) -> Result<String, MarshalError> {
        let raw = self.str_raw()?;
        let s = String::from_utf8_lossy(&raw).to_string();
        self.symbols.push(s.clone());
        Ok(s)
    }

    /// 读一个完整的 Symbol（带 0x3A / 0x3B 前缀），用于类名
    fn symbol(&mut self) -> Result<String, MarshalError> {
        let t = self.u8()?;
        match t {
            0x3A => self.sym_body(),
            0x3B => {
                let i = self.long()?;
                match usize::try_from(i).ok().and_then(|i| self.symbols.get(i)) {
                    Some(s) => Ok(s.clone()),
                    None => self.err(format!("符号表索引越界: {i}")),
                }
            }
            other => self.err(format!("期望符号前缀 0x3A/0x3B，得到 0x{other:02X}")),
        }
    }

    /// 顶层入口：校验 `\x04\x08` 后读一个对象
    pub fn read(&mut self) -> Result<Value, MarshalError> {
        let head = self.take(2)?;
        if head != [0x04, 0x08] {
            return self.err(format!(
                "不是 Marshal 4.8（头部 {:02X} {:02X}）",
                head[0], head[1]
            ));
        }
        let v = self.value(0)?;
        Ok(v)
    }

    fn value(&mut self, depth: usize) -> Result<Value, MarshalError> {
        if depth > MAX_DEPTH {
            return self.err("嵌套层级过深");
        }
        let t = self.u8()?;
        match t {
            0x30 => Ok(Value::Nil),          // '0'
            0x54 => Ok(Value::Bool(true)),   // 'T'
            0x46 => Ok(Value::Bool(false)),  // 'F'
            0x69 => Ok(Value::Int(self.long()?)), // 'i'
            0x3A => {                        // ':'
                let s = self.sym_body()?;
                Ok(Value::Sym(s))
            }
            0x3B => {                        // ';'
                let i = self.long()?;
                match usize::try_from(i).ok().and_then(|i| self.symbols.get(i)) {
                    Some(s) => Ok(Value::Sym(s.clone())),
                    None => self.err(format!("符号表索引越界: {i}")),
                }
            }
            0x22 => Ok(Value::Str(self.str_raw()?)), // '"'
            0x49 => {                        // 'I' 带 ivar 包装（字符串编码标记）
                let inner = self.value(depth + 1)?;
                let n = self.long()?;
                for _ in 0..n.max(0) {
                    let _ = self.value(depth + 1)?; // 键
                    let _ = self.value(depth + 1)?; // 值
                }
                Ok(inner)
            }
            0x5B => {                        // '['
                let n = self.long()?;
                let mut out = Vec::new();
                for _ in 0..n.max(0) {
                    out.push(self.value(depth + 1)?);
                }
                Ok(Value::Array(out))
            }
            0x7B => {                        // '{'
                let n = self.long()?;
                let mut out = Vec::new();
                for _ in 0..n.max(0) {
                    let k = self.value(depth + 1)?;
                    let v = self.value(depth + 1)?;
                    out.push((k, v));
                }
                Ok(Value::Map(out))
            }
            0x66 => {                        // 'f'
                let raw = self.str_raw()?;
                let s = String::from_utf8_lossy(&raw).to_string();
                let v = match s.as_str() {
                    "inf" => f64::INFINITY,
                    "-inf" => f64::NEG_INFINITY,
                    "nan" => f64::NAN,
                    _ => s.parse::<f64>().unwrap_or(0.0),
                };
                Ok(Value::Float(v))
            }
            0x6C => {                        // 'l' Bignum
                let sign = self.u8()? as i8 as i64;
                let n = {
                    let b = self.take(2)?;
                    u16::from_le_bytes([b[0], b[1]]) as usize
                };
                let bytes = self.take(n * 4)?;
                let mut x: i64 = 0;
                for i in 0..(n * 2).min(4) {
                    let w = u16::from_le_bytes([bytes[i * 2], bytes[i * 2 + 1]]) as i64;
                    x |= w << (16 * i);
                }
                Ok(Value::Int(x * sign))
            }
            0x6F => {                        // 'o' 普通对象
                let class = self.symbol()?;
                let n = self.long()?;
                let mut ivars = Vec::new();
                for _ in 0..n.max(0) {
                    let k = self.value(depth + 1)?;
                    let v = self.value(depth + 1)?;
                    let key = match k {
                        Value::Sym(s) => normalize_ivar(&s),
                        Value::Str(b) => normalize_ivar(&String::from_utf8_lossy(&b)),
                        _ => continue,
                    };
                    ivars.push((key, v));
                }
                Ok(Value::Obj { class, ivars })
            }
            0x75 => {                        // 'u' UserDefined（Table/Color/Tone）
                let class = self.symbol()?;
                let n = self.long()?;
                if n < 0 {
                    return self.err(format!("UserDefined 长度为负: {n}"));
                }
                let _ = self.take(n as usize)?;
                Ok(Value::User { class, len: n as usize })
            }
            0x55 => {                        // 'U' UserMarshal
                let class = self.symbol()?;
                let v = self.value(depth + 1)?;
                Ok(Value::Obj { class, ivars: vec![("value".to_string(), v)] })
            }
            0x53 => {                        // 'S' Struct
                let class = self.symbol()?;
                let n = self.long()?;
                let mut ivars = Vec::new();
                for _ in 0..n.max(0) {
                    let k = self.value(depth + 1)?;
                    let v = self.value(depth + 1)?;
                    let key = match k {
                        Value::Sym(s) => normalize_ivar(&s),
                        _ => continue,
                    };
                    ivars.push((key, v));
                }
                Ok(Value::Obj { class, ivars })
            }
            0x65 | 0x43 | 0x64 => {          // 'e' extended / 'C' subclass / 'd' Data
                let _ = self.symbol()?;
                self.value(depth + 1)
            }
            0x6D | 0x4D | 0x63 => {          // 'm' module / 'M' class / 'c' class
                let s = self.symbol()?;
                Ok(Value::Sym(s))
            }
            0x2F => {                        // '/' Regexp
                let _ = self.str_raw()?;
                let _ = self.u8()?;
                Ok(Value::Nil)
            }
            0x40 => {                        // '@' 对象引用
                let i = self.long()?;
                self.links += 1;
                Ok(Value::Link(usize::try_from(i).unwrap_or(0)))
            }
            other => self.err(format!(
                "未处理的类型 0x{other:02X}（上下文 {}）",
                hex_around(self.buf, self.pos.saturating_sub(6))
            )),
        }
    }
}

/// ivar 键形如 `:@list`，统一成 `list`
fn normalize_ivar(s: &str) -> String {
    s.trim_start_matches(':').trim_start_matches('@').to_string()
}

fn hex_around(buf: &[u8], start: usize) -> String {
    let end = (start + 12).min(buf.len());
    buf[start..end].iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(" ")
}

pub fn parse(buf: &[u8]) -> Result<(Value, usize), MarshalError> {
    let mut r = Reader::new(buf);
    let v = r.read()?;
    let consumed = r.pos;
    Ok((v, consumed))
}

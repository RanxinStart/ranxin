//! 翻译表的外部表示
//!
//! 游戏内（Ruby 1.9 / RGSS3）**没有 JSON 标准库**，MTool 因此自带了一个
//! `ruby/json.rb`。这里不走那条路：换成「转义 TSV」，Ruby 侧用 `each_line`
//! + `split("\t", 2)` 就能解析，零依赖、零语法风险。
//!
//! 格式：
//!
//! ```text
//! <转义后的原文>\t<转义后的译文>\n
//! ```
//!
//! 转义只处理四个字符：`\\` `\t` `\n` `\r`。顺序很重要 —— 反斜杠必须最先处理，
//! 否则 `\n` 会被二次转义。
//!
//! 为什么不用 `Marshal.dump`：那需要在 Rust 侧实现完整的 Marshal 写入器
//! （对象表、符号表、编码 ivar），出错面比收益大得多。

use std::collections::BTreeMap;

/// 键/值长度上限。RM 的正文极少超过几百字符，超过这个量级的基本是资源名拼串
pub const MAX_LEN: usize = 4000;

pub fn escape(s: &str) -> String {
    let mut o = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '\\' => o.push_str("\\\\"),
            '\t' => o.push_str("\\t"),
            '\n' => o.push_str("\\n"),
            '\r' => o.push_str("\\r"),
            _ => o.push(c),
        }
    }
    o
}

/// 指令行前缀。用 `#!` 而不是 `#`，避免原文以井号开头的条目被误判成指令
pub const FONT_DIRECTIVE: &str = "#!font=";

pub fn render(map: &BTreeMap<String, String>) -> String {
    let mut o = String::with_capacity(map.len() * 48);
    for (k, v) in map {
        let ek = escape(k);
        // 原文以 # 开头时加一层转义：否则游戏侧会把这一行当成 `#!` 指令跳过
        if ek.starts_with('#') {
            o.push('\\');
        }
        o.push_str(&ek);
        o.push('\t');
        o.push_str(&escape(v));
        o.push('\n');
    }
    o
}

/// 表头 + 条目。字体是行内指令，游戏侧读完即设 `Font.default_name`：
/// VX Ace 默认字体（VL Gothic）缺简体字形，不换字体会出现方块。
pub fn render_with_font(map: &BTreeMap<String, String>, font: Option<&str>) -> String {
    let mut o = String::with_capacity(map.len() * 48 + 64);
    if let Some(f) = font {
        if !f.is_empty() {
            o.push_str(FONT_DIRECTIVE);
            o.push_str(f);
            o.push('\n');
        }
    }
    o.push_str(&render(map));
    o
}

/// 乱码占比。CJK 扩展 A（U+3400–U+4DBF）与私用区（U+E000–U+F8FF）
/// 在正常中文里几乎不出现，成片出现说明是编码/字库转换坏了。
///
/// 阈值与前端 `detectGarbled` 保持一致（> 2%），避免两边判断不同。
pub fn garbled_ratio(s: &str) -> f32 {
    let mut bad = 0usize;
    let mut n = 0usize;
    for c in s.chars() {
        n += 1;
        let u = c as u32;
        if (0x3400..0x4DC0).contains(&u) || (0xE000..0xF900).contains(&u) {
            bad += 1;
        }
    }
    if n == 0 {
        0.0
    } else {
        bad as f32 / n as f32
    }
}

/// 估算文本在游戏里的显示宽度（列数）。
///
/// RM 的窗口按**像素宽**换行，没有字体度量就只能退回字符宽度近似：
/// CJK / 全角标点算 2 列，其余算 1 列。这个近似对「判断是否明显变长」够用，
/// 但不该拿来算精确行数。
pub fn display_width(s: &str) -> usize {
    s.chars()
        .map(|c| {
            let u = c as u32;
            let wide = (0x1100..=0x115F).contains(&u)      // 韩文字母
                || (0x2E80..=0xA4CF).contains(&u)          // CJK 部首 / 假名 / 汉字 / 注音
                || (0xAC00..=0xD7A3).contains(&u)          // 韩文音节
                || (0xF900..=0xFAFF).contains(&u)          // CJK 兼容汉字
                || (0xFE30..=0xFE6F).contains(&u)          // CJK 兼容形式
                || (0xFF00..=0xFF60).contains(&u)          // 全角 ASCII
                || (0xFFE0..=0xFFE6).contains(&u);
            if wide {
                2
            } else {
                1
            }
        })
        .sum()
}

/// 一条「译文比原文长很多」的提醒
#[derive(Debug, Clone)]
pub struct OverflowHit {
    pub key: String,
    pub original_width: usize,
    pub translated_width: usize,
}

/// 找出译文明显变长的条目。
///
/// 为什么不做硬截断：截断会**静默丢内容**，而溢出只是观感问题；
/// 用户需要知道的是「哪些条目可能把对话框撑爆」，而不是让工具替他删字。
///
/// 判定要同时满足两条，避免把「原文两个字、译文四个字」这种正常情况算进去：
/// - 译文宽度 ≥ `min_width`（默认 40 列 ≈ 半个对话框）
/// - 译文宽度 > 原文宽度 × `ratio`（默认 1.8 倍）
pub fn long_translations(
    map: &BTreeMap<String, String>,
    min_width: usize,
    ratio: f32,
    limit: usize,
) -> (usize, Vec<OverflowHit>) {
    let mut flagged = 0usize;
    let mut samples: Vec<OverflowHit> = Vec::new();
    for (k, v) in map {
        let kw = display_width(k);
        let vw = display_width(v);
        if vw < min_width {
            continue;
        }
        if (vw as f32) <= (kw.max(1) as f32) * ratio {
            continue;
        }
        flagged += 1;
        if samples.len() < limit {
            samples.push(OverflowHit {
                key: k.clone(),
                original_width: kw,
                translated_width: vw,
            });
        }
    }
    (flagged, samples)
}

#[derive(Debug, Default, Clone)]
pub struct FilterStats {
    pub input: usize,
    pub kept: usize,
    pub empty_value: usize,
    pub identical: usize,
    pub garbled: usize,
    pub too_long: usize,
}

/// 剔掉不该写进游戏的条目。**这一步不能省**：
/// MTool 的 `trsNdata.json` 实测 79.9% 的译文带 CJK 扩展 A 乱码，
/// 直接写回会让游戏里出现方块字。
pub fn filter(map: BTreeMap<String, String>) -> (BTreeMap<String, String>, FilterStats) {
    let mut st = FilterStats { input: map.len(), ..Default::default() };
    let mut out = BTreeMap::new();
    for (k, v) in map {
        if k.trim().is_empty() || v.trim().is_empty() {
            st.empty_value += 1;
            continue;
        }
        if k.len() > MAX_LEN || v.len() > MAX_LEN {
            st.too_long += 1;
            continue;
        }
        if k == v {
            st.identical += 1;
            continue;
        }
        if garbled_ratio(&v) > 0.02 {
            st.garbled += 1;
            continue;
        }
        out.insert(k, v);
    }
    st.kept = out.len();
    (out, st)
}

/// 与 [`escape`] 严格互逆。游戏侧有自己的 Ruby 实现（`loader.rb` 里的 `unescape`），
/// 这份供测试与外部工具使用 —— 两边算法必须一致，否则 key 会对不上。
pub fn unescape(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c != '\\' {
            o.push(c);
            continue;
        }
        match it.next() {
            Some('n') => o.push('\n'),
            Some('t') => o.push('\t'),
            Some('r') => o.push('\r'),
            Some(other) => o.push(other),
            None => o.push('\\'),
        }
    }
    o
}

/// 从扁平 JSON 对象读翻译表。兼容 YouGuan 旧导出格式与 MTool 的 `ManualTransFile`。
pub fn from_flat_json(v: &serde_json::Value) -> Result<BTreeMap<String, String>, String> {
    let obj = match v {
        serde_json::Value::Object(o) => o,
        _ => return Err("翻译表必须是扁平的 {\"原文\": \"译文\"} 对象".to_string()),
    };
    let mut out = BTreeMap::new();
    for (k, val) in obj {
        if let Some(s) = val.as_str() {
            out.insert(k.clone(), s.to_string());
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn map(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn escape_unescape_roundtrip() {
        for s in [
            "a\\b",
            "line1\nline2",
            "tab\there",
            "#!font=evil",
            "中文\n译文",
            "trailing\\",
            "",
        ] {
            assert_eq!(unescape(&escape(s)), s, "往返失败: {s:?}");
        }
    }

    #[test]
    fn render_then_parse_symmetry() {
        let m = map(&[("a\nb", "x\ny"), ("#hash", "v"), ("plain", "译")]);
        let text = render_with_font(&m, Some("F1|F2"));
        let mut lines = text.lines();
        assert_eq!(lines.next().unwrap(), "#!font=F1|F2");

        let mut got = BTreeMap::new();
        for l in lines {
            let (k, v) = l.split_once('\t').expect("每行必须有 TAB");
            got.insert(unescape(k), unescape(v));
        }
        assert_eq!(got, m);
    }

    #[test]
    fn hash_prefixed_key_does_not_become_directive() {
        let m = map(&[("#!font=oops", "v")]);
        let text = render(&m);
        // 不能以 # 开头，否则游戏侧当成指令跳过
        assert!(text.starts_with('\\'), "实际: {text:?}");
        assert_eq!(unescape(text.lines().next().unwrap().split_once('\t').unwrap().0), "#!font=oops");
    }

    #[test]
    fn filter_drops_empty_identical_garbled_and_too_long() {
        let long_key = "x".repeat(MAX_LEN + 1);
        let m = map(&[
            ("ok", "译"),
            ("same", "same"),
            ("blank", "   "),
            ("bad", "\u{3400}\u{3400}乱码"),
            (&long_key, "v"),
        ]);
        let (kept, st) = filter(m);
        assert_eq!(st.input, 5);
        assert_eq!(st.kept, 1);
        assert_eq!(st.identical, 1);
        assert_eq!(st.empty_value, 1);
        assert_eq!(st.garbled, 1);
        assert_eq!(st.too_long, 1);
        assert!(kept.contains_key("ok"));
    }

    #[test]
    fn garbled_ratio_ignores_normal_chinese() {
        assert_eq!(garbled_ratio("这是一段正常的中文"), 0.0);
        assert!(garbled_ratio("\u{3400}\u{3400}\u{3400}") > 0.9);
        assert_eq!(garbled_ratio(""), 0.0);
    }

    #[test]
    fn flat_json_rejects_non_object() {
        let arr = serde_json::json!([1, 2, 3]);
        assert!(from_flat_json(&arr).is_err());
        let obj = serde_json::json!({ "a": "b", "n": 3 });
        let m = from_flat_json(&obj).unwrap();
        assert_eq!(m.len(), 1, "非字符串值应被跳过");
    }

    #[test]
    fn display_width_counts_cjk_as_two_columns() {
        assert_eq!(display_width("abc"), 3);
        assert_eq!(display_width("中文"), 4);
        assert_eq!(display_width("a中b"), 4);
        // 全角标点也算 2 列
        assert_eq!(display_width("！？"), 4);
        assert_eq!(display_width(""), 0);
    }

    #[test]
    fn long_translations_flags_only_obvious_overflows() {
        let short = map(&[("はい", "好")]); // 译文很短，不该报
        let (n, s) = long_translations(&short, 40, 1.8, 10);
        assert_eq!((n, s.len()), (0, 0), "短译文不该被标记");

        let huge = "这是一段非常长的译文".repeat(6); // 20 字 = 20 列 * 11
        let m = map(&[("あ", &huge)]);
        let (n, s) = long_translations(&m, 40, 1.8, 10);
        assert_eq!(n, 1);
        assert_eq!(s[0].original_width, 2);
        assert!(s[0].translated_width > 40);

        // 原文本身就长，译文只是稍长 → 不算
        let long_key = "あ".repeat(60);
        let m = map(&[(&long_key, &"い".repeat(70))]);
        let (n, _) = long_translations(&m, 40, 1.8, 10);
        assert_eq!(n, 0);
    }
}

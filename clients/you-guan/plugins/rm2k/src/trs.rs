//! 翻译表过滤与溢出统计（口径与 vxace / krkr 插件一致）。
//!
//! 【本机无样本，按 LDB/LMU 格式规范实现，未真机验证】—— 本模块只做纯字符串统计，
//! 不依赖任何引擎样本；沿用已有插件的过滤阈值，保证 UI 侧看到同一套口径。
//!
//! 过滤：空值、与原文相同、超长、乱码占比 > 2% 的条目一律剔除并计数。
//! 溢出：只提醒不截断；CJK / 全角算 2 列，译文 ≥ 40 列且 > 原文 × 1.8 才标记。

use std::collections::BTreeMap;

pub const MAX_LEN: usize = 4000;

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct FilterStats {
    pub input: usize,
    pub kept: usize,
    pub empty_value: usize,
    pub identical: usize,
    pub garbled: usize,
    pub too_long: usize,
}

/// CJK 扩展 A（U+3400–U+4DBF）与私用区在真实中文里几乎不出现。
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

pub fn filter(map: BTreeMap<String, String>) -> (BTreeMap<String, String>, FilterStats) {
    let mut st = FilterStats {
        input: map.len(),
        ..Default::default()
    };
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

pub fn display_width(s: &str) -> usize {
    s.chars()
        .map(|c| {
            let u = c as u32;
            let wide = (0x1100..=0x115F).contains(&u)
                || (0x2E80..=0xA4CF).contains(&u)
                || (0xAC00..=0xD7A3).contains(&u)
                || (0xF900..=0xFAFF).contains(&u)
                || (0xFE30..=0xFE6F).contains(&u)
                || (0xFF00..=0xFF60).contains(&u)
                || (0xFFE0..=0xFFE6).contains(&u);
            if wide {
                2
            } else {
                1
            }
        })
        .sum()
}

#[derive(Debug, Clone)]
pub struct OverflowHit {
    pub key: String,
    pub original_width: usize,
    pub translated_width: usize,
}

pub fn long_translations(
    map: &BTreeMap<String, String>,
    min_width: usize,
    ratio: f32,
    limit: usize,
) -> (usize, Vec<OverflowHit>) {
    let mut flagged = 0usize;
    let mut samples = Vec::new();
    for (k, v) in map {
        let kw = display_width(k);
        let vw = display_width(v);
        if vw < min_width || (vw as f32) <= (kw.max(1) as f32) * ratio {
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

/// 从扁平 JSON 对象读 `{原文: 译文}`。非字符串值跳过。
pub fn from_flat_json(v: &serde_json::Value) -> Result<BTreeMap<String, String>, String> {
    let obj = v
        .as_object()
        .ok_or_else(|| "翻译表必须是扁平的 {\"原文\": \"译文\"} 对象".to_string())?;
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
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    #[test]
    fn filter_drops_bad_entries_and_counts() {
        let long = "x".repeat(MAX_LEN + 1);
        let (kept, st) = filter(map(&[
            ("ok", "译"),
            ("same", "same"),
            ("blank", "   "),
            ("bad", "\u{3400}\u{3400}乱码"),
            (&long, "v"),
        ]));
        assert_eq!((st.input, st.kept), (5, 1));
        assert_eq!((st.identical, st.empty_value, st.garbled, st.too_long), (1, 1, 1, 1));
        assert!(kept.contains_key("ok"));
    }

    #[test]
    fn overflow_flags_only_long_translations() {
        let (n, s) = long_translations(&map(&[("はい", "好")]), 40, 1.8, 10);
        assert_eq!((n, s.len()), (0, 0));
        let huge = "这是一段非常长的译文".repeat(6);
        let (n, s) = long_translations(&map(&[("あ", &huge)]), 40, 1.8, 10);
        assert_eq!(n, 1);
        assert!(s[0].translated_width > 40);
    }

    #[test]
    fn flat_json_skips_non_string_values() {
        let v = serde_json::json!({ "a": "b", "n": 3 });
        assert_eq!(from_flat_json(&v).unwrap().len(), 1);
        assert!(from_flat_json(&serde_json::json!([1, 2])).is_err());
    }

    #[test]
    fn display_width_counts_cjk_as_two() {
        assert_eq!(display_width("abc"), 3);
        assert_eq!(display_width("中文"), 4);
    }
}

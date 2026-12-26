use crate::{Args, Result, number, value};
use std::collections::VecDeque;

pub const SMALL: usize = 2048;
pub const TAIL: usize = 5;

// Keep UTF-8 characters intact at either edge of a byte window.
pub fn clip(text: &str, max: usize, back: bool) -> &str {
    if text.len() <= max {
        return text;
    }
    if back {
        let mut start = text.len() - max;
        while !text.is_char_boundary(start) {
            start += 1;
        }
        &text[start..]
    } else {
        let mut end = max;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        &text[..end]
    }
}

fn tail(text: &str, n: usize) -> &str {
    let body = text.strip_suffix('\n').unwrap_or(text);
    let start = body
        .rmatch_indices('\n')
        .nth(n - 1)
        .map_or(0, |(p, _)| p + 1);
    &text[start..]
}

pub fn preview(text: &str, small: usize, count: usize, max: usize) -> &str {
    if text.len() <= small.min(max) {
        text
    } else {
        clip(tail(text, count), max, true)
    }
}

#[derive(Default)]
pub struct Query {
    head: Option<usize>,
    tail: Option<usize>,
    range: Option<(usize, usize)>,
    grep: Option<String>,
    context: usize,
    max: Option<usize>,
    all: bool,
}

impl Query {
    pub fn parse(mut args: Args) -> Result<Self> {
        let mut q = Self::default();
        while let Some(flag) = args.next() {
            match flag.as_str() {
                "--head" => q.head = Some(number(&mut args, 1, usize::MAX)?),
                "--tail" => q.tail = Some(number(&mut args, 1, usize::MAX)?),
                "--max-bytes" => q.max = Some(number(&mut args, 1, usize::MAX)?),
                "--all" => q.all = true,
                "--grep" => q.grep = Some(value(&mut args)?),
                "-C" => q.context = number(&mut args, 0, 1000)?,
                "--lines" => {
                    let spec = value(&mut args)?;
                    let (a, b) = spec.split_once(':').ok_or("expected --lines START:END")?;
                    let a: usize = a.parse()?;
                    let b: usize = b.parse()?;
                    if a == 0 || a > b {
                        return Err("invalid line range".into());
                    }
                    q.range = Some((a, b));
                }
                _ => return Err("unknown show option, see rx --help".into()),
            }
        }
        if q.head.is_some() && q.tail.is_some() {
            return Err("choose --head or --tail".into());
        }
        if q.context > 0 && q.grep.is_none() {
            return Err("-C requires --grep".into());
        }
        Ok(q)
    }

    pub fn select(&self, text: &str) -> (String, bool) {
        if self.grep.is_none()
            && self.range.is_none()
            && self.head.is_none()
            && self.tail.is_none()
            && !self.all
            && self.max.is_none()
        {
            let s = preview(text, SMALL, TAIL, SMALL);
            return (s.to_owned(), s.len() < text.len());
        }
        let (lo, hi) = self.range.unwrap_or((1, usize::MAX));
        let mut selected = String::new();
        let mut before: VecDeque<String> = VecDeque::new();
        let mut through = 0;
        for (i, line) in text.split_inclusive('\n').enumerate() {
            let n = i + 1;
            if n < lo {
                continue;
            }
            if n > hi {
                break;
            }
            if let Some(needle) = &self.grep {
                if line.contains(needle) {
                    for prev in before.drain(..) {
                        selected.push_str(&prev);
                    }
                    through = n + self.context;
                }
                if n <= through {
                    use std::fmt::Write;
                    write!(selected, "{n}: {line}").unwrap();
                } else if self.context > 0 {
                    before.push_back(format!("{n}: {line}"));
                    if before.len() > self.context {
                        before.pop_front();
                    }
                }
            } else {
                selected.push_str(line);
            }
        }
        let slice = if let Some(n) = self.tail {
            tail(&selected, n)
        } else if let Some(n) = self.head {
            let end = selected
                .match_indices('\n')
                .nth(n - 1)
                .map_or(selected.len(), |(p, _)| p + 1);
            &selected[..end]
        } else {
            &selected
        };
        let max = self.max.unwrap_or(if self.all { usize::MAX } else { 8192 });
        let result = clip(slice, max, self.tail.is_some());
        (result.to_owned(), result.len() < slice.len())
    }
}

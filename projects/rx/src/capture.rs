use crate::store::MAX_LOG;
use std::io::{self, BufRead, Read};

// Limit one logical line too: a minified document might not have a single newline.
const MAX_LINE: usize = 1024 * 1024;
const GAP: &str = "[rx: storage limit reached, intermediate lines omitted]\n";

#[derive(Default)]
struct Mask {
    private: bool,
}

impl Mask {
    fn line<'a>(&mut self, line: &'a str) -> &'a str {
        let lower = line.to_ascii_lowercase();
        if lower.contains("-----begin") && lower.contains("private key") {
            self.private = true;
        }
        if self.private {
            if lower.contains("-----end") && lower.contains("private key") {
                self.private = false;
            }
            return "[rx: private key removed]";
        }
        let sensitive = [
            "authorization:",
            "bearer ",
            "cookie:",
            "ghp_",
            "github_pat_",
            "sk-proj-",
            "x-api-key:",
            "x-auth-token:",
        ]
        .iter()
        .any(|k| lower.contains(k))
            || lower.match_indices(['=', ':']).any(|(pos, _)| {
                let part = &lower[..pos];
                let key = part.trim_end_matches([' ', '\t', '"', '\'']);
                [
                    "password",
                    "passwd",
                    "secret",
                    "token",
                    "api_key",
                    "api-key",
                    "apikey",
                    "access_key",
                    "authorization",
                    "cookie",
                ]
                .iter()
                .any(|s| key.ends_with(s))
            })
            || lower
                .split_once("://")
                .is_some_and(|(_, rest)| rest.split('/').next().unwrap_or("").contains('@'));
        if sensitive {
            "[rx: sensitive line removed]"
        } else {
            line
        }
    }
}

pub struct Capture {
    pub body: String,
    pub lines: usize,
    pub partial: bool,
}

// Both child streams write to one OS pipe. Never buffer the entire raw stream.
pub fn collect(mut input: impl BufRead) -> io::Result<Capture> {
    let mut body = String::new();
    let mut lines = 0;
    let mut mask = Mask::default();
    let mut buf = Vec::new();
    let mut partial = false;
    let mut tail = None;
    loop {
        buf.clear();
        if input
            .by_ref()
            .take((MAX_LINE + 1) as u64)
            .read_until(b'\n', &mut buf)?
            == 0
        {
            break;
        }
        lines += 1;
        let newline = buf.last() == Some(&b'\n');
        if newline {
            buf.pop();
            if buf.last() == Some(&b'\r') {
                buf.pop();
            }
        }
        let text;
        let line = if buf.len() > MAX_LINE {
            input.skip_until(b'\n')?;
            partial = true;
            "[rx: oversized line omitted]"
        } else if buf.contains(&0) {
            partial = true;
            "[rx: binary line omitted]"
        } else {
            text = String::from_utf8_lossy(&buf);
            mask.line(&text)
        };
        if body.len() + line.len() + 1 > MAX_LOG {
            // Keep the beginning plus a rolling suffix. Mark the gap in every saved copy.
            let start = *tail.get_or_insert_with(|| {
                let keep = MAX_LOG - 2 * MAX_LINE;
                let end = body.as_bytes()[..keep]
                    .iter()
                    .rposition(|&b| b == b'\n')
                    .map_or(0, |p| p + 1);
                body.truncate(end);
                body.push_str(GAP);
                body.len()
            });
            let from = body.len().saturating_sub(MAX_LINE / 2).max(start);
            let end = body.as_bytes()[from..]
                .iter()
                .position(|&b| b == b'\n')
                .map_or(body.len(), |p| from + p + 1);
            body.drain(start..end);
            partial = true;
        }
        body.push_str(line);
        if newline || buf.len() > MAX_LINE {
            body.push('\n');
        }
    }
    Ok(Capture {
        body,
        lines,
        partial,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn long_output_keeps_final_lines_after_storage_cap() {
        let row = "x".repeat(8191) + "\n";
        let data = row.repeat(MAX_LOG / 8192 + 3) + "done\n";
        let log = collect(Cursor::new(data)).unwrap();
        assert!(log.partial && log.body.contains(GAP));
        assert!(log.body.len() <= MAX_LOG && log.body.ends_with("done\n"));
    }

    #[test]
    fn long_line_does_not_hide_next_line() {
        let data = "x".repeat(MAX_LINE + 20) + "\r\n正常行\n";
        let log = collect(Cursor::new(data)).unwrap();
        assert!(log.partial);
        assert_eq!(log.lines, 2);
        assert!(log.body.ends_with("正常行\n"));
    }

    #[test]
    fn removes_credentials_before_caching() {
        let log = collect(Cursor::new(
            "Authorization: Bearer dummy_fixture\n\
            {\"api_key\": \"dummy_fixture\"}\n\
            -----BEGIN PRIVATE KEY-----\ndummy_fixture\n-----END PRIVATE KEY-----\n\
            ok\n",
        ))
        .unwrap();
        assert!(!log.body.contains("dummy_fixture"));
        assert!(log.body.ends_with("ok\n"));
    }
}

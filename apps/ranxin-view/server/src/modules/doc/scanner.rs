use std::collections::HashMap;
use std::fs;
use std::path::Path;

use crate::error::AppError;
use crate::modules::category::model::CategoryEntry;
use crate::modules::doc::model::DocEntry;

/// Parsed frontmatter + body from a markdown file.
pub struct ParsedDoc {
    pub frontmatter: HashMap<String, String>,
    pub body: String,
}

/// Normalize line endings: convert \r\n → \n and strip \r.
fn normalize_line_endings(s: &str) -> String {
    s.replace("\r\n", "\n").replace('\r', "\n")
}

/// Parse YAML frontmatter from markdown content.
/// Supports both \n and \r\n line endings.
pub fn parse_frontmatter(content: &str) -> ParsedDoc {
    let content = normalize_line_endings(content);
    let mut frontmatter = HashMap::new();
    let body;

    if content.starts_with("---\n") {
        let after_open = &content[4..];
        // Empty frontmatter: ---\n---\n...
        if after_open.starts_with("---\n") {
            body = after_open[4..].trim_start_matches('\n').to_string();
        } else if let Some(end) = after_open.find("\n---") {
            let yaml_str = &after_open[..end];
            body = after_open[end + "\n---".len()..].trim_start_matches('\n').to_string();

            for line in yaml_str.lines() {
                if let Some((key, value)) = line.split_once(':') {
                    let key = key.trim().to_string();
                    let value = value.trim().trim_matches('"').trim_matches('\'').to_string();

                    // Handle array notation: [a, b, c]
                    if value.starts_with('[') && value.ends_with(']') {
                        let arr: String = value[1..value.len() - 1]
                            .split(',')
                            .map(|s| format!("\"{}\"", s.trim().trim_matches('"').trim_matches('\'')))
                            .collect::<Vec<_>>()
                            .join(",");
                        frontmatter.insert(key, format!("[{}]", arr));
                    } else {
                        frontmatter.insert(key, value);
                    }
                }
            }
        } else {
            body = content;
        }
    } else {
        body = content;
    }

    ParsedDoc { frontmatter, body }
}

/// Scan a single index.md file into a DocEntry (含完整 body).
///
/// 用于一次性迁移：读取 markdown 文件，解析 frontmatter，把 body 一起放入 DocEntry。
fn scan_doc_file(file_path: &Path, docs_dir: &Path) -> Result<DocEntry, AppError> {
    let content = fs::read_to_string(file_path)?;
    let parsed = parse_frontmatter(&content);

    let rel_path = file_path
        .strip_prefix(docs_dir)
        .unwrap_or(file_path)
        .to_string_lossy()
        .replace('\\', "/");

    let slug = rel_path
        .strip_suffix("/index.md")
        .unwrap_or(&rel_path)
        .to_string();

    let path_segments: Vec<&str> = slug.split('/').collect();
    let category = parsed
        .frontmatter
        .get("category")
        .cloned()
        .unwrap_or_else(|| path_segments.first().unwrap_or(&"uncategorized").to_string());

    let tags_raw = parsed.frontmatter.get("tags").cloned().unwrap_or_default();
    let tags: Vec<String> = if tags_raw.starts_with('[') && tags_raw.ends_with(']') {
        tags_raw[1..tags_raw.len() - 1]
            .split(',')
            .map(|s| s.trim().trim_matches('"').trim_matches('\'').to_string())
            .filter(|s| !s.is_empty())
            .collect()
    } else {
        vec![]
    };

    Ok(DocEntry {
        slug,
        title: parsed
            .frontmatter
            .get("title")
            .cloned()
            .unwrap_or_else(|| "Untitled".to_string()),
        date: parsed.frontmatter.get("date").cloned().unwrap_or_default(),
        tags,
        category,
        cover: parsed.frontmatter.get("cover").cloned(),
        summary: parsed.frontmatter.get("summary").cloned().unwrap_or_default(),
        status: parsed
            .frontmatter
            .get("status")
            .cloned()
            .unwrap_or_else(|| "draft".to_string()),
        file_path: rel_path,
        content: parsed.body,
        version: 1,
    })
}

/// Recursively scan docs/ directory for index.md files.
fn scan_dir(dir: &Path, docs_dir: &Path, results: &mut Vec<DocEntry>) -> Result<(), AppError> {
    if !dir.is_dir() {
        return Ok(());
    }

    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();

        if path.is_dir() {
            let index_path = path.join("index.md");
            if index_path.exists() {
                match scan_doc_file(&index_path, docs_dir) {
                    Ok(doc) => results.push(doc),
                    Err(e) => log::warn!("Skipping {}: {}", index_path.display(), e),
                }
            }
            scan_dir(&path, docs_dir, results)?;
        }
    }

    Ok(())
}

/// Scan all docs and categories from the docs/ directory.
///
/// **仅用于一次性迁移**：启动时若 DB 为空且 docs_dir 仍有 index.md，
/// 调用此函数读取所有内容并批量 INSERT 到 DB。
pub fn scan_all_for_migration(docs_dir: &str) -> Result<(Vec<CategoryEntry>, Vec<DocEntry>), AppError> {
    let docs_path = Path::new(docs_dir);
    if !docs_path.exists() {
        return Ok((vec![], vec![]));
    }

    // Scan categories (top-level dirs with _index.md)
    let mut categories = Vec::new();
    for entry in fs::read_dir(docs_path)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_dir() {
            let index_path = path.join("_index.md");
            if index_path.exists() {
                let content = fs::read_to_string(&index_path)?;
                let parsed = parse_frontmatter(&content);
                let slug = path.file_name().unwrap().to_string_lossy().to_string();

                categories.push(CategoryEntry {
                    slug: slug.clone(),
                    title: parsed
                        .frontmatter
                        .get("title")
                        .cloned()
                        .unwrap_or(slug),
                    icon: parsed
                        .frontmatter
                        .get("icon")
                        .cloned()
                        .unwrap_or_else(|| "📁".to_string()),
                    description: parsed
                        .frontmatter
                        .get("description")
                        .cloned()
                        .unwrap_or_default(),
                    dir_path: path
                        .strip_prefix(docs_path)
                        .unwrap_or(&path)
                        .to_string_lossy()
                        .to_string(),
                    doc_count: 0,
                });
            }
        }
    }

    // Scan docs
    let mut docs = Vec::new();
    scan_dir(docs_path, docs_path, &mut docs)?;

    // Update doc counts
    for cat in &mut categories {
        cat.doc_count = docs.iter().filter(|d| d.category == cat.slug).count() as i64;
    }

    Ok((categories, docs))
}

/// 从 DocEntry 重建完整的 .md 文件内容（frontmatter + body）。
///
/// 用于导出接口：把 DB 中的文档序列化为原 markdown 文件格式，
/// 与原 index.md 字节级兼容。
pub fn build_markdown_from_doc(doc: &DocEntry) -> String {
    let tags_str = doc.tags.join(", ");
    format!(
        "---\ntitle: {}\ndate: {}\ncategory: {}\ntags: [{}]\nstatus: {}\nsummary: {}\n---\n\n{}",
        doc.title, doc.date, doc.category, tags_str, doc.status, doc.summary, doc.content
    )
}

/// 从 Markdown 正文自动提取摘要。
///
/// 用于 create/update 时 summary 为空的兜底：剥离 frontmatter 与常见 Markdown 语法，
/// 取纯文本的前 `max_chars` 个字符（按 Unicode 字符计数，中英文安全）。
/// 若正文为空则返回空串。
pub fn extract_summary(content: &str, max_chars: usize) -> String {
    // 复用 frontmatter 解析，只取 body，避免把 YAML 头当正文
    let body = parse_frontmatter(content).body;

    let mut text = String::new();
    for raw_line in body.lines() {
        let line = raw_line.trim();
        // 跳过空行、标题、引用、分隔线、代码围栏、图片
        if line.is_empty()
            || line.starts_with('#')
            || line.starts_with('>')
            || line.starts_with("---")
            || line.starts_with("```")
            || line.starts_with("![")
        {
            continue;
        }
        // 去掉列表前缀标记
        let line = line
            .trim_start_matches(|c| c == '-' || c == '*' || c == '+')
            .trim_start();
        // 去掉行内 Markdown 强调/代码符号
        let cleaned: String = line
            .chars()
            .filter(|c| !matches!(c, '*' | '`' | '_' | '#'))
            .collect();
        let cleaned = cleaned.trim();
        if cleaned.is_empty() {
            continue;
        }
        if !text.is_empty() {
            text.push(' ');
        }
        text.push_str(cleaned);
        // 已累计足够字符即可停止扫描
        if text.chars().count() >= max_chars {
            break;
        }
    }

    // 按 Unicode 字符截断，超出则加省略号
    if text.chars().count() > max_chars {
        let truncated: String = text.chars().take(max_chars).collect();
        format!("{}…", truncated)
    } else {
        text
    }
}

/// 从 CategoryEntry 重建 _index.md 文件内容。
pub fn build_index_md(cat: &CategoryEntry) -> String {
    format!(
        "---\ntitle: {}\nicon: {}\ndescription: {}\n---\n",
        cat.title, cat.icon, cat.description
    )
}

/// 根据 slug 计算 zip 内的相对路径，还原原目录结构：
/// `web/vue3-框架` → `web/vue3-框架/index.md`
pub fn doc_zip_path(slug: &str) -> String {
    format!("{}/index.md", slug)
}

/// `web` → `web/_index.md`
pub fn category_zip_path(slug: &str) -> String {
    format!("{}/_index.md", slug)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_frontmatter_basic() {
        let content = "---\ntitle: Hello World\ndate: 2026-05-27\n---\n\nBody content here.";
        let parsed = parse_frontmatter(content);

        assert_eq!(parsed.frontmatter.get("title").unwrap(), "Hello World");
        assert_eq!(parsed.frontmatter.get("date").unwrap(), "2026-05-27");
        assert_eq!(parsed.body, "Body content here.");
    }

    #[test]
    fn test_parse_frontmatter_with_tags() {
        let content = "---\ntitle: Test\ntags: [rust, web, api]\n---\n\nContent";
        let parsed = parse_frontmatter(content);

        let tags = parsed.frontmatter.get("tags").unwrap();
        assert!(tags.starts_with('['));
        assert!(tags.ends_with(']'));
        assert!(tags.contains("rust"));
        assert!(tags.contains("web"));
    }

    #[test]
    fn test_parse_frontmatter_no_frontmatter() {
        let content = "Just plain markdown content.";
        let parsed = parse_frontmatter(content);

        assert!(parsed.frontmatter.is_empty());
        assert_eq!(parsed.body, "Just plain markdown content.");
    }

    #[test]
    fn test_parse_frontmatter_empty() {
        let content = "---\n---\n\nBody";
        let parsed = parse_frontmatter(content);

        assert!(parsed.frontmatter.is_empty());
        assert_eq!(parsed.body, "Body");
    }

    #[test]
    fn test_parse_frontmatter_quoted_values() {
        let content = "---\ntitle: \"Quoted Title\"\nstatus: 'draft'\n---\n\nBody";
        let parsed = parse_frontmatter(content);

        assert_eq!(parsed.frontmatter.get("title").unwrap(), "Quoted Title");
        assert_eq!(parsed.frontmatter.get("status").unwrap(), "draft");
    }

    #[test]
    fn test_parse_frontmatter_multiline() {
        let content = "---\ntitle: Multi\nstatus: published\ncategory: test\ntags: [a, b]\n---\n\n# Hello\n\nParagraph";
        let parsed = parse_frontmatter(content);

        assert_eq!(parsed.frontmatter.get("title").unwrap(), "Multi");
        assert_eq!(parsed.frontmatter.get("status").unwrap(), "published");
        assert_eq!(parsed.frontmatter.get("category").unwrap(), "test");
        assert!(parsed.body.contains("# Hello"));
    }

    #[test]
    fn test_parse_frontmatter_crlf() {
        let content = "---\r\ntitle: CRLF Test\r\ndate: 2026-05-28\r\n---\r\n\r\nBody with CRLF.";
        let parsed = parse_frontmatter(content);

        assert_eq!(parsed.frontmatter.get("title").unwrap(), "CRLF Test");
        assert_eq!(parsed.frontmatter.get("date").unwrap(), "2026-05-28");
        assert_eq!(parsed.body, "Body with CRLF.");
    }

    #[test]
    fn test_parse_frontmatter_crlf_with_tags() {
        let content = "---\r\ntitle: Tags\r\ntags: [a, b, c]\r\n---\r\n\r\nContent";
        let parsed = parse_frontmatter(content);

        let tags = parsed.frontmatter.get("tags").unwrap();
        assert!(tags.contains("a"));
        assert!(tags.contains("b"));
        assert!(tags.contains("c"));
    }

    #[test]
    fn test_build_markdown_roundtrip() {
        let doc = DocEntry {
            slug: "web/test".to_string(),
            title: "Test".to_string(),
            date: "2026-07-22".to_string(),
            tags: vec!["rust".to_string(), "web".to_string()],
            category: "web".to_string(),
            cover: None,
            summary: "summary".to_string(),
            status: "published".to_string(),
            file_path: "web/test/index.md".to_string(),
            content: "Body here".to_string(),
            version: 1,
        };
        let md = build_markdown_from_doc(&doc);
        let parsed = parse_frontmatter(&md);
        assert_eq!(parsed.frontmatter.get("title").unwrap(), "Test");
        assert_eq!(parsed.body, "Body here");
    }

    #[test]
    fn test_zip_paths() {
        assert_eq!(doc_zip_path("web/vue3"), "web/vue3/index.md");
        assert_eq!(category_zip_path("web"), "web/_index.md");
    }
}

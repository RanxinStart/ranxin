use std::collections::HashMap;
use std::fs;
use std::path::Path;

use crate::error::AppError;
use crate::models::{CategoryEntry, DocEntry};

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

/// Scan a single index.md file into a DocEntry.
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
pub fn scan_all(docs_dir: &str) -> Result<(Vec<CategoryEntry>, Vec<DocEntry>), AppError> {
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

/// Read a single doc's markdown content.
pub fn read_doc_content(docs_dir: &str, slug: &str) -> Result<String, AppError> {
    let file_path = Path::new(docs_dir).join(slug).join("index.md");
    if !file_path.exists() {
        return Err(AppError::NotFound(format!("Document '{}' not found", slug)));
    }
    Ok(fs::read_to_string(file_path)?)
}

/// Create a new doc file with frontmatter.
pub fn create_doc(
    docs_dir: &str,
    slug: &str,
    title: &str,
    category: &str,
    date: &str,
    tags: &[String],
    summary: &str,
    status: &str,
    content: &str,
) -> Result<DocEntry, AppError> {
    let dir_path = Path::new(docs_dir).join(slug);
    let file_path = dir_path.join("index.md");

    if file_path.exists() {
        return Err(AppError::BadRequest(format!("Document '{}' already exists", slug)));
    }

    fs::create_dir_all(&dir_path)?;

    let tags_str = tags.join(", ");
    let frontmatter = format!(
        "---\ntitle: {}\ndate: {}\ncategory: {}\ntags: [{}]\nstatus: {}\nsummary: {}\n---\n\n",
        title, date, category, tags_str, status, summary
    );

    let full_content = format!("{}{}", frontmatter, content);
    fs::write(&file_path, full_content)?;

    Ok(DocEntry {
        slug: slug.to_string(),
        title: title.to_string(),
        date: date.to_string(),
        tags: tags.to_vec(),
        category: category.to_string(),
        cover: None,
        summary: summary.to_string(),
        status: status.to_string(),
        file_path: format!("{}/index.md", slug),
    })
}

/// Delete a doc file.
pub fn delete_doc(docs_dir: &str, slug: &str) -> Result<(), AppError> {
    let dir_path = Path::new(docs_dir).join(slug);
    if !dir_path.exists() {
        return Err(AppError::NotFound(format!("Document '{}' not found", slug)));
    }
    fs::remove_dir_all(dir_path)?;
    Ok(())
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
}

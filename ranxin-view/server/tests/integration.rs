//! Integration tests for the NeonGrid API.
//!
//! Each test uses a unique temporary directory to avoid conflicts when running in parallel.

use std::fs;
use std::path::PathBuf;

/// Create a temporary docs directory with test content.
/// Uses a unique path based on caller identity to avoid parallel conflicts.
fn setup_test_docs(name: &str) -> PathBuf {
    let dir = PathBuf::from(format!("/tmp/ranxinview-test-{}", name));

    // Clean up if exists
    if dir.exists() {
        fs::remove_dir_all(&dir).ok();
    }

    // Create category
    let cat_dir = dir.join("test-cat");
    fs::create_dir_all(&cat_dir).expect("create cat dir");
    fs::write(
        cat_dir.join("_index.md"),
        "---\ntitle: Test Category\nicon: 🧪\ndescription: For testing\n---\n",
    )
    .expect("write _index.md");

    // Create doc
    let doc_dir = cat_dir.join("hello-world");
    fs::create_dir_all(&doc_dir).expect("create doc dir");
    fs::write(
        doc_dir.join("index.md"),
        "---\ntitle: Hello World\ndate: 2026-05-27\ncategory: test-cat\ntags: [test, example]\nstatus: published\nsummary: A test document\n---\n\n# Hello World\n\nThis is a test.",
    )
    .expect("write index.md");

    dir
}

fn cleanup_test_docs(dir: &PathBuf) {
    if dir.exists() {
        fs::remove_dir_all(dir).ok();
    }
}

mod scanner_tests {
    use super::*;
    use ranxinview_server::modules::doc::scanner;

    #[test]
    fn test_scan_all_finds_docs() {
        let dir = setup_test_docs("scan-all");
        let dir_str = dir.to_string_lossy().to_string();

        let (categories, docs) = scanner::scan_all(&dir_str).expect("scan_all failed");

        assert_eq!(categories.len(), 1);
        assert_eq!(categories[0].slug, "test-cat");
        assert_eq!(categories[0].title, "Test Category");
        assert_eq!(categories[0].icon, "🧪");
        assert_eq!(categories[0].doc_count, 1);

        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0].slug, "test-cat/hello-world");
        assert_eq!(docs[0].title, "Hello World");
        assert_eq!(docs[0].date, "2026-05-27");
        assert_eq!(docs[0].category, "test-cat");
        assert_eq!(docs[0].status, "published");
        assert!(docs[0].tags.contains(&"test".to_string()));
        assert!(docs[0].tags.contains(&"example".to_string()));

        cleanup_test_docs(&dir);
    }

    #[test]
    fn test_scan_empty_dir() {
        let dir = PathBuf::from("/tmp/ranxinview-test-empty");
        if dir.exists() {
            fs::remove_dir_all(&dir).ok();
        }
        fs::create_dir_all(&dir).ok();

        let (categories, docs) = scanner::scan_all(&dir.to_string_lossy()).expect("scan");

        assert!(categories.is_empty());
        assert!(docs.is_empty());

        cleanup_test_docs(&dir);
    }

    #[test]
    fn test_scan_nonexistent_dir() {
        let (categories, docs) = scanner::scan_all("/tmp/nonexistent-dir-12345").expect("scan");
        assert!(categories.is_empty());
        assert!(docs.is_empty());
    }

    #[test]
    fn test_read_doc_content() {
        let dir = setup_test_docs("read-content");
        let dir_str = dir.to_string_lossy().to_string();

        let content = scanner::read_doc_content(&dir_str, "test-cat/hello-world").expect("read");
        assert!(content.contains("# Hello World"));
        assert!(content.contains("title: Hello World"));

        cleanup_test_docs(&dir);
    }

    #[test]
    fn test_read_doc_content_not_found() {
        let dir = setup_test_docs("read-not-found");
        let dir_str = dir.to_string_lossy().to_string();

        let result = scanner::read_doc_content(&dir_str, "nonexistent/doc");
        assert!(result.is_err());

        cleanup_test_docs(&dir);
    }

    #[test]
    fn test_create_and_delete_doc() {
        let dir = setup_test_docs("create-delete");
        let dir_str = dir.to_string_lossy().to_string();

        // Create
        let doc = scanner::create_doc(
            &dir_str,
            "test-cat/new-doc",
            "New Document",
            "test-cat",
            "2026-05-27",
            &["new".to_string()],
            "A new doc",
            "draft",
            "# New\n\nContent here.",
        )
        .expect("create");

        assert_eq!(doc.title, "New Document");
        assert_eq!(doc.slug, "test-cat/new-doc");

        // Verify file exists
        let file_path = dir.join("test-cat/new-doc/index.md");
        assert!(file_path.exists());

        // Read back
        let content = scanner::read_doc_content(&dir_str, "test-cat/new-doc").expect("read back");
        assert!(content.contains("New Document"));

        // Delete
        scanner::delete_doc(&dir_str, "test-cat/new-doc").expect("delete");
        assert!(!file_path.exists());

        cleanup_test_docs(&dir);
    }

    #[test]
    fn test_create_duplicate_doc_fails() {
        let dir = setup_test_docs("create-dup");
        let dir_str = dir.to_string_lossy().to_string();

        // Create once
        scanner::create_doc(
            &dir_str,
            "test-cat/dup-doc",
            "Dup",
            "test-cat",
            "2026-05-27",
            &[],
            "",
            "draft",
            "",
        )
        .expect("first create");

        // Create again should fail
        let result = scanner::create_doc(
            &dir_str,
            "test-cat/dup-doc",
            "Dup",
            "test-cat",
            "2026-05-27",
            &[],
            "",
            "draft",
            "",
        );
        assert!(result.is_err());

        cleanup_test_docs(&dir);
    }

    #[test]
    fn test_delete_nonexistent_doc_fails() {
        let dir = setup_test_docs("delete-nonexist");
        let dir_str = dir.to_string_lossy().to_string();

        let result = scanner::delete_doc(&dir_str, "nonexistent/doc");
        assert!(result.is_err());

        cleanup_test_docs(&dir);
    }
}

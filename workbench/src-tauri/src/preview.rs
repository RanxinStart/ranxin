//! 只有主窗发起的已登记 HTML 链接走这里。文件归属、落盘及 CSP 由 Bun 文件路由核验。
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{webview::NewWindowResponse, AppHandle, Url, WebviewUrl, WebviewWindowBuilder};

static NEXT_ID: AtomicU64 = AtomicU64::new(1);

pub fn is_html(url: &Url) -> bool {
    let path = url.path().to_ascii_lowercase();
    path.ends_with(".html") || path.ends_with(".htm")
}

pub fn target(url: &Url, backend: u16) -> Option<Url> {
    if !super::is_app_origin(url)
        || !url.path().starts_with("/files/projects/")
        || url.query().is_some()
        || !is_html(url)
        || backend < 1024
        || backend == 4311
    {
        return None;
    }
    let mut parts = url.path_segments()?.skip(2);
    if !parts.next()?.split('-').all(|part| {
        !part.is_empty()
            && part
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    }) || !matches!(parts.next()?, "html" | "attachments" | "images")
        || parts.any(|p| p.is_empty())
    {
        return None;
    }
    let path = url.path().to_ascii_lowercase();
    if ["%2f", "%5c", "%00", "%3a"]
        .iter()
        .any(|bad| path.contains(bad))
    {
        return None;
    }
    // 不经 Vite，独立预览窗口没有主窗权限；不接受页面指定的服务器或查询参数。
    let mut preview = url.clone();
    preview.set_port(Some(backend)).ok()?;
    // 只打开无脚本桌面外壳，不直接装载作品。旧后端缺少此路由时返回 404，不降级。
    preview.set_path(
        &url.path()
            .replacen("/files/projects/", "/files/desktop/", 1),
    );
    Some(preview)
}

fn same_page(expected: &Url, candidate: &Url) -> bool {
    let mut candidate = candidate.clone();
    candidate.set_fragment(expected.fragment());
    candidate == *expected
}

pub fn open(app: AppHandle, target: Url) {
    // WebView2 事件回调中同步创建新窗口可能死锁；拒绝原弹窗，异步独立创建，不复用 opener。
    tauri::async_runtime::spawn_blocking(move || {
        let label = format!("preview-{}", NEXT_ID.fetch_add(1, Ordering::Relaxed));
        let result = WebviewWindowBuilder::new(&app, label, WebviewUrl::External(target.clone()))
            .title("HTML 预览 · 燃芯工作台")
            .inner_size(1120.0, 760.0)
            .incognito(true)
            .devtools(false)
            .on_navigation(move |url| same_page(&target, url))
            .on_new_window(|_, _| NewWindowResponse::Deny)
            .on_download(|_, _| false)
            .build();
        if let Err(error) = result {
            eprintln!("无法打开 HTML 预览：{error}");
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::FRONTEND_PORT;
    use tauri::ipc::Origin;

    #[cfg(feature = "custom-protocol")]
    const LINK: &str =
        "http://127.0.0.1:4321/files/projects/task-1/html/sub/%E7%A4%BA%E4%BE%8B%201.HTML";
    #[cfg(not(feature = "custom-protocol"))]
    const LINK: &str =
        "http://127.0.0.1:4311/files/projects/task-1/html/sub/%E7%A4%BA%E4%BE%8B%201.HTML";

    #[test]
    fn preview_preserves_encoded_path_and_locks_navigation_to_one_document() {
        let url = Url::parse(LINK).unwrap();
        let preview = target(&url, 4320).unwrap();
        if !tauri::is_dev() {
            let local = target(&url, FRONTEND_PORT).unwrap();
            assert_eq!(local.origin(), url.origin());
            assert!(!crate::is_workbench(&local));
            assert!(!same_page(&local, &url));
            assert!(!same_page(&local, &local.join("/api/health").unwrap()));
        }
        assert_eq!(
            preview.as_str(),
            "http://127.0.0.1:4320/files/desktop/task-1/html/sub/%E7%A4%BA%E4%BE%8B%201.HTML"
        );
        assert_eq!(target(&url, 54321).unwrap().port(), Some(54321));
        assert!(target(&Url::parse(&LINK.replace("HTML", "htm")).unwrap(), 4320).is_some());
        assert!(same_page(&preview, &preview.join("#part").unwrap()));
        assert_eq!(
            target(&url.join("#part").unwrap(), 4320)
                .unwrap()
                .fragment(),
            Some("part")
        );
        for other in [
            "other.html",
            "/files/projects/task-1/html/sample.html?preview=desktop",
            "?preview=browser",
            "/api/jobs",
            "file:///C:/index.html",
            "https://example.org/",
            LINK,
        ] {
            assert!(
                !same_page(&preview, &preview.join(other).unwrap()),
                "{other}"
            );
        }
    }

    #[test]
    fn preview_rejects_other_origins_paths_and_overrides() {
        let url = Url::parse(LINK).unwrap();
        for port in [0, 80, 4311] {
            assert!(target(&url, port).is_none());
        }
        for (from, to) in [
            ("127.0.0.1", "other.test"),
            ("127.0.0.1", "admin@127.0.0.1"),
            (
                if FRONTEND_PORT == 4321 {
                    "4321"
                } else {
                    "4311"
                },
                "4320",
            ),
            ("/files/projects/", "/api/"),
            ("task-1", ""),
            ("/html/", "/secrets/"),
            ("/sub/", "/sub%2f/"),
            ("/sub/", "/..%5C/"),
            ("/sub/", "//"),
            ("HTML", "svg"),
            ("HTML", "html?raw"),
        ] {
            let bad = Url::parse(&LINK.replace(from, to)).unwrap();
            assert!(target(&bad, 4320).is_none(), "{bad}");
        }
    }

    #[test]
    fn compiled_acl_only_grants_window_and_switch_commands_to_local_main() {
        let mut context: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let acl = context.runtime_authority_mut();
        let remote = Origin::Remote {
            url: target(&Url::parse(LINK).unwrap(), 4320).unwrap(),
        };
        for cmd in [
            "set_switch_enabled",
            "switch_probe",
            "plugin:window|close",
            "plugin:window|minimize",
            "plugin:window|toggle_maximize",
            "plugin:window|is_maximized",
            "plugin:window|start_dragging",
            "plugin:event|listen",
            "plugin:event|unlisten",
        ] {
            assert!(
                acl.resolve_access(cmd, "main", "main", &Origin::Local)
                    .is_some(),
                "{cmd}"
            );
            assert!(
                acl.resolve_access(cmd, "main", "main", &remote).is_none(),
                "{cmd}"
            );
            for origin in [&Origin::Local, &remote] {
                assert!(
                    acl.resolve_access(cmd, "preview-1", "preview-1", origin)
                        .is_none(),
                    "{cmd}"
                );
            }
        }
    }
}

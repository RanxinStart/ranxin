//! 只有主窗发起的已登记 HTML 链接走这里。文件归属、落盘及 CSP 由 Bun 文件路由核验。
use tauri::{
    webview::{NewWindowResponse, WebviewBuilder},
    Manager, Url, Webview, WebviewUrl,
};

pub struct Backend(pub u16);

pub fn valid_label(label: &str) -> bool {
    label
        .strip_prefix("preview-")
        .is_some_and(|suffix| suffix.len() == 32 && suffix.bytes().all(|ch| ch.is_ascii_hexdigit()))
}

pub fn is_html(url: &Url) -> bool {
    let path = url.path().to_ascii_lowercase();
    path.ends_with(".html") || path.ends_with(".htm")
}

pub fn target(url: &Url, backend: u16) -> Option<Url> {
    if !super::is_app_origin(url)
        || !url.path().starts_with("/files/projects/")
        || url.query().is_some()
        || !is_html(url)
        || backend != super::BACKEND_PORT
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
    // 直接加载 Bun 的严格 CSP 文档，绝不在主视图内嵌或采用可由页面指定的服务器。
    let mut preview = url.clone();
    preview.set_port(Some(backend)).ok()?;
    preview.set_query(Some("preview=desktop"));
    Some(preview)
}

fn same_page(expected: &Url, candidate: &Url) -> bool {
    let mut candidate = candidate.clone();
    candidate.set_fragment(expected.fragment());
    candidate == *expected
}

fn allowed_request(expected: &Url, candidate: &Url, method: &str, document: bool) -> bool {
    // 外部资源、跨域预检和 API 请求交给浏览器处理。主窗口导航仍由 on_navigation 锁定。
    if super::browser::allowed_network_request(candidate) {
        return true;
    }
    if method != "GET" {
        return false;
    }
    if document {
        return same_page(expected, candidate);
    }
    if matches!(candidate.scheme(), "blob" | "data") {
        return true;
    }
    let Some(project) = expected.path().split('/').nth(3) else {
        return false;
    };
    candidate.origin() == expected.origin()
        && candidate.username().is_empty()
        && candidate.password().is_none()
        && candidate
            .path()
            .starts_with(&format!("/files/projects/{project}/"))
        && !is_html(candidate)
        && !["%2f", "%5c", "%00", "%3a"]
            .iter()
            .any(|s| candidate.path().to_ascii_lowercase().contains(s))
}

fn install_filter(
    platform: tauri::webview::PlatformWebview,
    expected: Url,
) -> webview2_com::Result<()> {
    use webview2_com::{
        take_pwstr, CoTaskMemPWSTR, Microsoft::Web::WebView2::Win32::*,
        WebResourceRequestedEventHandler,
    };
    // SAFETY: 在 WebView2 所属 UI 线程设置权限及请求过滤器；COM 分配的字符串由 take_pwstr 释放。
    unsafe {
        let web = platform.controller().CoreWebView2()?;
        let settings = web.Settings()?;
        settings.SetIsWebMessageEnabled(false)?;
        settings.SetAreHostObjectsAllowed(false)?;
        settings.SetAreDefaultContextMenusEnabled(false)?;
        let env = platform.environment();
        let mut token = 0;
        web.AddWebResourceRequestedFilter(
            *CoTaskMemPWSTR::from("*").as_ref().as_pcwstr(),
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
        )?;
        web.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else {
                    return Ok(());
                };
                let allowed = || -> Option<bool> {
                    let request = args.Request().ok()?;
                    let mut raw = Default::default();
                    request.Method(&mut raw).ok()?;
                    let method = take_pwstr(raw);
                    let mut uri = Default::default();
                    request.Uri(&mut uri).ok()?;
                    let url = Url::parse(&take_pwstr(uri)).ok()?;
                    if url.origin() == expected.origin() && !super::verified_service() {
                        return Some(false);
                    }
                    let mut context = COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL;
                    args.ResourceContext(&mut context).ok()?;
                    Some(allowed_request(
                        &expected,
                        &url,
                        &method,
                        context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT,
                    ))
                };
                if allowed() != Some(true) {
                    let denied = env.CreateWebResourceResponse(
                        None,
                        403,
                        *CoTaskMemPWSTR::from("Forbidden").as_ref().as_pcwstr(),
                        *CoTaskMemPWSTR::from("Cache-Control: no-store")
                            .as_ref()
                            .as_pcwstr(),
                    )?;
                    args.SetResponse(&denied)?;
                }
                Ok(())
            })),
            &mut token,
        )?;
    }
    Ok(())
}

// 先创建空白子视图，确认过滤器就绪再第一次访问 HTML；NavigationStarting 单独使用不能阻止预发请求。
fn protect(view: &Webview, target: Url) -> Result<(), String> {
    let (tx, rx) = std::sync::mpsc::sync_channel(1);
    let expected = target.clone();
    view.with_webview(move |platform| {
        let _ = tx.send(install_filter(platform, expected).map_err(|e| e.to_string()));
    })
    .map_err(|e| e.to_string())?;
    rx.recv_timeout(std::time::Duration::from_secs(5))
        .map_err(|_| "预览隔离初始化超时")??;
    view.navigate(target).map_err(|e| e.to_string())
}

pub fn open(main: &Webview, label: &str, url: Url, area: tauri::Rect) -> Result<Webview, String> {
    let target =
        target(&url, main.state::<Backend>().0).ok_or("仅允许工作台已登记的 HTML 页面。")?;
    if main.get_webview(label).is_some() {
        return Err("预览窗口已存在，请先关闭该窗口。".into());
    }
    let expected = target.clone();
    let child = WebviewBuilder::new(
        label,
        WebviewUrl::External(Url::parse("about:blank").unwrap()),
    )
    .incognito(true)
    .focused(false)
    .disable_drag_drop_handler()
    .devtools(false)
    .on_navigation(move |url| same_page(&expected, url))
    .on_new_window(|_, _| NewWindowResponse::Deny)
    .on_download(|_, _| false);
    let view = main
        .window()
        .add_child(child, area.position, area.size)
        .map_err(|e| e.to_string())?;
    if let Err(error) = protect(&view, target) {
        let _ = view.close();
        return Err(error);
    }
    Ok(view)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{BACKEND_PORT, DESKTOP_PORT, DEV_API_PORT, DEV_UI_PORT, FRONTEND_PORT};
    use tauri::ipc::Origin;

    #[cfg(feature = "custom-protocol")]
    const LINK: &str =
        "http://127.0.0.1:23600/files/projects/task-1/html/sub/%E7%A4%BA%E4%BE%8B%201.HTML";
    #[cfg(not(feature = "custom-protocol"))]
    const LINK: &str =
        "http://127.0.0.1:23601/files/projects/task-1/html/sub/%E7%A4%BA%E4%BE%8B%201.HTML";

    #[test]
    fn preview_id_cannot_target_main_or_browser() {
        assert!(valid_label("preview-12345678123456781234567812345678"));
        for label in [
            "main",
            "web-browser",
            "preview-",
            "preview-main",
            "preview-0000000000000000000000000000000/",
        ] {
            assert!(!valid_label(label));
        }
    }

    #[test]
    fn preview_preserves_encoded_path_and_locks_navigation_to_one_document() {
        let url = Url::parse(LINK).unwrap();
        let preview = target(&url, BACKEND_PORT).unwrap();
        if !tauri::is_dev() {
            let local = target(&url, FRONTEND_PORT).unwrap();
            assert_eq!(local.origin(), url.origin());
            assert!(!crate::is_workbench(&local));
            assert!(!same_page(&local, &url));
            assert!(!same_page(&local, &local.join("/api/health").unwrap()));
        }
        assert_eq!(
            preview.as_str(),
            format!("http://127.0.0.1:{BACKEND_PORT}/files/projects/task-1/html/sub/%E7%A4%BA%E4%BE%8B%201.HTML?preview=desktop")
        );
        assert!(target(
            &Url::parse(&LINK.replace("HTML", "htm")).unwrap(),
            BACKEND_PORT
        )
        .is_some());
        assert!(same_page(&preview, &preview.join("#part").unwrap()));
        assert_eq!(
            target(&url.join("#part").unwrap(), BACKEND_PORT)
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
        for port in [0, 80, DEV_UI_PORT, 4320, 23611, 54321] {
            assert!(target(&url, port).is_none());
        }
        assert!(target(
            &url,
            if tauri::is_dev() {
                DESKTOP_PORT
            } else {
                DEV_API_PORT
            }
        )
        .is_none());
        for (from, to) in [
            ("127.0.0.1", "other.test"),
            ("127.0.0.1", "admin@127.0.0.1"),
            (
                if FRONTEND_PORT == DESKTOP_PORT {
                    "23600"
                } else {
                    "23601"
                },
                "23602",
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
            assert!(target(&bad, BACKEND_PORT).is_none(), "{bad}");
        }
    }

    #[test]
    fn preview_allows_network_requests_and_preflight_without_unlocking_navigation() {
        let expected = target(&Url::parse(LINK).unwrap(), BACKEND_PORT).unwrap();
        for name in [
            "https://cdn.example.org/lib.js",
            "http://other.test/files/projects/task-1/html/other.js",
            "http://127.0.0.1:4388/api/posts",
            "ws://localhost:8080/events",
            "wss://example.org/stream",
        ] {
            let url = Url::parse(name).unwrap();
            for method in ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"] {
                assert!(allowed_request(&expected, &url, method, false), "{name}");
            }
            assert!(!same_page(&expected, &url));
        }
    }

    #[test]
    fn workbench_requests_stay_scoped_to_the_document_and_registered_project_route() {
        let expected = target(&Url::parse(LINK).unwrap(), BACKEND_PORT).unwrap();
        assert!(allowed_request(&expected, &expected, "GET", true));
        assert!(!allowed_request(&expected, &expected, "POST", true));
        assert!(!allowed_request(&expected, &expected, "GET", false));
        for name in [
            "style.css",
            "app.js?v=3",
            "/files/projects/task-1/images/图.png",
        ] {
            let asset = expected.join(name).unwrap();
            assert!(allowed_request(&expected, &asset, "GET", false));
            assert!(!allowed_request(&expected, &asset, "POST", false));
            assert!(!allowed_request(&expected, &asset, "GET", true));
        }
        for name in [
            "?preview=other",
            "/api/health",
            "/files/projects/task-12/html/app.js",
            "/files/projects/task-1/html/other.html",
            "/files/projects/task-1/html/sub%2fapp.js",
            "http://localhost:23600/api/services",
            "ws://[::1]:23602/api/events",
            "http://ipc.localhost/run",
            "https://tauri.localhost/",
            "file:///C:/windows/",
        ] {
            let denied = expected.join(name).unwrap();
            assert!(!allowed_request(&expected, &denied, "GET", true), "{name}");
            assert!(!allowed_request(&expected, &denied, "GET", false), "{name}");
            assert!(
                !allowed_request(&expected, &denied, "POST", false),
                "{name}"
            );
        }
        let other_port = if tauri::is_dev() {
            DESKTOP_PORT
        } else {
            DEV_API_PORT
        };
        let other_origin =
            format!("http://127.0.0.1:{other_port}/files/projects/task-1/html/app.js");
        assert!(!allowed_request(
            &expected,
            &Url::parse(&other_origin).unwrap(),
            "GET",
            false
        ));
    }

    #[test]
    fn compiled_acl_only_grants_window_and_switch_commands_to_local_main() {
        let mut context: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let acl = context.runtime_authority_mut();
        let remote = Origin::Remote {
            url: target(&Url::parse(LINK).unwrap(), BACKEND_PORT).unwrap(),
        };
        for cmd in [
            "browser_action",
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
                    acl.resolve_access(
                        cmd,
                        "main",
                        "preview-12345678123456781234567812345678",
                        origin
                    )
                    .is_none(),
                    "{cmd}"
                );
            }
        }
    }
}

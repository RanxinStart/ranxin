//! 独立的网页文档，作为工作台主 HWND 的子 WebView2，不继承主 WebView 的 IPC 权限或 Cookie。
use tauri::{
    webview::{NewWindowResponse, WebviewBuilder},
    Emitter, EventTarget, Manager, Url, Webview, WebviewUrl,
};
const LABEL: &str = "web-browser";

fn allowed(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https") && allowed_network_request(url)
}

// 网页导航只接收 HTTP(S)，预览发起的网络请求也可以使用 WebSocket。
pub(super) fn allowed_network_request(url: &Url) -> bool {
    if !matches!(url.scheme(), "http" | "https" | "ws" | "wss")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let host = host.trim_end_matches('.');
    if matches!(host, "ipc.localhost" | "tauri.localhost") {
        return false;
    }
    let loopback = host == "localhost"
        || host.ends_with(".localhost")
        || host.trim_matches(['[', ']']).parse::<std::net::IpAddr>().is_ok_and(|ip| {
            ip.is_loopback() || matches!(ip, std::net::IpAddr::V6(v6) if v6.to_ipv4_mapped().is_some_and(|v4| v4.is_loopback()))
        });
    !loopback
        || !matches!(
            url.port_or_known_default(),
            Some(crate::DEV_UI_PORT | crate::DEV_API_PORT | crate::DESKTOP_PORT)
        )
}

fn system_browser_target(url: &Url) -> bool {
    // 只接受内嵌浏览器已允许的实际网页；不把地址栏草稿或预览地址交给系统。
    url.as_str().len() <= 8192 && allowed(url)
}

fn deployed_origin(url: &Url) -> bool {
    if url.scheme() != "https"
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let Some((_, suffix)) = host.rsplit_once('.') else {
        return false;
    };
    suffix.len() >= 2
        && suffix.bytes().all(|c| c.is_ascii_alphabetic())
        && !matches!(
            suffix,
            "localhost" | "local" | "internal" | "test" | "invalid" | "example"
        )
}

fn open(main: &Webview, url: Url, area: tauri::Rect) -> Result<Webview, String> {
    if let Some(existing) = main.get_webview(LABEL) {
        return existing
            .set_bounds(area)
            .and_then(|_| existing.navigate(url))
            .map(|_| existing)
            .map_err(|e| e.to_string());
    }
    let profile = main
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join(LABEL);
    let popup_app = main.app_handle().clone();
    let child = WebviewBuilder::new(LABEL, WebviewUrl::External(url))
        .data_directory(profile)
        .devtools(false)
        .focused(false)
        .disable_drag_drop_handler()
        .on_navigation(allowed)
        .on_page_load(|view, event| {
            if allowed(event.url()) {
                let _ = view.emit_to(
                    EventTarget::webview("main"),
                    "browser-location",
                    event.url().as_str(),
                );
            }
        })
        .on_new_window(move |target, _| {
            // 在同一个隔离的浏览区域内打开链接，不给远端页面 opener 或本机权限。
            if allowed(&target) {
                let app = popup_app.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    if let Some(view) = app.get_webview(LABEL) {
                        let _ = view.navigate(target);
                    }
                });
            }
            NewWindowResponse::Deny
        })
        .on_download(|_, _| false);
    main.window()
        .add_child(child, area.position, area.size)
        .map_err(|e| e.to_string())
}

pub fn close_all(app: &tauri::AppHandle) {
    for (label, view) in app.webviews() {
        if label == LABEL || crate::preview::valid_label(&label) {
            let _ = view.close();
        }
    }
}

pub fn act(
    main: &Webview,
    action: &str,
    address: Option<String>,
    rect: Option<[i32; 4]>,
    dock: Option<Vec<[i32; 5]>>,
    preview: Option<&str>,
) -> Result<(), String> {
    if action == "open_deployed_site" && preview.is_none() {
        let raw = address
            .as_deref()
            .filter(|s| s.len() <= 260)
            .ok_or("网址无效。")?;
        let url = Url::parse(raw).map_err(|_| "网址无效。")?;
        if !deployed_origin(&url) {
            return Err("仅支持已登记的 HTTPS 部署域名。".into());
        }
        return crate::launch_system_browser(&url);
    }
    let area = || {
        crate::browser_layout::bounds(rect, main.window().inner_size().map_err(|e| e.to_string())?)
    };
    let label = match preview {
        Some(id) if crate::preview::valid_label(id) => id,
        Some(_) => return Err("无效的预览标识。".into()),
        None => LABEL,
    };
    let show = |view: &Webview, dock| {
        crate::browser_layout::clip(view, dock)?;
        view.show().map_err(|e| e.to_string())
    };
    if matches!(action, "open_embedded" | "open_preview") {
        let raw = address
            .as_deref()
            .filter(|s| s.len() <= 8192)
            .ok_or("请输入有效的网址。")?;
        let target = Url::parse(raw).map_err(|_| "请输入有效的网址。")?;
        let view = match (action, preview) {
            ("open_embedded", None) if allowed(&target) => open(main, target, area()?)?,
            ("open_preview", Some(id)) => crate::preview::open(main, id, target, area()?)?,
            _ => {
                return Err("仅允许 HTTP(S) 网页；不允许打开工作台内部端口或带凭证的网址。".into())
            }
        };
        let result = show(&view, dock);
        if result.is_err() {
            let _ = view.close();
        }
        return result;
    }
    if action == "close" {
        if let Some(view) = main.get_webview(label) {
            view.close().map_err(|e| e.to_string())?;
        }
        return Ok(());
    }
    let view = main.get_webview(label).ok_or("先打开一个网页。")?;
    match action {
        "open_current_system" if preview.is_none() => {
            let current = view.url().map_err(|_| "无法读取当前网页地址。")?;
            if !system_browser_target(&current) {
                return Err("当前网页不能使用系统浏览器打开。".into());
            }
            return crate::launch_system_browser(&current);
        }
        "layout" => {
            view.set_bounds(area()?).map_err(|e| e.to_string())?;
            return show(&view, dock);
        }
        "mask" => return crate::browser_layout::clip(&view, dock),
        "hide" => view.hide(),
        "reload" => view.reload(),
        "back" | "forward" if preview.is_none() => {
            let back = action == "back";
            view.with_webview(move |platform| {
                // SAFETY: Tauri 将闭包派发到所属 WebView 的 GUI 线程；只使用 WebView2 原生历史。
                let result = unsafe {
                    platform.controller().CoreWebView2().and_then(|webview| {
                        if back {
                            webview.GoBack()
                        } else {
                            webview.GoForward()
                        }
                    })
                };
                if let Err(error) = result {
                    eprintln!("浏览器历史导航未执行：{error}");
                }
            })
        }
        _ => return Err("当前桌面版不支持此操作，请更新工作台并重启。".into()),
    }
    .map_err(|e| e.to_string())
}
#[cfg(test)]
mod tests {
    use super::*;
    use tauri::ipc::Origin;

    #[test]
    fn only_web_urls_outside_the_workbench_control_origins() {
        for raw in [
            "https://example.org/index?a=b#c",
            "http://localhost:8080",
            "http://127.0.0.1:3000",
        ] {
            assert!(allowed(&Url::parse(raw).unwrap()), "{raw}");
        }
        for raw in [
            "file:///C:/index.html",
            "javascript:alert(1)",
            "data:text/html,html",
            "https://user:pass@example.org",
            "http://ipc.localhost",
            "http://tauri.localhost",
            "http://127.0.0.1:23600/api/jobs",
            "http://localhost.:23602",
            "http://[::1]:23601",
            "http://[::ffff:127.0.0.1]:23600",
        ] {
            assert!(!allowed(&Url::parse(raw).unwrap()), "{raw}");
        }
    }

    #[test]
    fn system_browser_handoff_accepts_current_web_urls_only() {
        for raw in [
            "https://example.org/login?next=%2Fhome#section",
            "http://127.0.0.1:3000/demo",
            "http://localhost:5173/path",
            "http://127.0.0.1:23611/",
        ] {
            assert!(system_browser_target(&Url::parse(raw).unwrap()), "{raw}");
        }
        for raw in [
            "about:blank",
            "file:///C:/index.html",
            "javascript:alert(1)",
            "https://user:pass@example.org",
            "http://ipc.localhost",
            "http://127.0.0.1:23600/api/jobs",
            "http://[::ffff:127.0.0.1]:23602",
        ] {
            assert!(!system_browser_target(&Url::parse(raw).unwrap()), "{raw}");
        }
        let oversized = format!("https://example.org/{}", "x".repeat(8192));
        assert!(!system_browser_target(&Url::parse(&oversized).unwrap()));
    }

    #[test]
    fn deployed_links_only_open_https_dns_origins() {
        for raw in ["https://ranxin.cc", "https://tools.ranxin.cc/"] {
            assert!(deployed_origin(&Url::parse(raw).unwrap()), "{raw}");
        }
        for raw in [
            "http://ranxin.cc",
            "https://ranxin.cc:8443",
            "https://ranxin.cc/api",
            "https://ranxin.cc/?token=x",
            "https://ranxin.cc/#x",
            "https://user@ranxin.cc",
            "https://localhost",
            "https://app.localhost",
            "https://127.0.0.1",
            "https://[::1]",
            "file:///C:/index.html",
            "javascript:alert(1)",
        ] {
            assert!(!deployed_origin(&Url::parse(raw).unwrap()), "{raw}");
        }
    }

    #[test]
    fn compiled_acl_grants_browser_commands_only_to_local_main() {
        let mut context: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let acl = context.runtime_authority_mut();
        let remote = Origin::Remote {
            url: Url::parse("https://example.org").unwrap(),
        };
        assert!(acl
            .resolve_access("browser_action", "main", "main", &Origin::Local)
            .is_some());
        assert!(acl
            .resolve_access("browser_action", "main", "main", &remote)
            .is_none());
        for command in [
            "browser_action",
            "switch_probe",
            "set_switch_enabled",
            "plugin:window|close",
            "plugin:event|listen",
            "plugin:window|minimize",
        ] {
            for origin in [&Origin::Local, &remote] {
                assert!(
                    acl.resolve_access(command, "main", LABEL, origin).is_none(),
                    "{command}"
                );
            }
        }
    }
}

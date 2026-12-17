//! 独立的网页文档，作为工作台主 HWND 的子 WebView2，不继承主 WebView 的 IPC 权限或 Cookie。
use tauri::{
    webview::{NewWindowResponse, WebviewBuilder},
    Emitter, EventTarget, Manager, Url, Webview, WebviewUrl,
};
const LABEL: &str = "web-browser";

fn allowed(url: &Url) -> bool {
    if !matches!(url.scheme(), "http" | "https")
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
    !loopback || !matches!(url.port_or_known_default(), Some(4311 | 4320 | 4321))
}

fn bounds(raw: Option<[u32; 4]>, size: tauri::PhysicalSize<u32>) -> Result<tauri::Rect, String> {
    let [x, y, w, h] = raw.ok_or("缺少浏览器显示区域，请刷新工作台。")?;
    if x >= size.width || y >= size.height || w == 0 || h == 0 {
        return Err("浏览器显示区域不可用。".into());
    }
    Ok(tauri::Rect {
        position: tauri::PhysicalPosition::new(x as i32, y as i32).into(),
        size: tauri::PhysicalSize::new(w.min(size.width - x), h.min(size.height - y)).into(),
    })
}

fn open(main: &Webview, url: Url, area: tauri::Rect) -> Result<(), String> {
    if let Some(existing) = main.get_webview(LABEL) {
        return existing
            .set_bounds(area)
            .and_then(|_| existing.navigate(url))
            .and_then(|_| existing.show())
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
        .map(|_| ())
        .map_err(|e| e.to_string())
}

pub fn close(app: &tauri::AppHandle) -> Result<(), String> {
    if let Some(view) = app.get_webview(LABEL) {
        view.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn act(
    main: &Webview,
    action: &str,
    address: Option<String>,
    rect: Option<[u32; 4]>,
) -> Result<(), String> {
    let area = || bounds(rect, main.window().inner_size().map_err(|e| e.to_string())?);
    if action == "open_embedded" {
        let raw = address
            .as_deref()
            .filter(|s| s.len() <= 8192)
            .ok_or("请输入有效的网址。")?;
        let target = Url::parse(raw).map_err(|_| "请输入有效的网址。")?;
        if !allowed(&target) {
            return Err("仅允许 HTTP(S) 网页；不允许打开工作台内部端口或带凭证的网址。".into());
        }
        return open(main, target, area()?);
    }
    if action == "close" {
        return close(main.app_handle());
    }
    let view = main.get_webview(LABEL).ok_or("先打开一个网页。")?;
    match action {
        "layout" => view.set_bounds(area()?).and_then(|_| view.show()),
        "hide" => view.hide(),
        "reload" => view.reload(),
        "back" | "forward" => {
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
            "http://127.0.0.1:4321/api/jobs",
            "http://localhost.:4320",
            "http://[::1]:4311",
            "http://[::ffff:127.0.0.1]:4321",
        ] {
            assert!(!allowed(&Url::parse(raw).unwrap()), "{raw}");
        }
    }

    #[test]
    fn child_rect_is_clipped_to_the_client_area() {
        let size = tauri::PhysicalSize::new(1280, 800);
        assert!(bounds(None, size).is_err());
        assert!(bounds(Some([1280, 20, 100, 60]), size).is_err());
        assert!(bounds(Some([0, 0, 0, 60]), size).is_err());
        let area = bounds(Some([100, 50, u32::MAX, 600]), size).unwrap();
        assert_eq!(
            area.size,
            tauri::Size::Physical(tauri::PhysicalSize::new(1180, 600))
        );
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

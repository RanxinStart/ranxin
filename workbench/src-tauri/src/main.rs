#![windows_subsystem = "windows"]

use tauri::{
    webview::{NewWindowResponse, PageLoadEvent},
    Manager, Url, Webview, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};

#[cfg(windows)]
mod switcher;

#[cfg(windows)]
mod browser;
#[cfg(windows)]
mod browser_layout;
#[cfg(windows)]
mod clipboard;
#[cfg(windows)]
mod preview;

#[cfg(all(windows, feature = "custom-protocol"))]
mod daily;
#[cfg(all(windows, feature = "custom-protocol"))]
mod instance;

#[cfg(all(windows, not(debug_assertions), not(feature = "custom-protocol")))]
compile_error!("正式版需启用 custom-protocol，请使用 bun run desktop:build。");

// 与 shared/desktop-entry-ports.ts 一致；导航测试也验证 Tauri 配置中的入口。
const DESKTOP_PORT: u16 = 23600;
const DEV_UI_PORT: u16 = 23601;
const DEV_API_PORT: u16 = 23602;
#[cfg(feature = "custom-protocol")]
const FRONTEND_PORT: u16 = DESKTOP_PORT;
#[cfg(not(feature = "custom-protocol"))]
const FRONTEND_PORT: u16 = DEV_UI_PORT;
#[cfg(feature = "custom-protocol")]
const BACKEND_PORT: u16 = DESKTOP_PORT;
#[cfg(not(feature = "custom-protocol"))]
const BACKEND_PORT: u16 = DEV_API_PORT;

fn is_app_origin(url: &Url) -> bool {
    url.scheme() == "http"
        && url.host_str() == Some("127.0.0.1")
        && url.port() == Some(FRONTEND_PORT)
        && url.username().is_empty()
        && url.password().is_none()
}

// 不要将 /files、API 或任意远程页开进有权限的主窗口。
fn is_workbench(url: &Url) -> bool {
    if !is_app_origin(url) {
        return false;
    }
    // 业务路由由工作台定义。只接收无扩展名的页面段，保留 API、文件和开发资源命名空间。
    let path = url.path().trim_end_matches('/');
    if path.is_empty() {
        return true;
    }
    let mut segments = path[1..].split('/');
    let first = segments.next().unwrap_or_default();
    !matches!(
        first.to_ascii_lowercase().as_str(),
        "api" | "files" | "assets" | "src" | "node_modules" | "public"
    ) && std::iter::once(first).chain(segments).all(|part| {
        !part.is_empty()
            && part
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
    })
}

// 仅允许工作台原图、下载等非 HTML 资源走系统处理；HTML 和服务页由工作台窗口分派。
#[cfg(windows)]
fn browser_target(url: &Url) -> bool {
    let path = url.path().to_ascii_lowercase();
    is_app_origin(url)
        && path.starts_with("/files/projects/")
        && [
            ".png", ".webp", ".jpg", ".jpeg", ".gif", ".avif", ".bmp", ".svg", ".json",
        ]
        .iter()
        .any(|ext| path.ends_with(ext))
}

#[cfg(windows)]
fn open_browser(url: &Url) {
    if verified_service() && browser_target(url) {
        let _ = launch_system_browser(url);
    }
}

#[cfg(windows)]
fn launch_system_browser(url: &Url) -> Result<(), String> {
    use std::ptr::null;
    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(
            window: isize,
            operation: *const u16,
            file: *const u16,
            parameters: *const u16,
            directory: *const u16,
            show: i32,
        ) -> isize;
    }
    let link: Vec<u16> = url.as_str().encode_utf16().chain([0]).collect();
    // SAFETY: 调用者验证 URL，只传递网址，不使用命令行或程序路径。
    let result = unsafe { ShellExecuteW(0, null(), link.as_ptr(), null(), null(), 1) };
    if result > 32 {
        Ok(())
    } else {
        Err("Windows 未能打开默认浏览器。".into())
    }
}

fn verified_service() -> bool {
    #[cfg(all(windows, feature = "custom-protocol"))]
    {
        daily::verified()
    }
    #[cfg(not(all(windows, feature = "custom-protocol")))]
    {
        true
    }
}
fn trusted(webview: &Webview) -> bool {
    verified_service()
        && webview.label() == "main"
        && webview.window().label() == "main"
        && webview.url().is_ok_and(|url| is_workbench(&url))
}

#[tauri::command]
fn set_switch_enabled(webview: Webview, enabled: bool) -> bool {
    #[cfg(windows)]
    {
        if !trusted(&webview) {
            return false;
        }
        if !enabled {
            switcher::disable();
            return true;
        }
        return switcher::enable(webview.window());
    }
    #[cfg(not(windows))]
    {
        let _ = (webview, enabled);
        false
    }
}
#[tauri::command]
fn switch_probe(webview: Webview, active: Option<bool>, details: Option<bool>) -> String {
    #[cfg(windows)]
    if trusted(&webview) {
        let stage = switcher::probe(active);
        return if details == Some(true) {
            format!("{stage}|{}", switcher::probe_registration())
        } else {
            stage.into()
        };
    }
    #[cfg(not(windows))]
    let _ = (webview, active, details);
    "idle".into()
}

#[tauri::command]
async fn browser_action(
    webview: Webview,
    rect: Option<[i32; 4]>,
    dock: Option<Vec<[i32; 5]>>,
    preview: Option<String>,
    action: String,
    address: Option<String>,
) -> Result<(), String> {
    #[cfg(windows)]
    if trusted(&webview) {
        return browser::act(&webview, &action, address, rect, dock, preview.as_deref());
    }
    #[cfg(not(windows))]
    let _ = (webview, rect, dock, preview, action, address);
    Err("仅工作台主窗口可以控制浏览器。".into())
}

#[cfg(windows)]
fn show_error(message: &str) {
    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(window: isize, text: *const u16, title: *const u16, style: u32) -> i32;
    }
    let text: Vec<u16> = message.encode_utf16().chain([0]).collect();
    let title: Vec<u16> = "燃芯工作台".encode_utf16().chain([0]).collect();
    // SAFETY: 两个以 NUL 结尾的 UTF-16 字符串在同步对话框关闭前一直有效。
    unsafe {
        MessageBoxW(0, text.as_ptr(), title.as_ptr(), 0x10);
    }
}

fn main() {
    if let Err(error) = run() {
        #[cfg(windows)]
        show_error(&error);
        #[cfg(not(windows))]
        eprintln!("{error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    #[cfg(all(windows, feature = "custom-protocol"))]
    if instance::focus_existing() {
        return Ok(());
    }
    let app = tauri::Builder::default()
        // Tao 0.35.3 在 Windows 下会移除自身 Raw Input 注册，避免低层键盘钩子在 WebView 聚焦时失效。
        .device_event_filter(tauri::DeviceEventFilter::Always)
        .invoke_handler(tauri::generate_handler![
            set_switch_enabled,
            switch_probe,
            browser_action
        ])
        .setup(|app| {
            #[cfg(windows)]
            app.manage(preview::Backend(BACKEND_PORT));
            #[cfg(all(windows, feature = "custom-protocol"))]
            let initial = WebviewUrl::External(Url::parse("about:blank")?);
            #[cfg(not(all(windows, feature = "custom-protocol")))]
            let initial = WebviewUrl::App("/".into());
            let window = WebviewWindowBuilder::new(app, "main", initial)
                .title("燃芯工作台")
                .inner_size(1280.0, 800.0)
                .min_inner_size(760.0, 520.0)
                .maximized(true)
                .decorations(false)
                .use_https_scheme(false)
                .disable_drag_drop_handler()
                .on_navigation(|url| {
                    url.as_str() == "about:blank" || (verified_service() && is_workbench(url))
                })
                .on_new_window(move |url, _| {
                    #[cfg(windows)]
                    open_browser(&url);
                    NewWindowResponse::Deny
                })
                .on_page_load(|main, payload| {
                    #[cfg(windows)]
                    if matches!(payload.event(), PageLoadEvent::Started) {
                        browser::close_all(main.app_handle());
                        switcher::probe(Some(false));
                        switcher::disable();
                    }
                })
                .build()?;
            #[cfg(windows)]
            {
                #[cfg(feature = "custom-protocol")]
                let handle = app.handle().clone();
                window.with_webview(move |platform| {
                    if let Err(err) = clipboard::install(&platform) {
                        // 不因剪贴板权限接口不可用而影响其他工作台功能。
                        eprintln!("无法初始化按次剪贴板授权: {err}");
                    }
                    #[cfg(feature = "custom-protocol")]
                    if let Err(err) = daily::guard_main(platform) {
                        eprintln!("无法初始化工作台来源检查: {err}");
                        handle.exit(1);
                    }
                })?;
            }
            #[cfg(windows)]
            switcher::attach(&window);
            #[cfg(windows)]
            let app = app.handle().clone();
            #[cfg(windows)]
            window.on_window_event(move |event| {
                if matches!(event, WindowEvent::Focused(true)) {
                    switcher::refresh_foreground();
                }
                if matches!(event, WindowEvent::Destroyed) {
                    switcher::probe(Some(false));
                    switcher::disable();
                    app.exit(0);
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .map_err(|e| format!("无法启动工作台，请检查 WebView2：{e}"))?;

    #[cfg(all(windows, feature = "custom-protocol"))]
    // setup 在 run_return 的 Ready 事件才会创建主窗口，必须先等自己的 Bun 就绪。
    let _server = daily::Server::start(app.handle().clone())?;
    // run 会直接退出进程。run_return 返回后才可有序回收正式版服务。
    let code = app.run_return(|_, _| {});
    if code != 0 {
        return Err("工作台本机服务意外停止，请重新打开桌面版。".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn navigation_only_accepts_local_app_routes() {
        let context: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let build = &context.config().build;
        assert_eq!(tauri::is_dev(), !cfg!(feature = "custom-protocol"));
        let app = if tauri::is_dev() {
            build.dev_url.as_ref().unwrap()
        } else {
            match build.frontend_dist.as_ref().unwrap() {
                tauri::utils::config::FrontendDist::Url(url) => url,
                _ => panic!("正式版应由本机 Bun 提供前端"),
            }
        };
        let ok = |s: &str| is_workbench(&app.join(s).unwrap());
        let other = if FRONTEND_PORT == DESKTOP_PORT {
            DEV_UI_PORT
        } else {
            DESKTOP_PORT
        };
        assert!(!ok(&format!("http://127.0.0.1:{other}/")));
        let shared = include_str!("../../shared/desktop-entry-ports.ts");
        for (name, port) in [
            ("DESKTOP_PORT", DESKTOP_PORT),
            ("DEV_UI_PORT", DEV_UI_PORT),
            ("DEV_API_PORT", DEV_API_PORT),
        ] {
            assert!(shared.contains(&format!("const {name} = {port};")));
        }
        assert!(ok("/"));
        assert!(ok("/rules/rule-writing#writing"));
        assert!(ok("/projects/task_1"));
        assert!(!ok("/files/project/index.html"));
        assert!(!ok("/api/services"));
        assert!(!ok("/@fs/file.html"));
        assert!(ok("/new-app/settings/general"));
        for reserved in [
            "/FILES/token",
            "/src/main",
            "/assets/index",
            "/files%2fsecret",
            "/new/index.html",
        ] {
            assert!(!ok(reserved));
        }
        assert!(!ok(&format!(
            "http://127.0.0.1:{FRONTEND_PORT}@other.test/"
        )));
        assert!(!ok(&format!("http://127.0.0.1:{DEV_API_PORT}/")));
        assert!(!ok("http://127.0.0.1:4311/"));
        assert!(!ok("http://127.0.0.1:4320/"));
    }

    #[test]
    #[cfg(windows)]
    fn system_browser_keeps_workbench_non_html_resources_only() {
        let ok = |s: &str| browser_target(&Url::parse(s).unwrap());
        assert!(!ok(
            "http://127.0.0.1:23601/files/projects/task/html/preview.html"
        ));
        assert!(!ok(
            "http://127.0.0.1:5320/files/projects/task/html/preview.htm"
        ));
        assert!(ok(&format!(
            "http://127.0.0.1:{FRONTEND_PORT}/files/projects/task/images/cover.png"
        )));
        assert!(!ok("http://localhost:3258/bizhub/"));
        assert!(!ok("http://127.0.0.1:3258/app.html"));
        assert!(!ok("http://localhost:23601/api/services"));
        assert!(!ok("https://example.org/"));
        assert!(!ok("http://user:pass@localhost:3258/"));
        assert!(!ok("file:///D:/sample.txt"));
        assert!(!ok("javascript:alert(1)"));
    }
}

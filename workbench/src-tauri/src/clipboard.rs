//! 主工作台在用户明确点击时使用标准 WebView2 Clipboard API；不提供读取剪贴板的 HTTP/IPC。
use std::{cell::Cell, rc::Rc};
use tauri::Url;
use webview2_com::{
    take_pwstr, CoTaskMemPWSTR, FrameChildFrameCreatedEventHandler, FrameCreatedEventHandler,
    FramePermissionRequestedEventHandler, Microsoft::Web::WebView2::Win32::*,
    PermissionRequestedEventHandler, SetPermissionStateCompletedHandler,
};
use windows_core::Interface;

fn can_allow(
    origin: &str,
    document: &str,
    gesture: bool,
    verified: bool,
    frames_guarded: bool,
) -> bool {
    if !gesture || !verified || !frames_guarded {
        return false;
    }
    // WebView2 的 event URI 是发起请求的 origin，而不是文档完整路径。
    let (Ok(origin), Ok(page)) = (Url::parse(origin), Url::parse(document)) else {
        return false;
    };
    super::is_app_origin(&origin)
        && origin.path() == "/"
        && origin.query().is_none()
        && origin.fragment().is_none()
        && super::is_workbench(&page)
}

// 首先关闭 profile 持久化。接口不可用或设置失败时不自动授权。
fn set_request(
    args: &ICoreWebView2PermissionRequestedEventArgs,
    allow: bool,
) -> windows_core::Result<()> {
    let ephemeral: ICoreWebView2PermissionRequestedEventArgs3 = args.cast()?;
    unsafe {
        ephemeral.SetSavesInProfile(false)?;
        args.SetState(if allow {
            COREWEBVIEW2_PERMISSION_STATE_ALLOW
        } else {
            COREWEBVIEW2_PERMISSION_STATE_DENY
        })
    }
}

fn guard_frame(frame: &ICoreWebView2Frame, guarded: Rc<Cell<bool>>) -> windows_core::Result<()> {
    // 每个 frame 自己拒绝 clipboard read，以免其事件回落到主 WebView handler。
    unsafe {
        let frame3: ICoreWebView2Frame3 = frame.cast()?;
        let mut token = 0;
        frame3.add_PermissionRequested(
            &FramePermissionRequestedEventHandler::create(Box::new(|_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
                args.PermissionKind(&mut kind)?;
                if kind == COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ {
                    set_request(&args, false)?;
                    args.SetHandled(true)?;
                }
                Ok(())
            })),
            &mut token,
        )?;

        let nested: ICoreWebView2Frame7 = frame.cast()?;
        nested.add_FrameCreated(
            &FrameChildFrameCreatedEventHandler::create(Box::new(move |_, args| {
                if args
                    .and_then(|args| args.Frame().ok())
                    .is_none_or(|frame| guard_frame(&frame, guarded.clone()).is_err())
                {
                    // 不能确保嵌套 frame 被阻断时，主视图也停止自动授权。
                    guarded.set(false);
                }
                Ok(())
            })),
            &mut token,
        )?;
    }
    Ok(())
}

pub fn install(platform: &tauri::webview::PlatformWebview) -> webview2_com::Result<()> {
    // SAFETY: 主 WebView UI 线程独立安装。第三方 WebView 不调用此函数。
    unsafe {
        let web = platform.controller().CoreWebView2()?;
        let guarded = Rc::new(Cell::new(true));
        let frames = guarded.clone();
        let profile_ready = Rc::new(Cell::new(false));
        let web4: ICoreWebView2_4 = web.cast()?;
        let mut token = 0;
        web4.add_FrameCreated(
            &FrameCreatedEventHandler::create(Box::new(move |_, args| {
                if args
                    .and_then(|args| args.Frame().ok())
                    .is_none_or(|frame| guard_frame(&frame, frames.clone()).is_err())
                {
                    frames.set(false);
                }
                Ok(())
            })),
            &mut token,
        )?;
        let can_grant = profile_ready.clone();
        web.add_PermissionRequested(
            &PermissionRequestedEventHandler::create(Box::new(move |sender, args| {
                let (Some(sender), Some(args)) = (sender, args) else {
                    return Ok(());
                };
                let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
                args.PermissionKind(&mut kind)?;
                if kind != COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ {
                    return Ok(());
                }
                let mut raw = Default::default();
                args.Uri(&mut raw)?;
                let origin = take_pwstr(raw);
                sender.Source(&mut raw)?;
                let document = take_pwstr(raw);
                let mut initiated = Default::default();
                args.IsUserInitiated(&mut initiated)?;
                set_request(
                    &args,
                    can_allow(
                        &origin,
                        &document,
                        initiated.as_bool(),
                        super::verified_service(),
                        guarded.get() && can_grant.get(),
                    ),
                )
            })),
            &mut token,
        )?;
        // 清除这个工作台 origin 上可能来自旧运行时的持久允许/拒绝；不是全局清除设置。
        // 等异步清理成功才准许自动授权，避免把旧 profile 决策用作新权限。
        let web13: ICoreWebView2_13 = web.cast()?;
        let profile: ICoreWebView2Profile4 = web13.Profile()?.cast()?;
        let origin = format!("http://127.0.0.1:{}", super::FRONTEND_PORT);
        profile.SetPermissionState(
            COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ,
            *CoTaskMemPWSTR::from(origin.as_str()).as_ref().as_pcwstr(),
            COREWEBVIEW2_PERMISSION_STATE_DEFAULT,
            &SetPermissionStateCompletedHandler::create(Box::new(move |result| {
                profile_ready.set(result.is_ok());
                Ok(())
            })),
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_verified_main_page_with_current_gesture_gets_permission() {
        let origin = format!("http://127.0.0.1:{}", super::super::FRONTEND_PORT);
        let document = format!("{origin}/local-models");
        assert!(can_allow(&origin, &document, true, true, true));
        assert!(!can_allow(&origin, &document, false, true, true));
        assert!(!can_allow(&origin, &document, true, false, true));
        assert!(!can_allow(&origin, &document, true, true, false));
        for invalid in [
            "https://example.org".into(),
            format!("{origin}/files/projects/a/html/index.html"),
            format!("{origin}/api/services"),
            format!("{origin}/assets/index"),
            format!("{origin}?tracking=1"),
            "http://localhost:23600".into(),
        ] {
            assert!(
                !can_allow(&invalid, &document, true, true, true),
                "{invalid}"
            );
        }
        assert!(!can_allow(&origin, "about:blank", true, true, true));
        assert!(!can_allow(
            &origin,
            &format!("{origin}/files/projects/a/html/index.html"),
            true,
            true,
            true
        ));
        assert!(!can_allow(
            &origin,
            &format!("{origin}/api/clipboard"),
            true,
            true,
            true
        ));
    }
}

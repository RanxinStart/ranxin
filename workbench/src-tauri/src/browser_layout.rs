//! WebView2 的布局区域与可见区域分离：移动不缩放网页，只避让真正遮挡它的桌面浮层。
use tauri::Webview;

pub fn bounds(
    raw: Option<[i32; 4]>,
    size: tauri::PhysicalSize<u32>,
) -> Result<tauri::Rect, String> {
    let [x, y, w, h] = raw.ok_or("缺少浏览器显示区域，请刷新工作台。")?;
    // 视口检测在前端；这里防止越界或极大窗口，同时允许主窗缩放期间到达的上一帧布局。
    if w <= 0
        || h <= 0
        || w > 65535
        || h > 65535
        || x <= -w
        || y <= -h
        || x > 65535
        || y > 65535
        || size.width == 0
        || size.height == 0
    {
        return Err("浏览器显示区域不可用。".into());
    }
    Ok(tauri::Rect {
        position: tauri::PhysicalPosition::new(x, y).into(),
        size: tauri::PhysicalSize::new(w as u32, h as u32).into(),
    })
}

#[link(name = "user32")]
extern "system" {
    fn GetParent(hwnd: isize) -> isize;
    fn GetClientRect(hwnd: isize, bounds: *mut [i32; 4]) -> i32;
    fn SetWindowRgn(hwnd: isize, region: isize, redraw: i32) -> i32;
}
#[link(name = "gdi32")]
extern "system" {
    fn CreateRectRgn(l: i32, t: i32, r: i32, b: i32) -> isize;
    fn CreateRoundRectRgn(l: i32, t: i32, r: i32, b: i32, width: i32, height: i32) -> isize;
    fn CombineRgn(dest: isize, a: isize, b: isize, mode: i32) -> i32;
    fn DeleteObject(region: isize) -> i32;
}

struct Region(isize);
impl Drop for Region {
    fn drop(&mut self) {
        if self.0 != 0 {
            // SAFETY: 只释放自身创建且未转交系统的 GDI 区域。
            unsafe {
                DeleteObject(self.0);
            }
        }
    }
}

const RGN_DIFF: i32 = 4;
fn apply(hwnd: isize, masks: &[[i32; 5]]) -> Result<(), &'static str> {
    // SAFETY: 仅在 WebView2 UI 线程操作已确认的子视图容器，客户区 RECT 由 4 个 i32 组成。
    unsafe {
        let mut region = Region(0);
        if !masks.is_empty() {
            let mut rect = [0; 4];
            if GetClientRect(hwnd, &mut rect) == 0 {
                return Err("无法读取子视图尺寸");
            }
            region.0 = CreateRectRgn(0, 0, rect[2], rect[3]);
            if region.0 == 0 {
                return Err("无法创建子视图区域");
            }
            for &[l, t, r, b, radius] in masks {
                let d = radius.clamp(0, 1024) * 2;
                let cut = Region(if d == 0 {
                    CreateRectRgn(l, t, r, b)
                } else {
                    CreateRoundRectRgn(l, t, r, b, d, d)
                });
                if cut.0 == 0 || CombineRgn(region.0, region.0, cut.0, RGN_DIFF) == 0 {
                    return Err("无法设置子视图遮挡");
                }
            }
        }
        if SetWindowRgn(hwnd, region.0, 1) == 0 {
            return Err("无法更新子视图区域");
        }
        // SetWindowRgn 成功后区域由系统持有；传 NULL 则还原完整矩形。
        region.0 = 0;
        Ok(())
    }
}

pub fn clip(view: &Webview, dock: Option<Vec<[i32; 5]>>) -> Result<(), String> {
    let masks = dock.unwrap_or_default();
    if masks.len() > 8
        || masks
            .iter()
            .flatten()
            .any(|n| !(-131072..=131072).contains(n))
    {
        return Err("子视图遮挡区域无效。".into());
    }
    let root = view.window().hwnd().map_err(|e| e.to_string())?.0 as isize;
    view.with_webview(move |platform| {
        // SAFETY: Wry 创建独立容器 HWND；只对主窗口的直接子窗口设置区域，绝不修改主 HWND。
        let mut container = Default::default();
        unsafe {
            if platform.controller().ParentWindow(&mut container).is_err()
                || container.0.is_null()
                || GetParent(container.0 as isize) != root
            {
                eprintln!("未找到工作台子视图容器");
                return;
            }
        }
        if let Err(message) = apply(container.0 as isize, &masks) {
            eprintln!("{message}");
        }
    })
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn moving_a_child_across_host_edges_preserves_its_viewport() {
        let size = tauri::PhysicalSize::new(1280, 800);
        for raw in [
            [-50, 70, 800, 600],
            [1000, 700, 800, 600],
            [10, 310, 800, 600],
        ] {
            let area = bounds(Some(raw), size).unwrap();
            assert_eq!(
                area.size,
                tauri::Size::Physical(tauri::PhysicalSize::new(800, 600))
            );
            assert_eq!(
                area.position,
                tauri::Position::Physical(tauri::PhysicalPosition::new(raw[0], raw[1]))
            );
        }
        for raw in [
            [-800, 30, 800, 600],
            [0, 0, 0, 100],
            [0, 0, 100, -1],
            [0, 0, i32::MAX, 10],
        ] {
            assert!(bounds(Some(raw), size).is_err());
        }
        assert!(bounds(None, size).is_err());
    }
}

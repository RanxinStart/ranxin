// 重复双击只唤起同一路径的正式版主窗口。不能凭标题或端口复用陌生服务。
use std::{ffi::OsString, os::windows::ffi::OsStringExt, path::Path};

#[link(name = "user32")]
extern "system" {
    fn SetPropW(hwnd: isize, key: *const u16, data: isize) -> i32;
    fn RemovePropW(hwnd: isize, key: *const u16) -> isize;
    fn GetPropW(hwnd: isize, key: *const u16) -> isize;
    fn EnumWindows(callback: unsafe extern "system" fn(isize, isize) -> i32, data: isize) -> i32;
    fn GetWindowThreadProcessId(hwnd: isize, pid: *mut u32) -> u32;
    fn IsIconic(hwnd: isize) -> i32;
    fn ShowWindowAsync(hwnd: isize, command: i32) -> i32;
    fn SetForegroundWindow(hwnd: isize) -> i32;
}
#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> isize;
    fn QueryFullProcessImageNameW(handle: isize, flags: u32, path: *mut u16, len: *mut u32) -> i32;
    fn CloseHandle(handle: isize) -> i32;
}

fn key() -> Vec<u16> {
    format!("Ranxin.Workbench.Daily.Main.{}\0", super::FRONTEND_PORT)
        .encode_utf16()
        .collect()
}

pub fn mark(hwnd: isize) {
    unsafe {
        SetPropW(hwnd, key().as_ptr(), std::process::id() as isize);
    }
}

pub fn unmark(hwnd: isize) {
    unsafe {
        RemovePropW(hwnd, key().as_ptr());
    }
}

fn same_exe(pid: u32, exe: &Path) -> bool {
    const QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    unsafe {
        let handle = OpenProcess(QUERY_LIMITED_INFORMATION, 0, pid);
        if handle == 0 {
            return false;
        }
        let mut path = vec![0u16; 32768];
        let mut len = path.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, path.as_mut_ptr(), &mut len);
        CloseHandle(handle);
        ok != 0 && Path::new(&OsString::from_wide(&path[..len as usize])) == exe
    }
}

struct Search {
    key: Vec<u16>,
    exe: std::path::PathBuf,
    found: bool,
}

unsafe extern "system" fn visit(hwnd: isize, data: isize) -> i32 {
    // EnumWindows 同步回调，data 为 focus_existing 的栈上对象。
    let search = &mut *(data as *mut Search);
    let marker = GetPropW(hwnd, search.key.as_ptr());
    if marker == 0 {
        return 1;
    }
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid as isize != marker || pid == std::process::id() || !same_exe(pid, &search.exe) {
        return 1;
    }
    if IsIconic(hwnd) != 0 {
        ShowWindowAsync(hwnd, 9); // SW_RESTORE
    }
    SetForegroundWindow(hwnd);
    search.found = true;
    0
}

pub fn focus_existing() -> bool {
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    let mut search = Search {
        key: key(),
        exe,
        found: false,
    };
    unsafe {
        EnumWindows(visit, &mut search as *mut Search as isize);
    }
    search.found
}

#[test]
fn identity_requires_matching_executable() {
    let exe = std::env::current_exe().unwrap();
    assert!(same_exe(std::process::id(), &exe));
    assert!(!same_exe(
        std::process::id(),
        &exe.with_extension("different")
    ));
}

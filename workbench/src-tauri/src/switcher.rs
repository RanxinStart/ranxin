//! 低级钩子和主 HWND 共用 Win32 消息线程。只在前台工作台接管 Alt+Tab。
//! 回调不访问 WebView、锁或磁盘；只向自身窗口投递固定动作。
use std::{
    cell::{Cell, RefCell},
    ptr::null,
    sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, AtomicUsize, Ordering},
};
use tauri::{Emitter, EventTarget, WebviewWindow};

const VK_TAB: u32 = 9;
const VK_LEFT: u32 = 0x25;
const VK_RIGHT: u32 = 0x27;
const VK_ESCAPE: u32 = 0x1b;
const VK_MENU: u32 = 0x12;
const VK_LMENU: u32 = 0xa4;
const VK_RMENU: u32 = 0xa5;
const LLKHF_ALTDOWN: u32 = 0x20;
const WH_KEYBOARD_LL: i32 = 13;
const ERROR_INVALID_HOOK_HANDLE: u32 = 1404;
const WM_ACTIVATE: u32 = 6;
const WM_SETFOCUS: u32 = 7;
const WM_ACTIVATEAPP: u32 = 0x1c;
const WM_NCDESTROY: u32 = 0x82;
const REFRESH: usize = 4;
const REARM: usize = 5;
const SUBCLASS_ID: usize = 0x5278;
#[repr(C)]
struct KeyEvent {
    key: u32,
    scan: u32,
    flags: u32,
    time: u32,
    extra: usize,
}
type Subclass = unsafe extern "system" fn(isize, u32, usize, isize, usize, usize) -> isize;
#[link(name = "user32")]
extern "system" {
    fn GetForegroundWindow() -> isize;
    fn GetAncestor(window: isize, flag: u32) -> isize;
    fn GetWindowThreadProcessId(window: isize, process: *mut u32) -> u32;
    fn GetAsyncKeyState(key: i32) -> i16;
    fn RegisterWindowMessageW(name: *const u16) -> u32;
    fn PostMessageW(window: isize, msg: u32, arg: usize, data: isize) -> i32;
    fn SetWindowsHookExW(
        kind: i32,
        callback: unsafe extern "system" fn(i32, usize, isize) -> isize,
        module: isize,
        thread: u32,
    ) -> isize;
    fn UnhookWindowsHookEx(hook: isize) -> i32;
    fn CallNextHookEx(hook: isize, code: i32, msg: usize, data: isize) -> isize;
}
#[link(name = "comctl32")]
extern "system" {
    fn SetWindowSubclass(window: isize, callback: Subclass, id: usize, data: usize) -> i32;
    fn RemoveWindowSubclass(window: isize, callback: Subclass, id: usize) -> i32;
    fn DefSubclassProc(window: isize, msg: u32, arg: usize, data: isize) -> isize;
}
#[link(name = "kernel32")]
extern "system" {
    fn GetCurrentThreadId() -> u32;
    fn GetModuleHandleW(name: *const u16) -> isize;
    fn GetLastError() -> u32;
}
static OWNER: AtomicIsize = AtomicIsize::new(0);
static UI_THREAD: AtomicU32 = AtomicU32::new(0);
static WINDOW_MESSAGE: AtomicU32 = AtomicU32::new(0);
static ENABLED: AtomicBool = AtomicBool::new(false);
static GENERATION: AtomicUsize = AtomicUsize::new(1);
thread_local! {
    static WINDOW: RefCell<Option<WebviewWindow>> = const { RefCell::new(None) };
    static HOOK: Cell<isize> = const { Cell::new(0) };
    static ARMED: Cell<bool> = const { Cell::new(false) };
    static REPORTED: Cell<Option<&'static str>> = const { Cell::new(None) };
    static SESSION: Cell<Session> = const { Cell::new(Session { selecting: false, tab_down: false, held_alt: 0 }) };
}
// 只有主窗口打开诊断时保留当前测试的阶段；不记录虚拟键值、时间或历史。
static PROBE: AtomicU32 = AtomicU32::new(0);
static PROBE_EPOCH: AtomicU32 = AtomicU32::new(0);
static PROBE_REARM: AtomicU32 = AtomicU32::new(0);

#[repr(u32)]
#[derive(Clone, Copy)]
enum Probe {
    Idle,
    Waiting,
    AltSeen,
    TabWithoutAlt,
    ModifierBlocked,
    QueueFailed,
    Consumed,
    Dispatched,
    FocusRejected,
    WorkerRejected,
}
const PROBE_RESULTS: [&str; 10] = [
    "idle",
    "waiting",
    "alt-seen",
    "tab-without-alt",
    "modifier-blocked",
    "queue-failed",
    "consumed",
    "dispatched",
    "focus-rejected",
    "worker-rejected",
];

#[repr(u32)]
#[derive(Clone, Copy)]
enum Rearm {
    NotRequested,
    Queued,
    WorkerAbsent,
    WaitingForeground,
    OldValid,
    OldInvalid,
    Fresh,
    UnhookFailed,
    InstallFailed,
}

const REARM_RESULTS: [&str; 9] = [
    "not-requested",
    "queued",
    "worker-absent",
    "waiting-foreground",
    "old-valid",
    "old-invalid",
    "fresh",
    "unhook-failed",
    "install-failed",
];

fn rearm_status(epoch: u32, status: Rearm) {
    if PROBE_EPOCH.load(Ordering::Acquire) == epoch
        && PROBE.load(Ordering::Acquire) != Probe::Idle as u32
    {
        PROBE_REARM.store(status as u32, Ordering::Release);
    }
}

pub fn probe(active: Option<bool>) -> &'static str {
    if let Some(open) = active {
        let was_idle = PROBE.swap(
            if open { Probe::Waiting } else { Probe::Idle } as u32,
            Ordering::AcqRel,
        ) == Probe::Idle as u32;
        if !open || was_idle {
            let epoch = PROBE_EPOCH.fetch_add(1, Ordering::AcqRel).wrapping_add(1);
            PROBE_REARM.store(Rearm::NotRequested as u32, Ordering::Release);
            if open {
                rearm_status(epoch, Rearm::Queued);
                if !post(REARM, epoch as isize) {
                    rearm_status(epoch, Rearm::WorkerAbsent);
                }
            }
        }
    }
    PROBE_RESULTS[PROBE.load(Ordering::Acquire) as usize]
}

pub fn probe_registration() -> &'static str {
    REARM_RESULTS[PROBE_REARM.load(Ordering::Acquire) as usize]
}

fn mark_gate_probe(stage: Probe) {
    // 前台校验失败时只记回调入口及校验结果，不读取这一回调携带的键值。
    // 不覆盖已收到的切换结果，例如用户切出工作台观察结果时。
    let _ = PROBE.compare_exchange(
        Probe::Waiting as u32,
        stage as u32,
        Ordering::AcqRel,
        Ordering::Acquire,
    );
}

fn mark_probe(stage: Probe) {
    let _ = PROBE.fetch_update(Ordering::AcqRel, Ordering::Acquire, |current| {
        (current != Probe::Idle as u32).then_some(stage as u32)
    });
}
#[derive(Clone, Copy, Default)]
struct Session {
    selecting: bool,
    tab_down: bool,
    held_alt: u8,
}

#[derive(Debug, Copy, Clone, PartialEq)]
#[repr(usize)]
enum Action {
    Next,
    Previous,
    Commit,
    Cancel,
}
const EVENTS: [&str; 4] = ["next", "previous", "commit", "cancel"];

impl Session {
    fn observe_alt(&mut self, key: u32, down: bool) -> bool {
        let mask = match key {
            VK_LMENU => 1,
            VK_RMENU => 2,
            VK_MENU => 4,
            _ => return false,
        };
        let pressed = down && self.held_alt == 0;
        if down {
            self.held_alt |= mask;
        } else {
            self.held_alt &= !mask;
        }
        pressed
    }

    fn step(
        &mut self,
        key: u32,
        down: bool,
        alt: bool,
        shift: bool,
        other: bool,
    ) -> (Option<Action>, bool) {
        match (key, down) {
            (VK_TAB, true) if alt && !other => {
                self.selecting = true;
                self.tab_down = true;
                (
                    Some(if shift {
                        Action::Previous
                    } else {
                        Action::Next
                    }),
                    true,
                )
            }
            (VK_TAB, false) if self.tab_down => {
                self.tab_down = false;
                (None, true)
            }
            (VK_LEFT, true) if self.selecting => (Some(Action::Previous), true),
            (VK_RIGHT, true) if self.selecting => (Some(Action::Next), true),
            (VK_LEFT | VK_RIGHT, false) if self.selecting => (None, true),
            (VK_ESCAPE, true) if self.selecting => {
                self.selecting = false;
                (Some(Action::Cancel), true)
            }
            (VK_MENU | VK_LMENU | VK_RMENU, false) if self.selecting && self.held_alt == 0 => {
                self.selecting = false;
                // Alt 本身必须放行，避免系统或 WebView 的修饰键状态卡住。
                (Some(Action::Commit), false)
            }
            _ => (None, false),
        }
    }
}

fn accepts(active: u32, worker: u32, owner: isize, foreground: isize) -> bool {
    active != 0 && active == worker && owner != 0 && owner == foreground
}

// 用 Win32 前台顶层归属，而非 WebView2 控件焦点。独立预览有自己的顶层窗口，
// 就算所有者是主窗口也不能接管（只使用 GA_ROOT，不使用 GA_ROOTOWNER）。
fn foreground_root() -> isize {
    // SAFETY: 通过两个只读 Win32 API 查询，允许返回空窗口。
    unsafe { GetAncestor(GetForegroundWindow(), 2) }
}

// SAFETY: Windows 在安装线程调用，HC_ACTION 的 data 指向本次调用有效的 KBDLLHOOKSTRUCT。
// 除指定组合键外一律交还系统。过滤器里只投递枚举，不等待 WebView、锁或磁盘。
unsafe extern "system" fn shortcut(code: i32, msg: usize, data: isize) -> isize {
    let next = || CallNextHookEx(0, code, msg, data);
    if code != 0 || data == 0 {
        return next();
    }
    let id = GetCurrentThreadId();
    let active = UI_THREAD.load(Ordering::Acquire);
    let owner = OWNER.load(Ordering::Acquire);
    let foreground = foreground_root();
    if !ENABLED.load(Ordering::Acquire) || !ARMED.get() || !accepts(active, id, owner, foreground) {
        if owner != 0 && owner == foreground {
            mark_gate_probe(Probe::WorkerRejected);
        } else if id == active && owner != 0 {
            mark_gate_probe(Probe::FocusRejected);
        }
        SESSION.set(Session::default());
        return next();
    }
    let key = &*(data as *const KeyEvent);
    if !matches!(
        key.key,
        VK_TAB | VK_ESCAPE | VK_MENU | VK_LMENU | VK_RMENU | VK_LEFT | VK_RIGHT
    ) {
        return next();
    }
    let down = matches!(msg, 0x100 | 0x104); // WM_KEYDOWN / WM_SYSKEYDOWN
                                             // 仅在 Tab 按下时查已按住的其他修饰键；当前键以本次消息为准。
    let tab = key.key == VK_TAB && down;
    let shift = tab && GetAsyncKeyState(0x10) < 0;
    let other = tab && [0x11, 0x5b, 0x5c].iter().any(|&k| GetAsyncKeyState(k) < 0);
    let mut state = SESSION.get();
    if state.observe_alt(key.key, down) {
        mark_probe(Probe::AltSeen);
    }
    // 优先使用系统上下文，并用自己已看到的 Alt 按下补足状态。
    // GetAsyncKeyState 仅用于 Alt 已按住后才进入主窗口/注册过滤器的情况。
    let alt = key.flags & LLKHF_ALTDOWN != 0
        || state.held_alt != 0
        || (tab && GetAsyncKeyState(VK_MENU as i32) < 0);
    if tab && !alt {
        mark_probe(Probe::TabWithoutAlt);
    } else if tab && other {
        mark_probe(Probe::ModifierBlocked);
    }
    let (event, consume) = state.step(key.key, down, alt, shift, other);
    if let Some(action) = event {
        if !post(action as usize, GENERATION.load(Ordering::Acquire) as isize) {
            if tab {
                mark_probe(Probe::QueueFailed);
            }
            SESSION.set(Session::default());
            return next();
        }
        if tab && consume {
            mark_probe(Probe::Consumed);
        }
    }
    SESSION.set(state);
    if consume {
        1
    } else {
        next()
    }
}

fn owner_thread(hwnd: isize) -> bool {
    hwnd != 0
        && unsafe { GetWindowThreadProcessId(hwnd, std::ptr::null_mut()) == GetCurrentThreadId() }
}
fn post(message: usize, tag: isize) -> bool {
    let hwnd = OWNER.load(Ordering::Acquire);
    let msg = WINDOW_MESSAGE.load(Ordering::Acquire);
    hwnd != 0 && msg != 0 && unsafe { PostMessageW(hwnd, msg, message, tag) != 0 }
}
fn allowed_now(hwnd: isize) -> bool {
    ENABLED.load(Ordering::Acquire)
        && ARMED.get()
        && accepts(
            UI_THREAD.load(Ordering::Acquire),
            unsafe { GetCurrentThreadId() },
            hwnd,
            foreground_root(),
        )
}
// SAFETY: 只有主 HWND 消息线程调用。先撤销资格，未知卸载错误下不重复注册。
unsafe fn suspend() -> Rearm {
    if ARMED.replace(false) {
        GENERATION.fetch_add(1, Ordering::AcqRel);
    }
    SESSION.set(Session::default());
    let hook = HOOK.get();
    let outcome = if hook == 0 {
        Rearm::Fresh
    } else if UnhookWindowsHookEx(hook) != 0 {
        Rearm::OldValid
    } else if GetLastError() == ERROR_INVALID_HOOK_HANDLE {
        Rearm::OldInvalid
    } else {
        return Rearm::UnhookFailed;
    };
    HOOK.set(0);
    outcome
}
// SAFETY: 必须是主 HWND 自己的实际 Win32 消息线程，且此刻主窗在前台。
unsafe fn arm(hwnd: isize) -> bool {
    if !owner_thread(hwnd) || foreground_root() != hwnd || !ENABLED.load(Ordering::Acquire) {
        return false;
    }
    if ARMED.get() {
        return true;
    }
    if HOOK.get() != 0 && matches!(suspend(), Rearm::UnhookFailed) {
        return false;
    }
    let hook = SetWindowsHookExW(WH_KEYBOARD_LL, shortcut, GetModuleHandleW(null()), 0);
    HOOK.set(hook);
    ARMED.set(hook != 0);
    hook != 0
}
fn emit(event: &str, value: &'static str) -> bool {
    let window = WINDOW.with(|slot| slot.borrow().clone());
    window.is_some_and(|window| {
        // Win32 已验证前台顶层 HWND。不要在消息回调内同步争抢子 WebView2 的焦点。
        window
            .emit_to(EventTarget::webview_window("main"), event, value)
            .is_ok()
    })
}
fn report(status: &'static str) {
    if REPORTED.replace(Some(status)) != Some(status) {
        emit("workbench-switch-status", status);
    }
}
unsafe fn refresh(hwnd: isize) {
    if !ENABLED.load(Ordering::Acquire) {
        suspend();
        REPORTED.set(None);
    } else if foreground_root() != hwnd {
        suspend();
        report("waiting");
    } else {
        report(if arm(hwnd) { "ready" } else { "failed" });
    }
}
unsafe fn route_message(hwnd: isize, arg: usize, data: isize) {
    match arg {
        REFRESH => refresh(hwnd),
        REARM => {
            let epoch = data as u32;
            if PROBE_EPOCH.load(Ordering::Acquire) != epoch
                || PROBE.load(Ordering::Acquire) == Probe::Idle as u32
            {
                return;
            }
            let outcome = if !ENABLED.load(Ordering::Acquire) {
                Rearm::WorkerAbsent
            } else if foreground_root() != hwnd {
                Rearm::WaitingForeground
            } else {
                let old = suspend();
                if matches!(old, Rearm::UnhookFailed) {
                    report("failed");
                    old
                } else if !arm(hwnd) {
                    report("failed");
                    Rearm::InstallFailed
                } else {
                    report("ready");
                    old
                }
            };
            rearm_status(epoch, outcome);
        }
        _ => {
            if data as usize != GENERATION.load(Ordering::Acquire) || !allowed_now(hwnd) {
                return;
            }
            if let Some(&action) = EVENTS.get(arg) {
                let sent = emit("workbench-switch", action);
                if arg == Action::Next as usize || arg == Action::Previous as usize {
                    mark_probe(if sent {
                        Probe::Dispatched
                    } else {
                        Probe::QueueFailed
                    });
                }
                if !sent {
                    ENABLED.store(false, Ordering::Release);
                    suspend();
                    report("failed");
                }
            }
        }
    }
}
// 本回调属于主 HWND。只截注册的私有消息；其余交给 Tauri/Win32。
unsafe extern "system" fn window_message(
    hwnd: isize,
    msg: u32,
    arg: usize,
    data: isize,
    _id: usize,
    _reference: usize,
) -> isize {
    if msg == WINDOW_MESSAGE.load(Ordering::Acquire) {
        route_message(hwnd, arg, data);
        return 0;
    }
    match msg {
        WM_ACTIVATE if (arg & 0xffff) == 0 => {
            suspend();
            if ENABLED.load(Ordering::Acquire) {
                report("waiting");
            }
        }
        WM_ACTIVATEAPP if arg == 0 => {
            suspend();
            if ENABLED.load(Ordering::Acquire) {
                report("waiting");
            }
        }
        WM_ACTIVATE | WM_ACTIVATEAPP | WM_SETFOCUS => refresh_foreground(),
        WM_NCDESTROY => {
            #[cfg(feature = "custom-protocol")]
            super::instance::unmark(hwnd);
            ENABLED.store(false, Ordering::Release);
            suspend();
            OWNER.store(0, Ordering::Release);
            UI_THREAD.store(0, Ordering::Release);
            RemoveWindowSubclass(hwnd, window_message, SUBCLASS_ID);
            WINDOW.with(|slot| slot.replace(None));
        }
        _ => {}
    }
    DefSubclassProc(hwnd, msg, arg, data)
}

pub fn attach(window: &WebviewWindow) {
    let Ok(handle) = window.hwnd() else { return };
    let hwnd = handle.0 as isize;
    let target = window.clone();
    let _ = window.run_on_main_thread(move || unsafe {
        // 直接验证实际 Win32 线程 ID；与 Tauri 主循环不一致便放弃接管。
        if !owner_thread(hwnd) || OWNER.load(Ordering::Acquire) != 0 {
            return;
        }
        let name: Vec<u16> = "Ranxin.Workbench.AltTab.Message.v1"
            .encode_utf16()
            .chain([0])
            .collect();
        let msg = RegisterWindowMessageW(name.as_ptr());
        if msg == 0 || SetWindowSubclass(hwnd, window_message, SUBCLASS_ID, 0) == 0 {
            return;
        }
        WINDOW.with(|slot| slot.replace(Some(target)));
        WINDOW_MESSAGE.store(msg, Ordering::Release);
        UI_THREAD.store(GetCurrentThreadId(), Ordering::Release);
        OWNER.store(hwnd, Ordering::Release);
        #[cfg(feature = "custom-protocol")]
        super::instance::mark(hwnd);
    });
}
pub fn disable() {
    ENABLED.store(false, Ordering::Release);
    GENERATION.fetch_add(1, Ordering::AcqRel);
    refresh_foreground();
}
pub fn refresh_foreground() {
    post(REFRESH, 0);
}
pub fn enable(window: tauri::Window) -> bool {
    let Ok(handle) = window.hwnd() else {
        return false;
    };
    if handle.0 as isize != OWNER.load(Ordering::Acquire) {
        return false;
    }
    ENABLED.store(true, Ordering::Release);
    if post(REFRESH, 0) {
        true
    } else {
        ENABLED.store(false, Ordering::Release);
        false
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arrows_switch_only_while_native_selector_is_open() {
        let mut s = Session::default();
        assert_eq!(s.step(VK_RIGHT, true, false, false, false), (None, false));
        assert_eq!(
            s.step(VK_TAB, true, true, false, false),
            (Some(Action::Next), true)
        );
        assert_eq!(
            s.step(VK_LEFT, true, true, false, false),
            (Some(Action::Previous), true)
        );
        assert_eq!(
            s.step(VK_RIGHT, true, true, false, false),
            (Some(Action::Next), true)
        );
        assert_eq!(s.step(VK_RIGHT, false, true, false, false), (None, true));
        assert_eq!(
            s.step(VK_ESCAPE, true, true, false, false),
            (Some(Action::Cancel), true)
        );
        assert_eq!(s.step(VK_LEFT, true, false, false, false), (None, false));
    }

    #[test]
    fn focus_or_worker_change_immediately_returns_keys_to_windows() {
        assert!(accepts(8, 8, 123, 123));
        assert!(!accepts(8, 8, 123, 456));
        assert!(!accepts(0, 8, 123, 123));
        assert!(!accepts(9, 8, 123, 123));
        assert!(!accepts(8, 8, 0, 0));
    }

    #[test]
    fn alt_tab_repeats_and_reverses_then_commits_once() {
        let mut s = Session::default();
        assert_eq!(
            s.step(VK_TAB, true, true, false, false),
            (Some(Action::Next), true)
        );
        assert_eq!(s.step(VK_TAB, false, true, false, false), (None, true));
        assert_eq!(
            s.step(VK_TAB, true, true, true, false),
            (Some(Action::Previous), true)
        );
        assert_eq!(
            s.step(VK_LMENU, false, false, false, false),
            (Some(Action::Commit), false)
        );
        assert_eq!(s.step(VK_TAB, false, false, false, false), (None, true));
        assert_eq!(s.step(VK_LMENU, false, false, false, false), (None, false));
    }

    #[test]
    fn unrelated_chords_pass_and_escape_cancels() {
        let mut s = Session::default();
        assert_eq!(s.step(VK_TAB, true, false, false, false), (None, false));
        assert_eq!(s.step(VK_TAB, true, true, false, true), (None, false));
        assert_eq!(s.step(0x73, true, true, false, false), (None, false)); // Alt+F4
        assert_eq!(s.step(VK_ESCAPE, true, true, false, false), (None, false));
        s.step(VK_TAB, true, true, false, false);
        assert_eq!(
            s.step(VK_ESCAPE, true, true, false, false),
            (Some(Action::Cancel), true)
        );
        assert_eq!(s.step(VK_RMENU, false, false, false, false), (None, false));
    }

    #[test]
    fn alt_tracking_commits_only_after_the_last_side_is_released() {
        let mut s = Session::default();
        assert!(s.observe_alt(VK_LMENU, true));
        assert!(!s.observe_alt(VK_RMENU, true));
        assert_eq!(s.held_alt, 3);
        assert_eq!(
            s.step(VK_TAB, true, s.held_alt != 0, false, false),
            (Some(Action::Next), true)
        );
        s.observe_alt(VK_LMENU, false);
        assert_eq!(s.step(VK_LMENU, false, true, false, false), (None, false));
        s.observe_alt(VK_RMENU, false);
        assert_eq!(
            s.step(VK_RMENU, false, false, false, false),
            (Some(Action::Commit), false)
        );
    }

    #[test]
    fn probe_only_retains_stage_while_explicitly_open() {
        assert_eq!(probe(Some(false)), "idle");
        mark_probe(Probe::Dispatched);
        assert_eq!(probe(None), "idle");
        assert_eq!(probe(Some(true)), "waiting");
        assert_eq!(probe_registration(), "worker-absent");
        mark_gate_probe(Probe::FocusRejected);
        assert_eq!(probe(None), "focus-rejected");
        mark_probe(Probe::AltSeen);
        assert_eq!(probe(None), "alt-seen");
        mark_probe(Probe::Consumed);
        mark_gate_probe(Probe::WorkerRejected);
        assert_eq!(probe(None), "consumed");
        assert_eq!(probe(Some(false)), "idle");
    }
}

//! jp_launcher - 独立 x86 启动器，调用 LocaleEmulator 的 LeCreateProcess
//! 以日文 locale 启动游戏，解决乱码问题。
//!
//! ## 设计动机
//! 自研 DLL 注入方案存在 patch 时序问题：CREATE_SUSPENDED → ResumeThread →
//! CreateRemoteThread(LoadLibraryW) 的链路中，loader 完成到 patch 生效之间
//! 有短暂窗口，游戏代码可能在 patch 生效前调用 locale API 加载资源 DLL，
//! 导致 `STATUS_DLL_NOT_FOUND (0xC0000137)` 闪退。
//!
//! 复用 LocaleEmulator 的核心 DLL（LoaderDll.dll + LocaleEmulator.dll）通过
//! `LeCreateProcess` 启动，LE 内部通过 NtCreateProcessEx + 早期 hook 实现
//! 更全面的 locale 模拟，patch 时序更早更可靠。
//!
//! ## 隔离启动器的原因
//! LeCreateProcess 会在调用方进程中加载 LocaleEmulator.dll 做初始化工作，
//! 直接在 Tauri 主进程调用会导致主进程被 LE 污染（locale hook、字体替换等
//! 副作用）。独立 x86 binary 完成启动后立即退出，污染隔离在子进程中。
//!
//! ## 编译
//! 单文件 rustc 编译为 x86 binary（不依赖外部 crate）：
//! ```text
//! rustc --edition=2021 --crate-type=bin --target i686-pc-windows-msvc \
//!       -C opt-level=3 -C panic=abort -C strip=symbols -C lto=yes \
//!       -o resources/le/jp_launcher.exe jp_launcher.rs
//! ```
//!
//! ## 用法
//! ```text
//! jp_launcher.exe <game_exe_path> [game_args...]
//! ```
//! - 工作目录由调用方设置（应设为 YouGuan.exe 同级目录，确保能加载 LoaderDll.dll）
//! - LeCreateProcess 的 lpCurrentDirectory 自动设为 game_exe_path 的父目录
//!
//! ## 退出码
//! - 0: 游戏正常退出（exit code 0）
//! - 1: 参数错误 / DLL 加载失败 / LeCreateProcess 失败
//! - 其他: 游戏的退出码

use std::ffi::c_void;
use std::os::windows::ffi::OsStrExt;
use std::ptr;

// ===== Win32 API 声明（kernel32.dll） =====

#[link(name = "kernel32")]
extern "system" {
    fn LoadLibraryW(lpLibFileName: *const u16) -> *mut c_void;
    fn GetProcAddress(hModule: *mut c_void, lpProcName: *const u8) -> *mut c_void;
    fn FreeLibrary(hModule: *mut c_void) -> i32;
    fn WaitForSingleObject(hHandle: *mut c_void, dwMilliseconds: u32) -> u32;
    fn GetExitCodeProcess(hProcess: *mut c_void, lpExitCode: *mut u32) -> i32;
    fn CloseHandle(hObject: *mut c_void) -> i32;
    fn GetLastError() -> u32;
    fn ExitProcess(uExitCode: u32) -> !;
}

// ===== Win32 结构 =====

#[repr(C)]
#[derive(Default)]
struct STARTUPINFOW {
    cb: u32,
    lpReserved: *mut u16,
    lpDesktop: *mut u16,
    lpTitle: *mut u16,
    dwX: u32,
    dwY: u32,
    dwXSize: u32,
    dwYSize: u32,
    dwXCountChars: u32,
    dwYCountChars: u32,
    dwFillAttribute: u32,
    dwFlags: u32,
    wShowWindow: u16,
    cbReserved2: u16,
    lpReserved2: *mut u8,
    hStdInput: *mut c_void,
    hStdOutput: *mut c_void,
    hStdError: *mut c_void,
}

/// LE 专用的 PROCESS_INFORMATION 扩展结构。
///
/// ⚠️ **必须使用此结构而非标准 PROCESS_INFORMATION**！
/// LeCreateProcess 内部会写入 `FirstCallLdrLoadDll` 字段，若只传标准
/// PROCESS_INFORMATION（少 4 字节），LeCreateProcess 会越界写入栈数据，
/// 导致进程以 `STATUS_ACCESS_VIOLATION (0xC0000005)` 崩溃。
///
/// 来源：Locale-Emulator-Core/LoaderDll/LoaderDll.h
/// ```c
/// typedef struct ML_PROCESS_INFORMATION : public PROCESS_INFORMATION {
///     PVOID FirstCallLdrLoadDll;
/// } ML_PROCESS_INFORMATION;
/// ```
#[repr(C)]
#[derive(Default)]
struct ML_PROCESS_INFORMATION {
    // 标准 PROCESS_INFORMATION 字段
    hProcess: *mut c_void,
    hThread: *mut c_void,
    dwProcessId: u32,
    dwThreadId: u32,
    // LE 扩展字段
    first_call_ldr_load_dll: *mut c_void,
}

// ===== LocaleEmulator 结构 =====
//
// 来源：Locale-Emulator-Core / LoaderDll.h
// 这些结构必须与 LE DLL 内部布局完全一致，否则 LeCreateProcess 会读到错误数据。

#[repr(C)]
#[derive(Default)]
struct TIME_FIELDS {
    Year: i16,
    Month: i16,
    Day: i16,
    Hour: i16,
    Minute: i16,
    Second: i16,
    Milliseconds: i16,
    Weekday: i16,
}

#[repr(C)]
#[derive(Default)]
struct RTL_TIME_ZONE_INFORMATION {
    Bias: i32,
    StandardName: [u16; 32],
    StandardStart: TIME_FIELDS,
    StandardBias: i32,
    DaylightName: [u16; 32],
    DaylightStart: TIME_FIELDS,
    DaylightBias: i32,
}

#[repr(C)]
#[derive(Default)]
struct LEB {
    AnsiCodePage: u32,
    OemCodePage: u32,
    LocaleID: u32,
    DefaultCharset: u32,
    DefaultFaceName: [u16; 32],
    Timezone: RTL_TIME_ZONE_INFORMATION,
}

/// LeCreateProcess 函数签名（来自 LoaderDll.dll 导出）
///
/// ⚠️ 返回值是 `NTSTATUS`（不是 BOOL）：0 = STATUS_SUCCESS，非 0 = 失败码
///
/// ⚠️ `process_information` 必须指向 `ML_PROCESS_INFORMATION` 而非标准
/// `PROCESS_INFORMATION`，否则 LeCreateProcess 越界写入导致 0xC0000005 崩溃。
///
/// ```c
/// NTSTATUS WINAPI LeCreateProcess(
///     PLEB                    Leb,
///     PCWSTR                  ApplicationName,
///     PWSTR                   CommandLine,
///     PCWSTR                  CurrentDirectory,
///     ULONG                   CreationFlags,
///     LPSTARTUPINFOW          StartupInfo,
///     PML_PROCESS_INFORMATION ProcessInformation,  // 扩展结构！
///     LPSECURITY_ATTRIBUTES   ProcessAttributes,
///     LPSECURITY_ATTRIBUTES   ThreadAttributes,
///     PVOID                   Environment,
///     HANDLE                  Token
/// );
/// ```
type LeCreateProcess = unsafe extern "system" fn(
    leb: *mut LEB,
    application_name: *const u16,
    command_line: *mut u16,
    current_directory: *const u16,
    creation_flags: u32,
    startup_info: *mut STARTUPINFOW,
    process_information: *mut ML_PROCESS_INFORMATION,
    process_attributes: *mut c_void,
    thread_attributes: *mut c_void,
    environment: *mut c_void,
    token: *mut c_void,
) -> i32;

// ===== 辅助函数 =====

/// 将字符串转为 UTF-16（含 null 终止符）
fn to_wide(s: &str) -> Vec<u16> {
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

/// 退出并输出错误信息到 stderr
fn die(msg: &str) -> ! {
    eprintln!("[jp_launcher] {}", msg);
    unsafe { ExitProcess(1) }
}

// ===== main =====

fn main() {
    // 1. 解析命令行参数
    //    args[0] = jp_launcher.exe 自身路径
    //    args[1] = 游戏 exe 完整路径
    //    args[2..] = 游戏启动参数
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 2 {
        die("Usage: jp_launcher <game_exe_path> [game_args...]");
    }
    let game_path = &args[1];
    let game_args = &args[2..];

    // 2. 计算游戏工作目录（game_path 的父目录）
    //    LeCreateProcess 的 lpCurrentDirectory 需要游戏目录，不是 jp_launcher 所在目录
    let game_path_buf = std::path::PathBuf::from(game_path);
    let game_dir = game_path_buf
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| ".".to_string());

    // 3. 构建命令行：`"game_path" arg1 arg2 ...`
    //    CreateProcessW 的 lpCommandLine 需要可变内存（LeCreateProcess 内部传给 CreateProcessW）
    //    第一个参数是 exe 路径，必须用引号包裹以支持含空格的路径
    let mut command_line = format!("\"{}\"", game_path);
    for arg in game_args {
        // 转义参数中的双引号
        command_line.push_str(&format!(" \"{}\"", arg.replace('"', "\\\"")));
    }
    let mut command_line_w = to_wide(&command_line);
    let game_path_w = to_wide(game_path);
    let game_dir_w = to_wide(&game_dir);

    // 4. 加载 LoaderDll.dll
    //    调用方（locale.rs）将工作目录设为 exe 同级目录，所以这里用相对路径
    //    LoadLibraryW 的工作目录搜索顺序：应用目录 → 系统目录 → Windows 目录 → 当前目录
    let loader_dll_w = to_wide("LoaderDll.dll");
    let hmodule = unsafe { LoadLibraryW(loader_dll_w.as_ptr()) };
    if hmodule.is_null() {
        let err = unsafe { GetLastError() };
        die(&format!(
            "LoadLibraryW(LoaderDll.dll) 失败: error={} (确保 LoaderDll.dll 与 jp_launcher.exe 同目录，或工作目录正确)",
            err
        ));
    }

    // 5. 获取 LeCreateProcess 函数地址
    //    PCSTR 必须以 null 结尾，所以用 b"...\\0"
    let proc_name = b"LeCreateProcess\0";
    let proc_addr = unsafe { GetProcAddress(hmodule, proc_name.as_ptr()) };
    if proc_addr.is_null() {
        let err = unsafe { GetLastError() };
        unsafe { FreeLibrary(hmodule) };
        die(&format!(
            "GetProcAddress(LeCreateProcess) 失败: error={} (LoaderDll.dll 可能版本不对)",
            err
        ));
    }
    let le_create_process: LeCreateProcess = unsafe { std::mem::transmute(proc_addr) };

    // 6. 配置 LEB 结构（日文 locale）
    //    AnsiCodePage: 932 (Shift-JIS)
    //    OemCodePage: 932
    //    LocaleID: 0x0411 (Japanese)
    //    DefaultCharset: 128 (SHIFTJIS_CHARSET)
    //    Timezone: UTC+9 (Bias = -540 分钟)
    //    DefaultFaceName: "MS Gothic"（日文默认字体）
    let mut leb = LEB {
        AnsiCodePage: 932,
        OemCodePage: 932,
        LocaleID: 0x0411,
        DefaultCharset: 128,
        DefaultFaceName: [0; 32],
        Timezone: RTL_TIME_ZONE_INFORMATION {
            Bias: -540, // UTC+9（Bias 是 UTC - local，所以正东九区是 -540）
            StandardName: [0; 32],
            StandardStart: TIME_FIELDS::default(),
            StandardBias: 0,
            DaylightName: [0; 32],
            DaylightStart: TIME_FIELDS::default(),
            DaylightBias: 0, // 日本不实行夏令时，设为 0
        },
    };
    // 设置默认字体名称 "MS Gothic"
    // to_wide 返回的 Vec 包含 null 终止符，复制时去掉 null
    let face_name = to_wide("MS Gothic");
    let copy_len = face_name.len().saturating_sub(1).min(31);
    leb.DefaultFaceName[..copy_len].copy_from_slice(&face_name[..copy_len]);

    // 7. 启动游戏
    let mut startup_info = STARTUPINFOW {
        cb: std::mem::size_of::<STARTUPINFOW>() as u32,
        ..Default::default()
    };
    // ⚠️ 必须使用 ML_PROCESS_INFORMATION 而非标准 PROCESS_INFORMATION
    // LeCreateProcess 内部会写入 FirstCallLdrLoadDll 字段
    let mut process_info = ML_PROCESS_INFORMATION::default();

    let result = unsafe {
        le_create_process(
            &mut leb,
            game_path_w.as_ptr(),
            command_line_w.as_mut_ptr(),
            game_dir_w.as_ptr(),
            0, // dwCreationFlags: 0 = 不挂起，正常启动
            &mut startup_info,
            &mut process_info,
            ptr::null_mut(), // lpProcessAttributes
            ptr::null_mut(), // lpThreadAttributes
            ptr::null_mut(), // lpEnvironment (NULL = 继承父进程)
            ptr::null_mut(), // hToken (NULL = 不 impersonate)
        )
    };

    // LeCreateProcess 返回 NTSTATUS：0 = STATUS_SUCCESS，非 0 = 失败
    if result != 0 {
        let err = unsafe { GetLastError() };
        unsafe { FreeLibrary(hmodule) };
        die(&format!(
            "LeCreateProcess 失败: NTSTATUS=0x{:08X}, GetLastError={}",
            result as u32, err
        ));
    }

    // 8. 等待游戏退出
    //    INFINITE = 0xFFFFFFFF
    let wait_result = unsafe { WaitForSingleObject(process_info.hProcess, 0xFFFFFFFF) };
    if wait_result != 0 {
        let err = unsafe { GetLastError() };
        unsafe {
            CloseHandle(process_info.hProcess);
            CloseHandle(process_info.hThread);
            FreeLibrary(hmodule);
        }
        die(&format!(
            "WaitForSingleObject 失败: result={}, error={}",
            wait_result, err
        ));
    }

    // 9. 获取游戏退出码
    let mut exit_code: u32 = 0;
    let get_exit_result = unsafe { GetExitCodeProcess(process_info.hProcess, &mut exit_code) };
    unsafe {
        CloseHandle(process_info.hProcess);
        CloseHandle(process_info.hThread);
        FreeLibrary(hmodule);
    }

    if get_exit_result == 0 {
        let err = unsafe { GetLastError() };
        die(&format!("GetExitCodeProcess 失败: error={}", err));
    }

    // 10. 以游戏退出码退出
    //     主程序（locale.rs）通过 WaitForSingleObject 监视 jp_launcher.exe，
    //     jp_launcher 的退出码即代表游戏退出码
    unsafe { ExitProcess(exit_code) }
}

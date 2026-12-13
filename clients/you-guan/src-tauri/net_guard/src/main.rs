//! stage 0 探测程序
//!
//! 目的：在接入柚罐之前，用最小代价回答三个卡住方案的问题。
//!
//! 1. `FwpmGetAppIdFromFileName0` 对同一路径的不同写法（大小写、`.`、`..`、正斜杠、
//!    8.3 短名、junction）是否归一 —— 这决定「按 exe 路径拦截」能不能站得住。
//! 2. 打开 WFP 引擎需要什么权限，未提权时错误码是什么 —— 这决定提权时机。
//! 3. TCP 快照能拿到哪些字段 —— 这决定基础列表能不能免提权显示。
//!
//! 本程序不安装任何过滤规则，不修改系统网络配置。
//!
//! 用法：
//!   net_guard engine
//!   net_guard appid <path>
//!   net_guard variants <path>
//!   net_guard snapshot [--pid N]

use std::ffi::{c_void, OsStr};

/// 构建标识。每次改变行为就改一下，自检头部会打印它。
///
/// 有过两次教训：跑到旧二进制，然后对着旧行为分析一整轮。二进制没法自己证明
/// 自己是新的，只能靠这个字符串——看到它变了，才说明代码真的进去了。
pub const BUILD_TAG: &str = "2026-12-02 / evt-14 / 记录流式落盘+收尾等1.5s";
use std::os::windows::ffi::OsStrExt;
use std::path::Path;

mod guard;
mod record;
mod diag;
mod ipc;
mod attach;
mod selftest;

// ─── 基础类型 ────────────────────────────────────────────────────────────────

fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}


fn err_text(code: u32) -> String {
    if code == 0 {
        return "OK".into();
    }
    let sys = std::io::Error::from_raw_os_error(code as i32).to_string();
    // 5 = ERROR_ACCESS_DENIED，是最常命中的那个
    format!("0x{code:08X} ({sys})")
}

/// 当前进程是否处于提升状态（只查令牌，不碰 WFP）。
///
/// 不复用 `attach::is_admin`：那是"能否建规则"的实测，代价高，
/// 这里只是往日志里标一下提权进程到底有没有真的提上去。
unsafe fn is_admin_process() -> bool {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    let mut token = windows::Win32::Foundation::HANDLE::default();
    if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
        return false;
    }
    let mut elevation = TOKEN_ELEVATION::default();
    let mut len = 0u32;
    let ok = GetTokenInformation(
        token,
        TokenElevation,
        Some(&mut elevation as *mut _ as *mut c_void),
        std::mem::size_of::<TOKEN_ELEVATION>() as u32,
        &mut len,
    )
    .is_ok();
    let _ = CloseHandle(token);
    ok && elevation.TokenIsElevated != 0
}

// ─── WFP ────────────────────────────────────────────────────────────────────

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct FwpmDisplayData0 {
    name: *const u16,
    description: *const u16,
}

/// `FWPM_SESSION0`。字段顺序与 fwpmu.h 一致；session_key 全零表示由 WFP 自行生成。
#[repr(C)]
#[derive(Default)]
struct FwpmSession0 {
    session_key: [u8; 16],
    display_data: FwpmDisplayData0,
    flags: u32,
    txn_wait_timeout_msec: u32,
    process_id: u32,
    sid: *mut c_void,
    kernel_mode: i32,
}

#[repr(C)]
struct FwpByteBlob {
    size: u32,
    data: *mut u8,
}

#[link(name = "fwpuclnt")]
extern "system" {
    fn FwpmEngineOpen0(
        server_name: *const u16,
        authn_service: u32,
        auth_identity: *mut c_void,
        session: *const FwpmSession0,
        engine_handle: *mut isize,
    ) -> u32;

    fn FwpmEngineClose0(engine_handle: isize) -> u32;

    fn FwpmGetAppIdFromFileName0(file_name: *const u16, app_id: *mut *mut FwpByteBlob) -> u32;

    fn FwpmFreeMemory0(p: *mut *mut c_void);
}

const RPC_C_AUTHN_WINNT: u32 = 10;
/// `FWPM_SESSION_FLAG_DYNAMIC`：会话关闭即撤销其下所有 filter。
const FWPM_SESSION_FLAG_DYNAMIC: u32 = 0x0000_0001;

// ─── appId ──────────────────────────────────────────────────────────────────

struct AppId {
    hash: u64,
    size: u32,
    hex: String,
    text: String,
}

fn fnv1a(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in bytes {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

/// blob 的实际布局没有公开契约，这里不做结构体假设：
/// 只在原始字节上取摘要，并用「最长的可打印 UTF-16 串」猜出规范化后的路径。
fn extract_text(bytes: &[u8]) -> String {
    if bytes.len() < 2 {
        return String::new();
    }
    let units: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .collect();

    let mut best: &[u16] = &[];
    let mut cur_start = 0usize;
    let mut i = 0usize;
    while i < units.len() {
        let u = units[i];
        let printable = u >= 0x20 && u != 0xFFFF && u != 0xFFFE;
        if printable {
            i += 1;
            continue;
        }
        if i - cur_start > best.len() {
            best = &units[cur_start..i];
        }
        cur_start = i + 1;
        i += 1;
    }
    if units.len() - cur_start > best.len() {
        best = &units[cur_start..];
    }
    String::from_utf16_lossy(best)
}

fn app_id_of(path: &str) -> Result<AppId, String> {
    let w = wide(path);
    let mut blob: *mut FwpByteBlob = std::ptr::null_mut();
    let rc = unsafe { FwpmGetAppIdFromFileName0(w.as_ptr(), &mut blob) };
    if rc != 0 {
        return Err(err_text(rc));
    }
    if blob.is_null() {
        return Err("返回空 blob".into());
    }
    let bytes = unsafe {
        let b = &*blob;
        std::slice::from_raw_parts(b.data, b.size as usize).to_vec()
    };
    let size = unsafe { (*blob).size };
    unsafe { FwpmFreeMemory0(&mut blob as *mut _ as *mut *mut c_void) };

    let hex = bytes
        .iter()
        .take(16)
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(" ");

    Ok(AppId { hash: fnv1a(&bytes), size, hex, text: extract_text(&bytes) })
}

// ─── 进程与连接 ──────────────────────────────────────────────────────────────

#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> *mut c_void;
    fn CloseHandle(h: *mut c_void) -> i32;
    fn QueryFullProcessImageNameW(
        process: *mut c_void,
        flags: u32,
        exe_name: *mut u16,
        size: *mut u32,
    ) -> i32;
    fn GetShortPathNameW(long_path: *const u16, short_path: *mut u16, cch: u32) -> u32;
}

#[link(name = "iphlpapi")]
extern "system" {
    fn GetExtendedTcpTable(
        table: *mut c_void,
        size: *mut u32,
        order: i32,
        af: u32,
        table_class: u32,
        reserved: u32,
    ) -> u32;
}

const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
const TCP_TABLE_OWNER_PID_ALL: u32 = 5;
const AF_INET: u32 = 2;
const AF_INET6: u32 = 23;
const ERROR_INSUFFICIENT_BUFFER: u32 = 122;

fn exe_of_pid(pid: u32) -> String {
    if pid == 0 {
        return "Idle".into();
    }
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h.is_null() {
            return "<无权限读取>".into();
        }
        let mut buf = vec![0u16; 1024];
        let mut size = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut size);
        CloseHandle(h);
        if ok == 0 {
            return "<读取失败>".into();
        }
        String::from_utf16_lossy(&buf[..size as usize])
    }
}

struct Row {
    proto: &'static str,
    local: String,
    remote: String,
    state: u32,
    pid: u32,
}

fn tcp_rows() -> Result<Vec<Row>, String> {
    let mut rows = Vec::new();
    for (af, proto) in [(AF_INET, "TCP4"), (AF_INET6, "TCP6")] {
        let mut size: u32 = 0;
        unsafe {
            GetExtendedTcpTable(
                std::ptr::null_mut(),
                &mut size,
                0,
                af,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            );
        }
        if size == 0 {
            continue;
        }
        let mut buf = vec![0u8; size as usize];
        let rc = unsafe {
            GetExtendedTcpTable(
                buf.as_mut_ptr() as *mut c_void,
                &mut size,
                0,
                af,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            )
        };
        if rc == ERROR_INSUFFICIENT_BUFFER {
            buf.resize(size as usize, 0);
        } else if rc != 0 {
            return Err(err_text(rc));
        }
        let count = u32::from_ne_bytes([buf[0], buf[1], buf[2], buf[3]]) as usize;
        let mut off = 4usize;
        let row_size = if af == AF_INET { 24 } else { 56 };
        for _ in 0..count {
            if off + row_size > buf.len() {
                break;
            }
            let d = &buf[off..off + row_size];
            let u32_at = |i: usize| u32::from_ne_bytes([d[i], d[i + 1], d[i + 2], d[i + 3]]);
            let (local, remote, state, pid) = if af == AF_INET {
                let sip = u32_at(4);
                let dip = u32_at(12);
                (
                    format!("{}.{}.{}.{}:{}", sip & 0xFF, (sip >> 8) & 0xFF, (sip >> 16) & 0xFF, sip >> 24, port(u32_at(8))),
                    format!("{}.{}.{}.{}:{}", dip & 0xFF, (dip >> 8) & 0xFF, (dip >> 16) & 0xFF, dip >> 24, port(u32_at(16))),
                    u32_at(0),
                    u32_at(20),
                )
            } else {
                (ipv6(&d[0..16], u32_at(20)), ipv6(&d[24..40], u32_at(44)), u32_at(48), u32_at(52))
            };
            rows.push(Row { proto, local, remote, state, pid });
            off += row_size;
        }
    }
    Ok(rows)
}

fn port(v: u32) -> u16 {
    ((v & 0xFF) << 8 | ((v >> 8) & 0xFF)) as u16
}

fn ipv6(b: &[u8], scope: u32) -> String {
    let segs: Vec<String> = b
        .chunks_exact(2)
        .map(|c| format!("{:x}", u16::from_be_bytes([c[0], c[1]])))
        .collect();
    let suffix = if scope > 0 { format!("%{scope}") } else { String::new() };
    format!("[{}]{}", segs.join(":"), suffix)
}

fn state_name(s: u32) -> &'static str {
    match s {
        1 => "CLOSED",
        2 => "LISTEN",
        3 => "SYN_SENT",
        4 => "SYN_RCVD",
        5 => "ESTABLISHED",
        6 => "FIN_WAIT1",
        7 => "FIN_WAIT2",
        8 => "CLOSE_WAIT",
        9 => "CLOSING",
        10 => "LAST_ACK",
        11 => "TIME_WAIT",
        12 => "DELETE_TCB",
        _ => "?",
    }
}

// ─── 子命令 ──────────────────────────────────────────────────────────────────

fn cmd_engine() {
    println!("[engine] 尝试打开 WFP 引擎（动态会话）");
    let session = FwpmSession0 { flags: FWPM_SESSION_FLAG_DYNAMIC, ..Default::default() };
    let mut handle: isize = 0;
    let rc = unsafe {
        FwpmEngineOpen0(
            std::ptr::null(),
            RPC_C_AUTHN_WINNT,
            std::ptr::null_mut(),
            &session,
            &mut handle,
        )
    };
    if rc == 0 {
        println!("  结果: 成功，handle = {handle}");
        println!("  含义: 当前权限足够创建动态会话与过滤规则");
        unsafe { FwpmEngineClose0(handle) };
    } else {
        println!("  结果: 失败 {}", err_text(rc));
        if rc == 5 {
            println!("  含义: 需要管理员权限。拦截与完整观测都必须提权，不存在「免提权拦截」的路径");
        }
    }
}

fn cmd_appid(path: &str) {
    println!("[appid] {path}");
    match app_id_of(path) {
        Ok(a) => {
            println!("  blob: {} 字节", a.size);
            println!("  前16字节: {}", a.hex);
            println!("  摘要: {:016x}", a.hash);
            println!("  猜测路径: {}", if a.text.is_empty() { "<无法提取>" } else { &a.text });
        }
        Err(e) => println!("  失败: {e}"),
    }
}

fn short_path(path: &str) -> Option<String> {
    let w = wide(path);
    let mut buf = vec![0u16; 512];
    let n = unsafe { GetShortPathNameW(w.as_ptr(), buf.as_mut_ptr(), buf.len() as u32) };
    if n == 0 || n as usize > buf.len() {
        return None;
    }
    Some(String::from_utf16_lossy(&buf[..n as usize]))
}

fn cmd_variants(path: &str) {
    println!("[variants] 基准: {path}");
    let base = match app_id_of(path) {
        Ok(a) => a,
        Err(e) => {
            println!("  基准路径失败: {e}");
            return;
        }
    };
    println!("  基准 blob: {} 字节, 摘要 {:016x}", base.size, base.hash);
    println!("  基准路径: {}", base.text);
    println!();

    let p = Path::new(path);
    let mut cases: Vec<(&str, String)> = vec![
        ("原样", path.to_string()),
        ("全大写", path.to_uppercase()),
        ("正斜杠", path.replace('\\', "/")),
        ("扩展前缀 \\\\?\\", format!("\\\\?\\{path}")),
    ];
    if let (Some(parent), Some(name)) = (p.parent(), p.file_name()) {
        cases.push((
            "插入 .\\",
            format!("{}\\.\\{}", parent.display(), name.to_string_lossy()),
        ));
        // 解析后仍指向同一文件：parent\..\parent_name\file
        if let Some(parent_name) = parent.file_name() {
            cases.push((
                "插入 ..\\",
                format!(
                    "{}\\..\\{}\\{}",
                    parent.display(),
                    parent_name.to_string_lossy(),
                    name.to_string_lossy()
                ),
            ));
        }
    }
    if let Some(s) = short_path(path) {
        cases.push(("8.3 短名", s));
    }

    let mut same = 0;
    let mut diff = 0;
    println!("{:<16} {:<10} {:<18} {}", "写法", "blob", "摘要", "结论");
    for (label, candidate) in &cases {
        match app_id_of(candidate) {
            Ok(a) if a.hash == base.hash => {
                same += 1;
                println!("{label:<16} {:<10} {:016x} 归一（同上）", a.size, a.hash);
            }
            Ok(a) => {
                diff += 1;
                println!("{label:<16} {:<10} {:016x} 不同 blob", a.size, a.hash);
                println!("    解析为: {}", if a.text.is_empty() { "<无法提取>" } else { &a.text });
            }
            Err(e) => {
                diff += 1;
                println!("{label:<16} -          -                  失败: {e}");
            }
        }
    }
    println!();
    println!("归一 {same} 项 / 不同或失败 {diff} 项");
    if diff > 0 {
        println!("含义: 存在不同写法产生不同 appId 的情况，按路径匹配时必须先规范化，否则规则会漏");
    } else {
        println!("含义: 这些写法都被归一为同一个 appId，规则按路径匹配在这一维度上是可靠的");
    }
}

fn cmd_snapshot(args: &[String]) {
    let only_pid = args
        .iter()
        .position(|a| a == "--pid")
        .and_then(|i| args.get(i + 1))
        .and_then(|v| v.parse::<u32>().ok());

    match tcp_rows() {
        Ok(rows) => {
            let shown: Vec<&Row> = rows
                .iter()
                .filter(|r| only_pid.map_or(true, |p| r.pid == p))
                .collect();
            let remote_shown = shown.iter().filter(|r| !r.remote.ends_with(":0")).count();
            println!(
                "[snapshot] 共 {} 条，有远端地址 {} 条{}",
                shown.len(),
                remote_shown,
                only_pid.map_or(String::new(), |p| format!("（仅 pid {p}）"))
            );
            println!();
            println!("{:<6} {:<30} {:<30} {:<12} {:<8} {}", "协议", "本地", "远端", "状态", "PID", "进程");
            for r in shown.iter().filter(|r| !r.remote.ends_with(":0")).take(40) {
                println!(
                    "{:<6} {:<30} {:<30} {:<12} {:<8} {}",
                    r.proto,
                    r.local,
                    r.remote,
                    state_name(r.state),
                    r.pid,
                    exe_of_pid(r.pid)
                );
            }
        }
        Err(e) => println!("[snapshot] 失败: {e}"),
    }
}

fn usage() {
    println!("net_guard — stage 0 探测程序（构建 {}）", BUILD_TAG);
    println!();
    println!("  net_guard engine            尝试打开 WFP 引擎，看权限边界");
    println!("  net_guard appid <path>      打印路径对应的 appId blob 摘要");
    println!("  net_guard variants <path>   多种路径写法归一性对比");
    println!("  net_guard snapshot [--pid N]  列出 TCP 连接与归属进程");
    println!("  net_guard probe             受控连接自检（回环 / 公网 / 直连 IP）");
    println!("  net_guard evtest [--rule-session dynamic|ordinary] [--target <exe>]   对照诊断（需管理员）");
    println!("  net_guard selftest          阶段 0 全量自检，输出 PASS/FAIL 表");
    println!("  net_guard dns               ETW 实时会话的权限探测");
    println!("  net_guard connect <host> <port>   受控目标：尝试一次 TCP 连接");
    println!("  net_guard guard [--rule-session ordinary] -- <exe> [args]   建规则并启动子进程（需提权）");
    println!("  net_guard attach --exe <path> --ready <f> --out <dir> [--elevate]   启动前拦截（正式链路用）");
    println!("  net_guard serve --token T --allow DIR [--dry-run]   辅助进程 IPC 服务端");
    println!("  net_guard ctl --token T block <exe> <sessionId>     客户端");
}

/// 往 `--log` 指定的文件补一行启动痕迹。
///
/// 不依赖子命令是否合法：提权回来的进程如果参数解析错，会走「未知子命令」
/// 直接 exit(2)，那时 `run_attach` 里的日志一行都不会有——事后只能看到
/// "进程退出码 2"，完全不知道它收到了什么。有没有这一行，就能区分
/// 「进程根本没起来」和「起来了但参数不对」。
fn trace(args: &[String], tag: &str) {
    let p = match args.iter().position(|a| a == "--log").and_then(|i| args.get(i + 1)) {
        Some(p) => p,
        None => return,
    };
    let mut f = match std::fs::OpenOptions::new().create(true).append(true).open(p) {
        Ok(f) => f,
        Err(_) => return,
    };
    use std::io::Write;
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let admin = if unsafe { is_admin_process() } { "admin" } else { "user" };
    let _ = writeln!(f, "{ms} {tag}[{admin}] {}", args.join(" "));
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    trace(&args, "boot");

    match args.get(1).map(|s| s.as_str()) {
        // 无参数 = 想看用法，不是错误
        None => {
            usage();
            return;
        }
        Some("engine") => cmd_engine(),
        Some("appid") => match args.get(2) {
            Some(p) => cmd_appid(p),
            None => usage(),
        },
        Some("variants") => match args.get(2) {
            Some(p) => cmd_variants(p),
            None => usage(),
        },
        Some("snapshot") => cmd_snapshot(&args[2..]),
        Some("connect") => match (args.get(2), args.get(3)) {
            (Some(h), Some(p)) => {
                let port = p.parse::<u16>().unwrap_or(443);
                std::process::exit(guard::run_connect(h, port));
            }
            _ => usage(),
        },
        Some("probe") => std::process::exit(guard::run_probe()),
        Some("attach") => std::process::exit(attach::run_attach(&args[2..])),
        Some("evtest") => std::process::exit(diag::run_evtest(&args[2..])),
        Some("selftest") => {
            let self_exe = std::env::current_exe()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|_| args[0].clone());
            let code = selftest::run_selftest(&self_exe);
            selftest::cleanup();
            std::process::exit(code);
        }
        Some("dns") => std::process::exit(guard::run_dns_probe()),
        Some("serve") => {
            let rest = &args[2..];
            let pipe = ipc::arg_value(rest, "--pipe").unwrap_or_else(|| "youguan-netguard".into());
            let token = ipc::arg_value(rest, "--token").unwrap_or_default();
            let dry = args.iter().any(|a| a == "--dry-run");
            let allow = ipc::allow_list(rest);
            std::process::exit(ipc::run_serve(&pipe, &token, allow, dry));
        }
        Some("ctl") => {
            let rest = &args[2..];
            let pipe = ipc::arg_value(rest, "--pipe").unwrap_or_else(|| "youguan-netguard".into());
            let token = ipc::arg_value(rest, "--token").unwrap_or_default();
            let mut pos: Vec<String> = Vec::new();
            let mut i = 0;
            while i < rest.len() {
                if rest[i].starts_with("--") { i += 2; continue; }
                pos.push(rest[i].clone());
                i += 1;
            }
            let verb = pos.first().cloned().unwrap_or_default();
            let arg = pos.get(1).cloned().unwrap_or_default();
            let session = pos.get(2).cloned().unwrap_or_default();
            std::process::exit(ipc::run_ctl(&pipe, &token, &verb, &arg, &session));
        }
        Some("guard") => {
            // `guard [--no-block] [--monitor] [--rule-session ordinary|dynamic] -- <exe> [args]`
            let no_block = args.iter().any(|a| a == "--no-block");
            let monitor = args.iter().any(|a| a == "--monitor");
            let mut ordinary = false;
            let mut rest: Vec<String> = Vec::new();
            let mut i = 2;
            while i < args.len() {
                let a = args[i].as_str();
                match a {
                    "--" | "--no-block" | "--monitor" => {}
                    "--rule-session" => {
                        ordinary = args.get(i + 1).map(|v| v == "ordinary").unwrap_or(false);
                        i += 1;
                    }
                    _ => rest.push(args[i].clone()),
                }
                i += 1;
            }
            match rest.split_first() {
                Some((exe, tail)) => {
                    std::process::exit(guard::run_guard(exe, tail, no_block, ordinary, monitor))
                }
                None => usage(),
            }
        }
        other => {
            // 未知子命令必须返回非零：否则帮助页会被脚本当成一次成功的测试
            trace(&args, "unknown-subcommand");
            eprintln!("未知子命令: {}", other.unwrap_or("(空)"));
            usage();
            std::process::exit(2);
        }
    }
}

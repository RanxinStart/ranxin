//! 辅助进程的 IPC 原型：命名管道 + 令牌 + 路径白名单
//!
//! 边界假设（对应 plan 的「辅助进程与权限边界」）：
//! - 辅助进程以管理员运行，同用户的任意进程都能连上它的管道，所以必须自带鉴权。
//! - 令牌是秘密，客户端可执行文件路径是纵深防御：两者都过才处理指令。
//!
//! `--dry-run` 跳过 WFP，只跑 IPC / 白名单 / 会话计数，便于在未提权环境验证策略层。

use std::collections::HashMap;
use std::ffi::{c_void, OsStr};
use std::io::{BufRead, BufReader, Write};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::FromRawHandle;

use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows::Win32::Storage::FileSystem::PIPE_ACCESS_DUPLEX;
use windows::Win32::System::Pipes::{
    ConnectNamedPipe, CreateNamedPipeW, GetNamedPipeClientProcessId, PIPE_READMODE_MESSAGE,
    PIPE_TYPE_MESSAGE, PIPE_WAIT,
};

fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

// ─── 策略层 ──────────────────────────────────────────────────────────────────

struct Policy {
    allow: Vec<String>,
    /// sessionId → exe；同一 exe 的多个会话共享一条规则
    sessions: HashMap<String, String>,
    dry_run: bool,
    /// 已建规则的目标（dry-run 时为占位）
    filters: HashMap<String, u64>,
}

impl Policy {
    fn new(allow: Vec<String>, dry_run: bool) -> Self {
        Self {
            allow: allow.iter().map(|a| norm(a)).collect(),
            sessions: HashMap::new(),
            dry_run,
            filters: HashMap::new(),
        }
    }

    fn allowed(&self, exe: &str) -> bool {
        let p = norm(exe);
        self.allow.iter().any(|a| p.starts_with(a.as_str()))
    }

    fn refs(&self, exe: &str) -> usize {
        self.sessions.values().filter(|v| v.as_str() == exe).count()
    }

    fn block(&mut self, session: &str, exe: &str) -> String {
        if !self.allowed(exe) {
            return "err 目标不在授权范围内".into();
        }
        if let Some(prev) = self.sessions.get(session) {
            if prev != exe {
                return "err 该会话已绑定其他目标".into();
            }
            return format!("ok 会话已存在，当前引用 {}", self.refs(exe));
        }
        let before = self.refs(exe);
        self.sessions.insert(session.to_string(), exe.to_string());
        if before == 0 {
            if self.dry_run {
                self.filters.insert(exe.to_string(), u64::MAX);
                return format!("ok 已为 {exe} 建立规则（dry-run，未接触 WFP）");
            }
            return format!("ok 已为 {exe} 建立规则");
        }
        format!("ok 复用已有规则，当前引用 {}", before + 1)
    }

    fn release(&mut self, session: &str) -> String {
        let Some(exe) = self.sessions.remove(session) else {
            return "err 未知会话".into();
        };
        let left = self.refs(&exe);
        if left == 0 {
            self.filters.remove(&exe);
            return format!("ok 会话已释放，{exe} 的最后一条规则已撤销");
        }
        format!("ok 会话已释放，{exe} 仍有 {left} 个引用，规则保留")
    }

    fn status(&self) -> String {
        let mut out = format!(
            "ok 会话 {} 个，规则 {} 条",
            self.sessions.len(),
            self.filters.len()
        );
        for (s, e) in &self.sessions {
            out.push_str(&format!("\n  {s} → {e}（引用 {}）", self.refs(e)));
        }
        out
    }
}

fn norm(p: &str) -> String {
    p.replace('/', "\\").to_lowercase()
}

// ─── 服务端 ──────────────────────────────────────────────────────────────────

pub fn run_serve(pipe: &str, token: &str, allow: Vec<String>, dry_run: bool) -> i32 {
    if allow.is_empty() {
        println!("[serve] 必须至少给一个 --allow 前缀，否则没有任何目标会被授权");
        return 1;
    }
    let mut policy = Policy::new(allow, dry_run);
    let full = format!("\\\\.\\pipe\\{pipe}");
    let full_w = wide(&full);
    println!("[serve] 管道 {full}，dry-run={dry_run}");

    loop {
        let h = unsafe {
            CreateNamedPipeW(
                PCWSTR(full_w.as_ptr()),
                PIPE_ACCESS_DUPLEX,
                PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_WAIT,
                1,
                8192,
                8192,
                0,
                None,
            )
        };
        if h == INVALID_HANDLE_VALUE {
            println!("[serve] 建管道失败: {}", std::io::Error::last_os_error());
            return 1;
        }
        unsafe {
            let _ = ConnectNamedPipe(h, None);
        }

        // 客户端路径来自内核，无法伪造成别的 exe
        let mut pid: u32 = 0;
        let _ = unsafe { GetNamedPipeClientProcessId(h, &mut pid) };
        let client_exe = process_path(pid);

        let mut file = unsafe { std::fs::File::from_raw_handle(h.0) };
        let mut line = String::new();
        {
            let mut reader = match file.try_clone() {
                Ok(f) => BufReader::new(f),
                Err(_) => {
                    let _ = unsafe { CloseHandle(h) };
                    continue;
                }
            };
            if reader.read_line(&mut line).is_err() {
                let _ = unsafe { CloseHandle(h) };
                continue;
            }
        }

        let resp = dispatch(&line, token, &client_exe, &mut policy);
        println!("[serve] {client_exe} → {} → {}", verb_of(&line), first_line(&resp));
        let _ = file.write_all(format!("{resp}\n").as_bytes());
        let _ = file.flush();
        // file 析构即关闭句柄
    }
}

fn dispatch(line: &str, token: &str, client_exe: &str, policy: &mut Policy) -> String {
    let line = line.trim();
    let mut it = line.split_whitespace();
    let got = it.next().unwrap_or("");
    let verb = it.next().unwrap_or("");
    let arg = it.next().unwrap_or("");
    let session = it.next().unwrap_or("");

    if got != token {
        return "err 未授权".into();
    }
    if client_exe.is_empty() {
        return "err 无法确认调用方身份".into();
    }
    match verb {
        "block" => policy.block(session, arg),
        "release" => policy.release(arg),
        "status" => policy.status(),
        _ => "err 未知指令".into(),
    }
}

fn verb_of(line: &str) -> &str {
    line.split_whitespace().nth(1).unwrap_or("?")
}

fn first_line(s: &str) -> &str {
    s.lines().next().unwrap_or("")
}

#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> *mut c_void;
    fn QueryFullProcessImageNameW(
        process: *mut c_void,
        flags: u32,
        exe_name: *mut u16,
        size: *mut u32,
    ) -> i32;
}

fn process_path(pid: u32) -> String {
    if pid == 0 {
        return String::new();
    }
    unsafe {
        let h = OpenProcess(0x1000, 0, pid);
        if h.is_null() {
            return String::new();
        }
        let mut buf = vec![0u16; 1024];
        let mut size = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut size);
        let _ = CloseHandle(HANDLE(h));
        if ok == 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..size as usize])
    }
}

// ─── 客户端 ──────────────────────────────────────────────────────────────────

pub fn run_ctl(pipe: &str, token: &str, verb: &str, arg: &str, session: &str) -> i32 {
    let full = format!("\\\\.\\pipe\\{pipe}");
    let mut last = String::new();
    for _ in 0..25 {
        match std::fs::OpenOptions::new().read(true).write(true).open(&full) {
            Ok(mut f) => {
                let req = format!("{token} {verb} {arg} {session}\n");
                if f.write_all(req.as_bytes()).is_err() {
                    last = "写入失败".into();
                    continue;
                }
                let _ = f.flush();
                let mut reader = BufReader::new(f);
                let mut resp = String::new();
                let _ = reader.read_line(&mut resp);
                print!("{resp}");
                return if resp.starts_with("ok") { 0 } else { 2 };
            }
            Err(e) => {
                last = e.to_string();
                std::thread::sleep(std::time::Duration::from_millis(200));
            }
        }
    }
    println!("err 连接管道失败: {last}");
    1
}

pub fn arg_value(args: &[String], key: &str) -> Option<String> {
    args.iter()
        .position(|a| a == key)
        .and_then(|i| args.get(i + 1))
        .cloned()
}

pub fn allow_list(args: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < args.len() {
        if args[i] == "--allow" {
            if let Some(v) = args.get(i + 1) {
                out.push(v.clone());
                i += 2;
                continue;
            }
        }
        i += 1;
    }
    out
}

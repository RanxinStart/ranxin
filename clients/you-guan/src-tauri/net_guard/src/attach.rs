//! attach 模式：给「已经在跑或即将启动的游戏」挂规则，不接管它的父进程。
//!
//! 为什么不复用 `guard`：`guard` 以自己为父进程启动游戏，而辅助进程是提权的，
//! 子进程会继承提权令牌——游戏以管理员身份运行是必须避免的。
//! 这里改成：规则按 appId 事先建好，游戏由柚罐自己启动，辅助进程只旁观与记录。
//!
//! 时序（避免首包漏拦）：
//!   1. 辅助进程先按 exe 路径建规则，写 ready 文件
//!   2. 柚罐看到 ready 才启动游戏，启动后把 PID 写进 pidfile
//!   3. 辅助进程等该 PID 结束，然后落盘、撤销
//!
//! 用法：
//!   net_guard attach --exe <game.exe> --out <dir> --ready <file> --pidfile <file> [--max-sec N] [--bind-timeout N] [--parent-pid N] [--cancel-file PATH] [--elevate]

use std::path::Path;
use std::time::{Duration, Instant};

use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0, WAIT_TIMEOUT};
use windows::Win32::NetworkManagement::WindowsFilteringPlatform::*;
use windows::Win32::System::Threading::{
    GetExitCodeProcess, OpenProcess, WaitForSingleObject, PROCESS_QUERY_LIMITED_INFORMATION,
    PROCESS_SYNCHRONIZE,
};

use crate::record::{default_dir, now_ms, Session};

const RPC_C_AUTHN_WINNT: u32 = 10;
const FWP_CONDITION_FLAG_IS_LOOPBACK: u32 = 0x0000_0001;

fn wide(s: &str) -> Vec<u16> {
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

use std::os::windows::ffi::OsStrExt;

fn err_text(code: u32) -> String {
    if code == 0 {
        return "OK".into();
    }
    format!("0x{code:08X} ({})", std::io::Error::from_raw_os_error(code as i32))
}

fn is_admin() -> bool {
    // 用 WFP 引擎能否建规则来判定，和实际要做的事一致，不需要单独查令牌
    unsafe {
        let session = FWPM_SESSION0 { flags: FWPM_SESSION_FLAG_DYNAMIC, ..Default::default() };
        let mut engine = HANDLE::default();
        let rc = FwpmEngineOpen0(PCWSTR::null(), RPC_C_AUTHN_WINNT, None, Some(&session), &mut engine);
        if rc != 0 {
            return false;
        }
        let mut app_id: *mut FWP_BYTE_BLOB = std::ptr::null_mut();
        let w = wide(r"C:\Windows\System32\notepad.exe");
        let _ = FwpmGetAppIdFromFileName0(PCWSTR(w.as_ptr()), &mut app_id);
        let mut filter: FWPM_FILTER0 = std::mem::zeroed();
        let mut name = wide("probe");
        filter.displayData.name = windows::core::PWSTR(name.as_mut_ptr());
        filter.layerKey = FWPM_LAYER_ALE_AUTH_CONNECT_V4;
        filter.action.r#type = FWP_ACTION_BLOCK;
        let mut cond: FWPM_FILTER_CONDITION0 = std::mem::zeroed();
        cond.fieldKey = FWPM_CONDITION_ALE_APP_ID;
        cond.matchType = FWP_MATCH_EQUAL;
        cond.conditionValue.r#type = FWP_BYTE_BLOB_TYPE;
        cond.conditionValue.Anonymous.byteBlob = app_id;
        filter.numFilterConditions = 1;
        filter.filterCondition = &mut cond;
        let mut id = 0u64;
        let rc = FwpmFilterAdd0(engine, &filter, None, Some(&mut id));
        let _ = FwpmEngineClose0(engine);
        rc == 0
    }
}

/// 以管理员重新拉起自己（UAC）。参数原样传递，去掉 `--elevate`。
///
/// 返回 Err 表示「提权进程没有跑起来」，带上具体原因。这件事必须能说清楚：
/// 原来的实现只返回 bool，ShellExecuteEx 一旦返回成功就当作 "已请求提权"，
/// 而 UAC 被拒、提权进程秒退（杀软拦截、缺依赖）都会落到同一个分支——
/// 宿主只能等到超时，界面显示"等待就绪超时"，真实原因被湮没。
pub fn relaunch_elevated(args: &[String]) -> Result<(), String> {
    use windows::Win32::UI::Shell::{ShellExecuteExW, SHELLEXECUTEINFOW};
    use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;

    let exe = match std::env::current_exe() {
        Ok(p) => p,
        Err(_) => return Err("取自身路径失败，无法请求提权".into()),
    };
    let exe_w = wide(&exe.to_string_lossy());
    // 工作目录必须显式给出。不提权时 CreateProcess 用调用者的 cwd，但 UAC 提权
    // 经由 AppInfo 服务执行，空 lpDirectory 会解析失败——实测退出码 0x2
    // （ERROR_FILE_NOT_FOUND），进程根本没进 main，也就不会写任何日志。
    let dir_w = exe
        .parent()
        .map(|p| wide(&p.to_string_lossy()))
        .unwrap_or_default();
    let verb = wide("runas");
    // 每个参数统一加引号：join(" ") 会让 C://Games//My Game\game.exe 这类路径被拆开，
    // 提权后的进程拿到错误参数，规则就建到了不存在的路径上（还会静默失效）。
    // 全部加引号而不是"含空格才加"——中文用户名、`&`、`(` 这些字符在不同 shell
    // 语义下都可能被解释，统一包裹能把这些分歧一次性消掉。
    let filtered: Vec<String> = args
        .iter()
        .filter(|a| a.as_str() != "--elevate")
        .map(|a| format!("\"{a}\""))
        .collect();
    let params = wide(&filtered.join(" "));

    unsafe {
        let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        info.fMask = windows::Win32::UI::Shell::SEE_MASK_NOCLOSEPROCESS;
        info.lpVerb = PCWSTR(verb.as_ptr());
        info.lpFile = PCWSTR(exe_w.as_ptr());
        info.lpParameters = PCWSTR(params.as_ptr());
        info.lpDirectory = if dir_w.is_empty() {
            PCWSTR::null()
        } else {
            PCWSTR(dir_w.as_ptr())
        };
        // 隐藏提权后辅助进程的控制台，runas 仍会请求 UAC 授权。
        info.nShow = SW_HIDE.0;
        if let Err(e) = ShellExecuteExW(&mut info) {
            return Err(format!("请求提权失败: {e}（UAC 被取消或不允许）"));
        }
        if info.hProcess.is_invalid() {
            return Err("请求提权未返回进程句柄".into());
        }

        // 观察一小段：提权进程真的在跑，才把"已请求"当成功。
        // 正常情况它会一直活到游戏结束，1.5 秒内必然还在。
        let waited = WaitForSingleObject(info.hProcess, 1500);
        if waited == WAIT_OBJECT_0 {
            let mut code: u32 = 0;
            let ok = GetExitCodeProcess(info.hProcess, &mut code);
            let _ = CloseHandle(info.hProcess);
            if ok.is_ok() && code != 0 {
                return Err(format!("提权进程立即退出（{}）", err_text(code)));
            }
            // 退出码 0：可能是建规则前就收到取消，属正常收尾，交给宿主按 ready 判断
            return Ok(());
        }
        let _ = CloseHandle(info.hProcess);
    }
    Ok(())
}


/// 按路径找**本局**的游戏进程，返回 (pid, 创建时间)。
///
/// 不能只取第一个路径匹配：同路径双开时，先开的那一局会被优先返回，
/// 结果本局的记录写进上一局、收尾也按错误进程的退出时机触发。
/// 这里用「创建时间不早于辅助进程启动时刻」排除旧实例，多个候选取最接近的那个。
fn find_pid_by_path(target: &str, since_ms: u128) -> Option<(u32, u128)> {
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::Threading::{
        GetProcessTimes, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    let want = target.replace('/', "\\").to_lowercase();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
        let mut entry = PROCESSENTRY32W::default();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut entry).is_err() {
            let _ = CloseHandle(snap);
            return None;
        }

        let mut best: Option<(u32, u128)> = None;
        loop {
            let pid = entry.th32ProcessID;
            if pid != 0 {
                if let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                    let mut buf = vec![0u16; 1024];
                    let mut len = buf.len() as u32;
                    let named = QueryFullProcessImageNameW(
                        h,
                        PROCESS_NAME_FORMAT(0),
                        windows::core::PWSTR(buf.as_mut_ptr()),
                        &mut len,
                    )
                    .is_ok();
                    let mut created = 0u128;
                    if named {
                        let mut c = FILETIME::default();
                        let mut e = FILETIME::default();
                        let mut k = FILETIME::default();
                        let mut u = FILETIME::default();
                        if GetProcessTimes(h, &mut c, &mut e, &mut k, &mut u).is_ok() {
                            created = filetime_to_unix_ms(c);
                        }
                    }
                    let _ = CloseHandle(h);

                    if named {
                        let p = String::from_utf16_lossy(&buf[..len as usize]);
                        if p.replace('/', "\\").to_lowercase() == want {
                            // 1 秒容差：进程创建与辅助进程记录启动时刻之间有调度抖动
                            if created + 1000 >= since_ms
                                && best.map_or(true, |(_, t)| created < t)
                            {
                                best = Some((pid, created));
                            }
                        }
                    }
                }
            }
            if Process32NextW(snap, &mut entry).is_err() {
                break;
            }
        }
        let _ = CloseHandle(snap);
        best
    }
}

/// FILETIME（1601 起、100ns 单位）→ Unix 毫秒。
fn filetime_to_unix_ms(ft: windows::Win32::Foundation::FILETIME) -> u128 {
    let v = (((ft.dwHighDateTime as u64) << 32) | ft.dwLowDateTime as u64) as u128;
    (v / 10_000).saturating_sub(11_644_473_600_000)
}

/// 早退时也写结束回执。
///
/// 宿主取消时在等这个文件；失败路径不写，它就会白等到超时，
/// 然后把"没有回执"报成"规则可能还在"——比实际情况更吓人。
fn end_now(path: &str, reason: &str, total: usize) {
    if path.is_empty() {
        return;
    }
    let _ = std::fs::write(path, format!("ended:{reason}:rules=0/{total}"));
}

/// 往进度日志追加一行（毫秒时间戳 + 事件）。`path` 为空时什么也不做。
fn note(path: &str, msg: &str) {
    if path.is_empty() {
        return;
    }
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
    {
        let _ = writeln!(f, "{} {}", now_ms(), msg);
    }
}

pub fn run_attach(args: &[String]) -> i32 {
    let get = |k: &str| -> Option<String> {
        args.iter().position(|a| a == k).and_then(|i| args.get(i + 1)).cloned()
    };
    let exe = match get("--exe") {
        Some(v) => v,
        None => {
            println!("[attach] 缺少 --exe");
            return 1;
        }
    };
    let out_dir = get("--out").unwrap_or_else(|| default_dir().to_string_lossy().to_string());
    let ready = get("--ready").unwrap_or_default();
    // 会话 id 由宿主生成：界面、JSONL 文件名、这局启动记录必须用同一个值
    let session_id = get("--session-id").unwrap_or_default();
    let pidfile = get("--pidfile").unwrap_or_default();
    let max_sec: u64 = get("--max-sec").and_then(|v| v.parse().ok()).unwrap_or(6 * 3600);
    // 绑定超时：规则建好不等于绑上了游戏进程。通过启动器起的游戏，实际联网的是另一个 exe，
    // 按路径匹配会落空。超时后必须让宿主知道"没绑上"，否则界面上会显示成已经拦住了。
    let bind_timeout: u64 = get("--bind-timeout").and_then(|v| v.parse().ok()).unwrap_or(60);
    // 主进程存活绑定：柚罐崩溃/被结束 → 辅助进程立即收尾撤销规则，
    // 不依赖辅助进程自己"发现"（它的监视逻辑也可能僵死）。
    let parent_pid: u32 = get("--parent-pid").and_then(|v| v.parse().ok()).unwrap_or(0);
    // 显式取消：宿主在超时、用户取消启动、会话作废时创建该文件。
    // 用文件而不是内核事件，是因为主 crate 不引入 windows crate，
    // 且与 ready / pidfile 的握手方式保持一致（都是会话目录下的文件）。
    let cancel_file = get("--cancel-file").unwrap_or_default();
    // 结束回执。取消是"宿主写文件"，写了不等于撤销了；宿主必须能确认结果。
    let end_file = get("--end-file").unwrap_or_default();
    // 进度日志。提权后的子进程没有控制台，出问题时宿主只能看到"超时"。
    // 把关键节点写进文件，失败时能直接定位停在哪一步。
    let log_file = get("--log").unwrap_or_default();
    // 仅监测：建 PERMIT 规则（不改变连通性），让连接被规则命中从而产生事件。
    let monitor = args.iter().any(|a| a == "--monitor");
    note(&log_file, "start");
    let elevate = args.iter().any(|a| a == "--elevate");

    if elevate && !is_admin() {
        println!("[attach] 需要管理员，正在请求提权");
        // 必须把子命令补回去：run_attach 收到的是 args[2..]，里面已经没有 "attach"。
        // 直接转发会让提权进程的第一个参数变成 `--exe`，走「未知子命令」exit(2)，
        // 规则一条都建不起来，而宿主只能看到"授权了但超时"。
        let mut forwarded: Vec<String> = vec!["attach".to_string()];
        forwarded.extend_from_slice(args);
        match relaunch_elevated(&forwarded) {
            Ok(()) => {
                println!("[attach] 已请求提权，原进程退出");
                note(&log_file, "elevate-ok");
                return 0;
            }
            Err(e) => {
                println!("[attach] 提权失败: {e}");
                note(&log_file, &format!("elevate-fail {e}"));
                if !ready.is_empty() {
                    let _ = std::fs::write(&ready, format!("error:elevate:{e}"));
                }
                end_now(&end_file, "elevate-failed", 0);
                return 3;
            }
        }
    }

    // UAC 期间宿主可能已超时取消。此时绝不能先建规则再撤销——那会产生一个
    // "迟到的规则"窗口，用户看到的是游戏已经开跑但网络状态莫名变化。
    if !cancel_file.is_empty() && Path::new(&cancel_file).exists() {
        println!("[attach] 启动前已收到取消指令，不建立任何规则");
        note(&log_file, "cancel-before-start");
        end_now(&end_file, "cancelled-before-start", 0);
        return 0;
    }

    unsafe {
        // 0. 先绑主进程。它已经没了就没必要建规则——否则规则建完立刻要撤，
        //    中间那段窗口正是"用户看到开了、实际没人管"的时段。
        let mut parent: Option<HANDLE> = None;
        if parent_pid != 0 {
            match OpenProcess(PROCESS_SYNCHRONIZE, false, parent_pid) {
                Ok(h) => {
                    println!("[attach] 已绑定主进程 {parent_pid}");
                    note(&log_file, "parent-ok");
                    parent = Some(h);
                }
                Err(e) => {
                    // 打不开主进程就不知道柚罐何时退出，规则可能永久残留。
                    // 这种时候不能"先建了再说"，直接失败让宿主走确认流程。
                    println!("[attach] 打开主进程 {parent_pid} 失败: {e}");
                    note(&log_file, &format!("parent-fail {e}"));
                    if !ready.is_empty() {
                        let _ = std::fs::write(&ready, "error:no-parent");
                    }
                    end_now(&end_file, "no-parent", 0);
                    return 4;
                }
            }
        }
        if let Some(h) = parent {
            if WaitForSingleObject(h, 0) == WAIT_OBJECT_0 {
                println!("[attach] 主进程已退出，不建立规则");
                let _ = CloseHandle(h);
                return 0;
            }
        }

        // 1. 动态会话 + 按 appId 建规则
        let session = FWPM_SESSION0 { flags: FWPM_SESSION_FLAG_DYNAMIC, ..Default::default() };
        let mut engine = HANDLE::default();
        let rc = FwpmEngineOpen0(PCWSTR::null(), RPC_C_AUTHN_WINNT, None, Some(&session), &mut engine);
        if rc != 0 {
            println!("[attach] 打开引擎失败 {}", err_text(rc));
            if !ready.is_empty() {
                let _ = std::fs::write(&ready, format!("error:{rc}"));
            }
            return 1;
        }

        let w = wide(&exe);
        let mut app_id: *mut FWP_BYTE_BLOB = std::ptr::null_mut();
        let rc = FwpmGetAppIdFromFileName0(PCWSTR(w.as_ptr()), &mut app_id);
        if rc != 0 {
            println!("[attach] 取 appId 失败 {}", err_text(rc));
            if !ready.is_empty() {
                let _ = std::fs::write(&ready, format!("error:{rc}"));
            }
            let _ = FwpmEngineClose0(engine);
            return 1;
        }

        let mut blocks = 0;
        let mut filter_ids: Vec<u64> = Vec::new();
        for layer in [FWPM_LAYER_ALE_AUTH_CONNECT_V4, FWPM_LAYER_ALE_AUTH_CONNECT_V6] {
            let mut c1: FWPM_FILTER_CONDITION0 = std::mem::zeroed();
            c1.fieldKey = FWPM_CONDITION_ALE_APP_ID;
            c1.matchType = FWP_MATCH_EQUAL;
            c1.conditionValue.r#type = FWP_BYTE_BLOB_TYPE;
            c1.conditionValue.Anonymous.byteBlob = app_id;

            let mut c2: FWPM_FILTER_CONDITION0 = std::mem::zeroed();
            c2.fieldKey = FWPM_CONDITION_FLAGS;
            c2.matchType = FWP_MATCH_FLAGS_NONE_SET;
            c2.conditionValue.r#type = FWP_UINT32;
            c2.conditionValue.Anonymous.uint32 = FWP_CONDITION_FLAG_IS_LOOPBACK;

            let mut conds = [c1, c2];
            let mut filter: FWPM_FILTER0 = std::mem::zeroed();
            let mut name = wide("YouGuan net activity");
            filter.displayData.name = windows::core::PWSTR(name.as_mut_ptr());
            filter.layerKey = layer;
            filter.action.r#type = if monitor { FWP_ACTION_PERMIT } else { FWP_ACTION_BLOCK };
            filter.numFilterConditions = 2;
            filter.filterCondition = conds.as_mut_ptr();

            let mut id = 0u64;
            let rc = FwpmFilterAdd0(engine, &filter, None, Some(&mut id));
            if rc == 0 {
                blocks += 1;
                filter_ids.push(id);
            } else {
                note(&log_file, &format!("filter-fail {rc}"));
            }
        }
        // 把实际拿到的 filterId 记下来：事件里的 filter 与这里对不上时，
        // 说明丢弃不是本规则做的，否则无法从日志上区分「没拦住」和「别人拦的」。
        note(&log_file, &format!("rules {blocks}/2 ids={filter_ids:?}"));

        // 读回核对：提交成功不等于规则就是我们要的那条。
        // 逐条 FwpmFilterGetById0，核对层、动作、条件数，避免"建成了但条件不对"
        // 这种只会在真机上表现为"没拦住"的偏差。
        let mut verified = 0;
        for id in &filter_ids {
            let mut got: *mut FWPM_FILTER0 = std::ptr::null_mut();
            let rc = FwpmFilterGetById0(engine, *id, &mut got);
            if rc != 0 || got.is_null() {
                println!("[attach] 读回规则 {id} 失败 {}", err_text(rc));
                continue;
            }
            let f = &*got;
            let want_action = if monitor { FWP_ACTION_PERMIT } else { FWP_ACTION_BLOCK };
            let ok = f.action.r#type == want_action
                && f.numFilterConditions == 2
                && (f.layerKey == FWPM_LAYER_ALE_AUTH_CONNECT_V4
                    || f.layerKey == FWPM_LAYER_ALE_AUTH_CONNECT_V6);
            if ok {
                verified += 1;
            } else {
                println!(
                    "[attach] 读回规则 {id} 与预期不符：action={} 条件={}",
                    f.action.r#type.0, f.numFilterConditions
                );
            }
            FwpmFreeMemory0(&mut got as *mut _ as *mut *mut core::ffi::c_void);
        }

        // 判据是 2/2，不是「至少一条」。只建到 IPv4 就报就绪，会让用户以为双栈都受限，
        // 而 IPv6 目标实际仍可出网——这种半成品比直接失败更危险。
        if blocks != 2 || verified != 2 {
            let why = if blocks == 0 { "no-permission" } else { "partial" };
            println!(
                "[attach] 规则未完整就绪（{blocks}/2，{why}）：{}",
                if blocks == 0 { "需要管理员权限" } else { "只有一层建立成功，双栈未全覆盖" }
            );
            if !ready.is_empty() {
                let _ = std::fs::write(&ready, format!("error:{why}:{blocks}"));
            }
            // 本次已建的规则要主动撤掉，不能只靠关闭会话——
            // 失败路径上留一条半成品规则，用户会看到"开了但没拦住"。
            for id in &filter_ids {
                let _ = FwpmFilterDeleteById0(engine, *id);
            }
            let _ = FwpmEngineClose0(engine);
            if let Some(h) = parent {
                let _ = CloseHandle(h);
            }
            end_now(&end_file, why, filter_ids.len());
            return 3;
        }

        // 2. 订阅事件 + 建会话
        let session_rec = Session::with_id(&session_id, &exe, &crate::guard::blob_to_string(app_id));
        // 后台解析待识别主机 → IP 表，供事件回调补主机名。
        // 不阻塞就绪：DNS 慢域名每个能拖 1-2 秒，同步做会把游戏启动一起拖住。
        let label_job = crate::record::spawn_label_resolver();
        session_rec.counts.expect(&filter_ids);
        // 事件订阅走独立普通会话：动态会话里既不能设全局选项，也收不到事件
        let ctx = &session_rec as *const Session as *const std::ffi::c_void;
        let sink = crate::guard::EventSink::open(ctx);
        let subbed = sink.is_active();

        // 流式落盘：先把会话头写出去，之后按游标补记录。
        // 游戏在跑的时候页面就能看到内容，不用等到退出。
        let mut stream = match crate::record::Stream::create(Path::new(&out_dir), &session_rec) {
            Ok(s) => Some(s),
            Err(e) => {
                note(&log_file, &format!("stream-fail {e}"));
                None
            }
        };

        println!("[attach] 规则提交 {blocks}/2，读回核对 {verified}/2，事件 {}", if subbed { "已订阅" } else { "未订阅" });

        // 3. 通知就绪
        if !ready.is_empty() {
            let _ = std::fs::write(&ready, format!("ready:{verified}/2 session:{session_id}"));
        }

        // 4. 等 pidfile，再等进程结束
        // 以"规则就绪时刻"作为本局下界：它严格早于游戏启动，
        // 又晚于任何此前就在跑的旧实例。
        let started_ms = now_ms();
        if !cancel_file.is_empty() {
            println!("[attach] 取消信号文件 {cancel_file}");
        }

        let started = Instant::now();
        let mut target: Option<HANDLE> = None;
        let mut bound_pid: Option<u32> = None;
        let mut wrote_unbound = false;
        let mut exit_reason: &'static str = "达到最长等待时间";
        let mut last_flush = Instant::now();
        while started.elapsed().as_secs() < max_sec {
            // 定期把新事件补进文件。500ms 是"页面看起来是活的"与 IO 频率的折中。
            if last_flush.elapsed().as_millis() >= 500 {
                if let Some(st) = stream.as_mut() {
                    let _ = st.flush(&session_rec);
                }
                last_flush = Instant::now();
            }
            // 停止条件优先：主进程没了或收到取消，立刻收尾，不等游戏也不等超时
            if !cancel_file.is_empty() && Path::new(&cancel_file).exists() {
                println!("[attach] 收到取消指令，提前收尾");
                exit_reason = "收到取消指令";
                break;
            }
            if let Some(h) = parent {
                if WaitForSingleObject(h, 0) == WAIT_OBJECT_0 {
                    println!("[attach] 主进程已退出，提前收尾");
                    exit_reason = "主进程已退出";
                    break;
                }
            }
            if target.is_none() {
                // 调用方给了 pidfile 就**只认它**，不回退按路径猜。
                //
                // 回退是双开串号的根源：A 局的进程已存在、B 局的 pidfile 还没写，
                // 按路径找会把 A 的 PID 当成 B 的——规则和记录就挂到了上一局。
                // 宁可在超时后明确报 unbound，也不猜。
                let pid = if !pidfile.is_empty() {
                    std::fs::read_to_string(&pidfile)
                        .ok()
                        .and_then(|t| t.trim().parse::<u32>().ok())
                        .filter(|p| *p != 0)
                } else {
                    find_pid_by_path(&exe, started_ms).map(|(p, _)| p)
                };
                if let Some(pid) = pid {
                    if let Ok(h) = OpenProcess(
                        PROCESS_SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION,
                        false,
                        pid,
                    ) {
                        target = Some(h);
                        bound_pid = Some(pid);
                        println!("[attach] 已绑定游戏进程 {pid}");
                        if !ready.is_empty() {
                            let created = find_pid_by_path(&exe, started_ms)
                                .filter(|(p, _)| *p == pid)
                                .map(|(_, t)| t)
                                .unwrap_or(0);
                            let _ = std::fs::write(
                                &ready,
                                format!("ready:{verified}/2 session:{session_id} bind:{pid}:{created}"),
                            );
                        }
                    }
                }
            }

            // 绑定超时：明确告知，不静默空等
            if target.is_none() && !wrote_unbound && started.elapsed().as_secs() >= bind_timeout {
                println!(
                    "[attach] 绑定超时（{bind_timeout}s）未找到目标进程；规则仍在，但它只覆盖 {exe}，\
                     若实际联网的是别的 exe（启动器/重定向），这一局不会被拦"
                );
                if !ready.is_empty() {
                    let _ = std::fs::write(&ready, format!("ready:{verified}/2 session:{session_id} unbound"));
                }
                wrote_unbound = true;
            }

            match target {
                Some(h) => {
                    let r = WaitForSingleObject(h, 200);
                    if r == WAIT_OBJECT_0 {
                        exit_reason = "游戏已退出";
                        break;
                    }
                    if r != WAIT_TIMEOUT {
                        exit_reason = "等待游戏进程失败";
                        break;
                    }
                }
                None => std::thread::sleep(Duration::from_millis(120)),
            }
        }

        // 5. 收尾
        println!("[attach] 结束原因: {exit_reason}");
        if let Some(h) = target {
            let _ = CloseHandle(h);
        }
        if let Some(h) = parent {
            let _ = CloseHandle(h);
        }
        // 等事件投递稳定再退订：WFP 是异步投递，游戏刚退出时最后几条还在队列里。
        // 静默窗口给到 1.5 秒：实测 500ms 不够——游戏退出和收尾几乎同时发生，
        // 最后一条 drop 常常还在路上，定得太短会把"拦到了"漏成"没有记录"。
        let _ = crate::record::wait_settle(&session_rec, 0, 5000, 1500);

        // 先退订，再关规则会话，避免收尾阶段的事件丢在关闭过程中
        sink.close();
        let _ = FwpmEngineClose0(engine);

        match bound_pid {
            Some(p) => println!("[attach] 绑定结果: 已绑定 PID {p}"),
            None => println!("[attach] 绑定结果: 未绑定到任何进程"),
        }
        let (count, dropped, dup) = session_rec.stats();
        // 解析线程此时早已结束（它只发几个 DNS 查询），join 不会等。
        let label_n = label_job.join().unwrap_or(0);
        note(&log_file, &format!("labels {label_n} hosts"));
        // 收尾时把「自己的规则 id」和「命中数」写进日志：
        // 事件里 filter 与 expected 对不上，就说明丢弃来自别的过滤器（系统默认、
        // 第三方防火墙），不是本规则没生效。不记这一行，事后没法区分。
        note(
            &log_file,
            &format!(
                "stats raw={} drops={} matched={} expected={:?}",
                session_rec.counts.get(&session_rec.counts.raw),
                session_rec.counts.get(&session_rec.counts.drops),
                session_rec.counts.get(&session_rec.counts.matched),
                session_rec.counts.expected_ids()
            ),
        );
        let written = match stream.take() {
            Some(st) => match st.finish(&session_rec) {
                Ok(p) => {
                    println!(
                        "[attach] 记录已写入 {} （{count} 条，合并重复 {dup}，丢弃 {dropped}）",
                        p.display()
                    );
                    p.to_string_lossy().to_string()
                }
                Err(e) => {
                    println!("[attach] 记录收尾失败: {e}");
                    String::new()
                }
            },
            None => match session_rec.write_jsonl(Path::new(&out_dir)) {
                Ok(p) => {
                    println!(
                        "[attach] 记录已写入 {} （{count} 条，合并重复 {dup}，丢弃 {dropped}）",
                        p.display()
                    );
                    p.to_string_lossy().to_string()
                }
                Err(e) => {
                    println!("[attach] 记录落盘失败: {e}");
                    String::new()
                }
            },
        };

        // 结束回执：写清「因为什么结束、规则撤干净了没有、记录落在哪」。
        // 宿主收到它才算这次拦截真正收尾，否则只能靠超时猜。
        if !end_file.is_empty() {
            let body = if written.is_empty() {
                format!("ended:{exit_reason}:rules=0/{}:jsonl=none", filter_ids.len())
            } else {
                format!(
                    "ended:{exit_reason}:rules=0/{}:records={count}:jsonl={written}",
                    filter_ids.len()
                )
            };
            let _ = std::fs::write(&end_file, body);
        }
        0
    }
}



#[allow(dead_code)]
fn now() -> u128 {
    now_ms()
}

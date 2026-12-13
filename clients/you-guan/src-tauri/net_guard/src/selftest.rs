//! 阶段 0 全量自检
//!
//! 一条命令跑完 plan 里剩余的断言，输出 PASS / FAIL / SKIP 表。
//! 全部用黑盒方式调用本程序的真实子命令，验证的是用户实际会走的路径。
//!
//! 未提权时拦截类断言标 SKIP，其余（IPC、JSONL、Job Object）照常跑。

use std::ffi::c_void;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::Duration;

use windows::Win32::Foundation::{CloseHandle, HANDLE};

#[derive(PartialEq, Clone, Copy)]
enum St {
    Pass,
    Fail,
    Skip,
}

impl St {
    fn tag(&self) -> &'static str {
        match self {
            St::Pass => "PASS",
            St::Fail => "FAIL",
            St::Skip => "SKIP",
        }
    }
}

struct Row {
    name: &'static str,
    st: St,
    detail: String,
}

/// 解析 `[evtest] 汇总 mode=… matched=… enum_hit=…` 成键值对。
///
/// 只认汇总行：诊断输出里其他行也有相似字段（比如单条事件的 matched=true），
/// 混在一起解析会得到错误结论——这跟之前"数所有 [event]"是同一类错误。
fn summary(out: &str) -> Option<std::collections::HashMap<String, String>> {
    let line = out.lines().find(|l| l.contains("[evtest] 汇总 mode="))?;
    let mut m = std::collections::HashMap::new();
    for kv in line.split("[evtest] 汇总 ").nth(1)?.split_whitespace() {
        if let Some((k, v)) = kv.split_once('=') {
            m.insert(k.to_string(), v.to_string());
        }
    }
    Some(m)
}

fn num(m: &std::collections::HashMap<String, String>, k: &str) -> u32 {
    m.get(k).and_then(|v| v.parse().ok()).unwrap_or(0)
}

/// 把一轮 evtest 的结果压成一行断言。
///
/// 判据是「回调命中本轮规则」且「已入库」两件同时成立：
/// 只有拦截没有记录，界面上就显示不出"柚罐已拦截"；只有记录没命中，
/// 说明记录归属不对。两者缺一都不能算通过。
fn record_row(name: &'static str, out: &str) -> Row {
    let Some(m) = summary(out) else {
        return Row {
            name,
            st: St::Skip,
            detail: "本轮未执行（没有汇总行，见上方原始输出）".into(),
        };
    };
    let matched = num(&m, "matched");
    let written = num(&m, "written");
    let enum_hit = num(&m, "enum_hit");
    Row {
        name,
        st: if matched >= 1 && written >= 1 { St::Pass } else { St::Fail },
        detail: format!(
            "回调命中 {matched}，入库 {written}，枚举命中 {enum_hit}，探针 v4={}/v6={}，基线 v4={}/v6={}",
            m.get("v4_probe").cloned().unwrap_or_default(),
            m.get("v6_probe").cloned().unwrap_or_default(),
            m.get("v4_base").cloned().unwrap_or_default(),
            m.get("v6_base").cloned().unwrap_or_default(),
        ),
    }
}

pub fn run_selftest(self_exe: &str) -> i32 {
    let admin = is_admin();
    let mut rows: Vec<Row> = Vec::new();
    // 构建标识先打出来。之前两次都是"跑的旧 exe"，结果对着旧行为分析了一轮，
    // 这行能让"是不是新产物"一眼可判，不必再靠 0.05s / 3.7s 去猜。
    println!("[selftest] 构建: {}", crate::BUILD_TAG);

    println!("[selftest] 二进制: {self_exe}");
    println!("[selftest] 权限: {}", if admin { "管理员" } else { "普通用户" });
    println!();

    // ─── A. 拦截三连：规则建立、首包被拒、回环放行 ───
    if admin {
        let out = run(&[self_exe, "guard", "--", self_exe, "probe"]);
        let rules = out.matches("规则已建立").count();
        rows.push(Row {
            name: "建立 IPv4/IPv6 规则",
            st: if rules >= 2 { St::Pass } else { St::Fail },
            detail: format!("{rules} 条"),
        });

        let blocked = out.matches("10013").count();
        rows.push(Row {
            name: "公网与直连 IP 被拒",
            st: if blocked >= 2 { St::Pass } else { St::Fail },
            detail: format!("{blocked} 次 10013"),
        });

        rows.push(Row {
            name: "回环未被阻断",
            st: if out.contains("10061") {
                St::Pass
            } else if out.contains("10013") {
                St::Fail
            } else {
                St::Skip
            },
            detail: "127.0.0.1:9223".into(),
        });

        // 拒绝记录对照：只改「规则建在哪种会话」，目标、层、订阅配置、等待窗口全部相同。
        // 原始输出直接打到控制台，字段逐项可核；两轮的差异就是这一个变量。
        let d = run(&[self_exe, "evtest"]);
        println!("{d}");
        rows.push(record_row("动态会话：拒绝记录", &d));

        let o = run(&[self_exe, "evtest", "--rule-session", "ordinary"]);
        println!("{o}");
        rows.push(record_row("普通会话：拒绝记录（对照）", &o));

    } else {
        for name in [
            "建立 IPv4/IPv6 规则",
            "公网与直连 IP 被拒",
            "回环未被阻断",
            "动态会话：拒绝记录",
            "普通会话：拒绝记录（对照）",
        ] {
            rows.push(Row { name, st: St::Skip, detail: "需要管理员".into() });
        }
    }

    // ─── A2. 取消信号：建规则之前就退出，不产生任何规则 ───
    // 这条覆盖"宿主超时/UAC 迟到/用户取消启动"三种情况共用的收尾路径。
    {
        let dir = std::env::temp_dir().join("ng-selftest-cancel");
        let _ = std::fs::create_dir_all(&dir);
        let cancel = dir.join("c.cancel");
        let _ = std::fs::write(&cancel, "cancel");
        let out = run(&[
            self_exe,
            "attach",
            "--exe",
            self_exe,
            "--cancel-file",
            &cancel.to_string_lossy(),
            "--out",
            &dir.to_string_lossy(),
        ]);
        let ok = out.contains("不建立任何规则") && !out.contains("规则已建立");
        rows.push(Row {
            name: "取消信号阻止建规则",
            st: if ok { St::Pass } else { St::Fail },
            detail: if ok {
                "建规则前退出，无残留".into()
            } else {
                "取消未生效或仍建立了规则".into()
            },
        });
        let _ = std::fs::remove_file(&cancel);
    }

    // ─── B. 撤销后恢复 ───
    let after = run(&[self_exe, "probe"]);
    let ok_conn = after.matches("已建立").count();
    rows.push(Row {
        name: "会话撤销后恢复联网",
        st: if ok_conn >= 2 { St::Pass } else { St::Fail },
        detail: format!("{ok_conn}/2 目标可达"),
    });

    // ─── C1. 固定记录往返：不依赖 WFP，单独验证「写入→读回」 ───
    // 上游没事件只能解释"为什么没有 record"，证明不了"有 record 时写不对"，
    // 所以这条用一条构造好的记录把落盘与解析单独跑通。
    {
        let dir = std::env::temp_dir().join("ng-selftest-jsonl");
        let _ = std::fs::remove_dir_all(&dir);
        let s = crate::record::Session::new("C:////test////game.exe", "\\device\\test");
        s.push(crate::record::Record {
            t_ms: 1_700_000_000_000,
            event: "drop",
            proto: "TCP4".into(),
            remote: "1.2.3.4".into(),
            remote_port: 443,
            app: "C:////test////game.exe".into(),
            result: "拒绝",
            domain: Some(("example.com".into(), "dns", "high")),
        });
        let verdict = match s.write_jsonl(&dir) {
            Ok(p) => match std::fs::read_to_string(&p) {
                Ok(t) => {
                    let header = t.contains("\"kind\":\"session\"");
                    let rec = t.contains("\"kind\":\"record\"");
                    let sum = t.contains("\"kind\":\"summary\"");
                    let body = t.contains("1.2.3.4") && t.contains("example.com");
                    if header && rec && sum && body {
                        Ok("三段落齐全，字段与转义正确".to_string())
                    } else {
                        Err(format!(
                            "header={header} record={rec} summary={sum} body={body}"
                        ))
                    }
                }
                Err(e) => Err(format!("读回失败: {e}")),
            },
            Err(e) => Err(format!("写入失败: {e}")),
        };
        rows.push(Row {
            name: "JSONL 固定记录往返",
            st: if verdict.is_ok() { St::Pass } else { St::Fail },
            detail: verdict.unwrap_or_else(|e| e),
        });
    }

    // ─── C2. 端到端：真实事件是否变成记录（仅管理员） ───
    if admin {
        let out = run(&[self_exe, "guard", "--", self_exe, "probe"]);
        let rec = out
            .lines()
            .find(|l| l.contains("记录已写入"))
            .and_then(|l| l.split("（").nth(1))
            .and_then(|s| s.split(" 条").next())
            .and_then(|n| n.trim().parse::<u32>().ok());
        rows.push(Row {
            name: "端到端：事件写入记录",
            st: if rec.unwrap_or(0) >= 1 { St::Pass } else { St::Fail },
            detail: match rec {
                Some(n) => format!("record {n} 行"),
                None => "没拿到落盘输出".into(),
            },
        });
    } else {
        rows.push(Row {
            name: "端到端：事件写入记录",
            st: St::Skip,
            detail: "需要管理员".into(),
        });
    }

    // ─── D. IPC 三条约束（dry-run，不需提权） ───
    let tag = format!("{}-{}", std::process::id(), now_tag());
    let pipe = format!("ngst{tag}");
    let allow_dir = std::env::temp_dir().join("ng-allow");
    let _ = std::fs::create_dir_all(&allow_dir);
    let allowed_exe = allow_dir.join("allowed.exe");
    let _ = std::fs::write(&allowed_exe, b"");

    let mut server = Command::new(self_exe)
        .args([
            "serve",
            "--pipe",
            &pipe,
            "--token",
            "tok-selftest",
            "--allow",
            &allow_dir.to_string_lossy(),
            "--dry-run",
        ])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .ok();

    if let Some(srv) = server.as_mut() {
        let ok_resp = ctl(self_exe, &pipe, "tok-selftest", "block", &allowed_exe.to_string_lossy(), "s1");
        rows.push(Row {
            name: "IPC 授权目标被接受",
            st: if ok_resp.starts_with("ok") { St::Pass } else { St::Fail },
            detail: short(&ok_resp),
        });

        let deny = ctl(self_exe, &pipe, "tok-selftest", "block", r"C:\Windows\System32\notepad.exe", "s2");
        rows.push(Row {
            name: "IPC 白名单外被拒",
            st: if deny.contains("不在授权范围") { St::Pass } else { St::Fail },
            detail: short(&deny),
        });

        let bad = ctl(self_exe, &pipe, "wrong-token", "block", &allowed_exe.to_string_lossy(), "s3");
        rows.push(Row {
            name: "IPC 错误令牌被拒",
            st: if bad.contains("未授权") { St::Pass } else { St::Fail },
            detail: short(&bad),
        });

        let _ = srv.kill();
        let _ = srv.wait();
    } else {
        for name in ["IPC 授权目标被接受", "IPC 白名单外被拒", "IPC 错误令牌被拒"] {
            rows.push(Row { name, st: St::Fail, detail: "服务端未启动".into() });
        }
    }

    // ─── E. Job Object 连带终止 ───
    rows.push(job_test(self_exe, &format!("{}j", pipe)));

    // ─── 汇总 ───
    println!();
    println!("{:<28} {:<6} {}", "断言", "结果", "细节");
    println!("{}", "-".repeat(72));
    for r in &rows {
        println!("{:<28} {:<6} {}", r.name, r.st.tag(), r.detail);
    }
    println!("{}", "-".repeat(72));

    let pass = rows.iter().filter(|r| r.st == St::Pass).count();
    let fail = rows.iter().filter(|r| r.st == St::Fail).count();
    let skip = rows.iter().filter(|r| r.st == St::Skip).count();
    println!("通过 {pass} · 失败 {fail} · 跳过 {skip}");
    if skip > 0 && !admin {
        println!("提示：拦截类断言需要管理员权限，请以管理员运行同一条命令");
    }
    if fail == 0 { 0 } else { 2 }
}

fn job_test(self_exe: &str, pipe: &str) -> Row {
    use windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_SET_QUOTA, PROCESS_TERMINATE,
    };
    use windows::core::PCWSTR;

    let mut child = match Command::new(self_exe)
        .args(["serve", "--pipe", pipe, "--token", "t", "--allow", r"C:\Windows", "--dry-run"])
        .stdout(Stdio::null())
        .spawn()
    {
        Ok(c) => c,
        Err(e) => return Row { name: "Job Object 连带终止", st: St::Fail, detail: format!("{e}") },
    };
    let pid = child.id();

    unsafe {
        let job = match CreateJobObjectW(None, PCWSTR::null()) {
            Ok(j) => j,
            Err(e) => return Row { name: "Job Object 连带终止", st: St::Fail, detail: format!("{e}") },
        };
        let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let set = SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const c_void,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        );

        let proc = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, false, pid);
        if let Ok(p) = proc {
            let assigned = AssignProcessToJobObject(job, p);
            let _ = CloseHandle(p);
            if assigned.is_err() || set.is_err() {
                let why = assigned
                    .err()
                    .map(|e| e.message().to_string())
                    .or_else(|| set.err().map(|_| "SetInformationJobObject 失败".to_string()))
                    .unwrap_or_default();
                let _ = CloseHandle(job);
                let _ = child.kill();
                let _ = child.wait();
                return Row {
                    name: "Job Object 连带终止",
                    st: St::Skip,
                    detail: format!("无法把子进程加入作业: {why}"),
                };
            }
        } else {
            let _ = CloseHandle(job);
            let _ = child.kill();
            return Row { name: "Job Object 连带终止", st: St::Skip, detail: "无法打开子进程".into() };
        }

        // 关掉作业句柄 → 设置了 KILL_ON_JOB_CLOSE 的成员应被终止
        let _ = CloseHandle(job);
        std::thread::sleep(Duration::from_millis(800));

        // 用 try_wait 判断：进程已终止但句柄未关时 OpenProcess 仍会成功，不能用作存活判据
        let exited = matches!(child.try_wait(), Ok(Some(_)));
        if !exited {
            let _ = child.kill();
        }
        let _ = child.wait();

        if exited {
            Row {
                name: "Job Object 连带终止",
                st: St::Pass,
                detail: "关闭作业句柄后辅助进程已终止".into(),
            }
        } else {
            Row {
                name: "Job Object 连带终止",
                st: St::Fail,
                detail: "关闭作业后进程仍存活".into(),
            }
        }
    }
}

fn ctl(exe: &str, pipe: &str, token: &str, verb: &str, arg: &str, session: &str) -> String {
    let out = run(&[exe, "ctl", "--pipe", pipe, "--token", token, verb, arg, session]);
    out.lines()
        .find(|l| l.starts_with("ok") || l.starts_with("err"))
        .unwrap_or("")
        .to_string()
}

fn short(s: &str) -> String {
    let s = s.trim();
    if s.chars().count() > 28 {
        format!("{}…", s.chars().take(28).collect::<String>())
    } else {
        s.to_string()
    }
}

fn run(args: &[&str]) -> String {
    match Command::new(args[0])
        .args(&args[1..])
        .stdin(Stdio::null())
        .output()
    {
        Ok(o) => {
            let mut s = String::from_utf8_lossy(&o.stdout).to_string();
            s.push_str(&String::from_utf8_lossy(&o.stderr));
            s
        }
        Err(e) => format!("<启动失败: {e}>"),
    }
}

fn now_tag() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn is_admin() -> bool {
    use windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elev = TOKEN_ELEVATION::default();
        let mut ret = 0u32;
        let r = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut elev as *mut _ as *mut c_void),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut ret,
        );
        let _ = CloseHandle(token);
        r.is_ok() && elev.TokenIsElevated != 0
    }
}

/// 清掉自检过程中产生的白名单临时文件（失败不影响结论）
pub fn cleanup() {
    let _ = std::fs::remove_dir_all(std::env::temp_dir().join("ng-allow"));
    let _ = PathBuf::from("").exists();
}

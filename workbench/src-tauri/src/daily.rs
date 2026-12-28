//! 正式桌面只连接本次启动或已核验身份的本机工作台 Bun 服务。
use std::{
    env,
    io::{BufRead, BufReader},
    net::TcpListener,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc, Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{AppHandle, Manager};

const CREATE_NO_WINDOW: u32 = 0x08000000;
const PORT: u16 = super::FRONTEND_PORT;

fn workbench_dir(exe: &Path) -> Option<&Path> {
    // 正式入口和 Cargo 独立产物都从自己的位置定位宿主，不依赖启动目录。
    let parent = exe.parent()?;
    let root = if parent.ends_with("src-tauri/target/release")
        || parent.ends_with("src-tauri/target/debug")
    {
        parent.ancestors().nth(3)?
    } else {
        parent
    };
    root.join("scripts/desktop.mjs").is_file().then_some(root)
}

fn installed_bun() -> Option<PathBuf> {
    // 资源管理器可能还没有终端里的 PATH，优先使用构建这个版本的 Bun。
    let recorded = option_env!("RANXIN_BUN_EXE").map(PathBuf::from);
    let path = env::var_os("PATH").unwrap_or_default();
    recorded
        .into_iter()
        .chain(env::split_paths(&path).map(|dir| dir.join("bun.exe")))
        .find(|exe| exe.is_absolute() && exe.is_file())
}

pub struct Server {
    child: Option<Child>,
    closing: Arc<AtomicBool>,
}

#[link(name = "iphlpapi")]
extern "system" {
    fn GetExtendedTcpTable(
        table: *mut u32,
        size: *mut u32,
        order: i32,
        family: u32,
        class: u32,
        reserved: u32,
    ) -> u32;
}
#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> isize;
    fn WaitForSingleObject(handle: isize, milliseconds: u32) -> u32;
    fn CloseHandle(handle: isize) -> i32;
}

// MIB_TCPTABLE_OWNER_PID: DWORD count followed by six DWORDs per IPv4 row.
fn owner_from_rows(table: &[u32], port: u16) -> Option<u32> {
    let count = *table.first()? as usize;
    let rows = table.get(1..1usize.checked_add(count.checked_mul(6)?)?)?;
    let mut owner = None;
    for row in rows.chunks_exact(6) {
        if row[0] != 2 || u16::from_be(row[2] as u16) != port {
            continue;
        }
        // Wildcard listeners are not eligible; this workbench is loopback only.
        if row[1].to_ne_bytes() == [0, 0, 0, 0] {
            return None;
        }
        if row[1].to_ne_bytes() == [127, 0, 0, 1] {
            if owner.is_some() || row[5] == 0 {
                return None;
            }
            owner = Some(row[5]);
        }
    }
    owner
}

fn listener_owner(port: u16) -> Option<u32> {
    const AF_INET: u32 = 2;
    const TCP_TABLE_OWNER_PID_LISTENER: u32 = 3;
    const ERROR_INSUFFICIENT_BUFFER: u32 = 122;
    let mut size = 0;
    unsafe {
        GetExtendedTcpTable(
            std::ptr::null_mut(),
            &mut size,
            0,
            AF_INET,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        );
    }
    // The system can add connections between the sizing and reading calls.
    for _ in 0..3 {
        if !(4..=16 * 1024 * 1024).contains(&size) {
            return None;
        }
        let mut table = vec![0u32; (size as usize + 3) / 4];
        let result = unsafe {
            GetExtendedTcpTable(
                table.as_mut_ptr(),
                &mut size,
                0,
                AF_INET,
                TCP_TABLE_OWNER_PID_LISTENER,
                0,
            )
        };
        match result {
            0 => return owner_from_rows(&table, port),
            ERROR_INSUFFICIENT_BUFFER => continue,
            _ => return None,
        }
    }
    None
}

struct ObservedProcess(isize);
impl ObservedProcess {
    fn open(pid: u32) -> Option<Self> {
        // SYNCHRONIZE only: borrowed processes are never terminated by this host.
        let handle = unsafe { OpenProcess(0x00100000, 0, pid) };
        (handle != 0).then_some(Self(handle))
    }
    fn alive(&self) -> bool {
        unsafe { WaitForSingleObject(self.0, 0) == 258 } // WAIT_TIMEOUT
    }
}
impl Drop for ObservedProcess {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0);
        }
    }
}

static VERIFIED: Mutex<Option<(u32, ObservedProcess)>> = Mutex::new(None);

// 宿主只认本机、唯一、已预检且仍存活的监听进程。不能用健康检查代替 PID 核验。
pub fn verified() -> bool {
    VERIFIED.lock().ok().is_some_and(|v| {
        v.as_ref()
            .is_some_and(|(pid, handle)| handle.alive() && listener_owner(PORT) == Some(*pid))
    })
}

fn verify(root: &Path, bun: &Path) -> Result<(u32, ObservedProcess), String> {
    let reject = || format!("端口 {PORT} 已被占用，无法确认是所选工作台。不会关闭或接管其他程序。");
    let pid = listener_owner(PORT).ok_or_else(reject)?;
    let process = ObservedProcess::open(pid).ok_or_else(reject)?;
    let result = Command::new(bun)
        .current_dir(root)
        .args(["--no-install", "--no-env-file", "scripts/desktop-reuse.mjs"])
        .arg(pid.to_string())
        .arg(bun)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .map_err(|_| reject())?;
    let expected = format!("WORKBENCH_REUSE {pid}");
    if !result.status.success()
        || String::from_utf8_lossy(&result.stdout).trim() != expected
        || !process.alive()
        || listener_owner(PORT) != Some(pid)
    {
        return Err(reject());
    }
    Ok((pid, process))
}

fn observe(
    app: AppHandle,
    root: PathBuf,
    bun: PathBuf,
    holder: (u32, ObservedProcess),
    closing: Arc<AtomicBool>,
) {
    if let Ok(mut slot) = VERIFIED.lock() {
        *slot = Some(holder);
    }
    thread::spawn(move || {
        let mut offline = false;
        while !closing.load(Ordering::Acquire) {
            if !verified() {
                if let Ok(mut slot) = VERIFIED.lock() {
                    *slot = None;
                }
                if !offline {
                    offline = true;
                    if let Some(view) = app.get_webview("main") {
                        let _=view.eval(r#"(()=>{if(document.getElementById('ranxin-offline'))return;const n=document.createElement('div');n.id='ranxin-offline';n.setAttribute('role','status');n.textContent='工作台后端已离线，窗口保留。等待本机 23600 上已验证的工作台服务…';n.style.cssText='position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#282b32;color:white;padding:8px 16px;border-radius:10px;font:13px system-ui';document.body?.append(n)})()"#);
                    }
                }
                if listener_owner(PORT).is_some() {
                    if let Ok(holder) = verify(&root, &bun) {
                        if closing.load(Ordering::Acquire) {
                            break;
                        }
                        if let Ok(mut slot) = VERIFIED.lock() {
                            *slot = Some(holder);
                        }
                        offline = false;
                        if let Some(view) = app.get_webview("main") {
                            let _ =
                                view.eval("document.getElementById('ranxin-offline')?.remove()");
                        }
                    }
                }
            }
            thread::sleep(Duration::from_millis(if offline { 1500 } else { 500 }));
        }
    });
}
impl Server {
    fn reuse(app: AppHandle, root: &Path, bun: &Path) -> Result<Self, String> {
        let holder = verify(root, bun)?;
        let closing = Arc::new(AtomicBool::new(false));
        observe(
            app,
            root.to_owned(),
            bun.to_owned(),
            holder,
            closing.clone(),
        );
        Ok(Self {
            child: None,
            closing,
        })
    }

    pub fn start(app: AppHandle) -> Result<Self, String> {
        let exe = env::current_exe().map_err(|e| e.to_string())?;
        let root = workbench_dir(&exe)
            .ok_or("未找到 scripts/desktop.mjs。请将 workbench.exe 放回工作台根目录。")?;
        let bun = installed_bun().ok_or("未找到 Bun。请检查本机 Bun 安装或重新构建桌面版。")?;
        if TcpListener::bind(("127.0.0.1", PORT)).is_err() {
            return Self::reuse(app, root, &bun);
        }

        let child = Command::new(&bun)
            .current_dir(root)
            .args([
                "--no-install",
                "--no-env-file",
                "scripts/desktop.mjs",
                "--desktop",
            ])
            .env("WORKBENCH_HOST", "127.0.0.1")
            .env("WORKBENCH_PORT", PORT.to_string())
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|err| format!("无法启动 Bun：{err}"))?;
        let closing = Arc::new(AtomicBool::new(false));
        let mut server = Self {
            child: Some(child),
            closing: closing.clone(),
        };
        let stdout = server
            .child
            .as_mut()
            .expect("owned child")
            .stdout
            .take()
            .ok_or("无法读取 Bun 的启动状态。")?;
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let mut lines = BufReader::new(stdout).lines();
            let expected = format!("WORKBENCH_READY http://127.0.0.1:{PORT}");
            match lines.next().and_then(Result::ok) {
                Some(line) if line == expected => {
                    if tx.send(Ok(())).is_err() {
                        return;
                    }
                }
                Some(line) if line.starts_with("WORKBENCH_ERROR ") => {
                    let _ = tx.send(Err(line.trim_start_matches("WORKBENCH_ERROR ").to_string()));
                    return;
                }
                _ => return,
            }
            // 持续排空 stdout；服务断线由身份守卫处理，不关闭桌面。
            for _ in lines.map_while(Result::ok) {}
        });
        rx.recv_timeout(Duration::from_secs(30)).map_err(|_| {
            format!("本机服务未能就绪。请检查 Bun、工作台依赖、前端构建和端口 {PORT}。")
        })??;
        let pid = server.child.as_ref().expect("owned child").id();
        let handle = ObservedProcess::open(pid).ok_or("无法核实工作台服务进程")?;
        if listener_owner(PORT) != Some(pid) || !handle.alive() {
            return Err("端口未由刚启动的工作台服务持有".into());
        }
        observe(app, root.to_owned(), bun, (pid, handle), closing);
        Ok(server)
    }
}

// 安装完成后才第一次导航；后续脚本、页面和 API 请求也不能落到未经核验的替代监听者。
pub fn guard_main(platform: tauri::webview::PlatformWebview) -> webview2_com::Result<()> {
    use webview2_com::{
        CoTaskMemPWSTR, Microsoft::Web::WebView2::Win32::*, WebResourceRequestedEventHandler,
    };
    unsafe {
        let web = platform.controller().CoreWebView2()?;
        let env = platform.environment();
        let mut token = 0;
        let origin = format!("http://127.0.0.1:{PORT}");
        for scheme in ["http", "ws"] {
            let filter = format!("{scheme}://127.0.0.1:{PORT}/*");
            web.AddWebResourceRequestedFilter(
                *CoTaskMemPWSTR::from(filter.as_str()).as_ref().as_pcwstr(),
                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
            )?;
        }
        web.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
                if !verified() {
                    if let Some(args) = args {
                        let res = env.CreateWebResourceResponse(
                            None,
                            503,
                            *CoTaskMemPWSTR::from("Offline").as_ref().as_pcwstr(),
                            *CoTaskMemPWSTR::from("Cache-Control: no-store")
                                .as_ref()
                                .as_pcwstr(),
                        )?;
                        args.SetResponse(&res)?;
                    }
                }
                Ok(())
            })),
            &mut token,
        )?;
        web.Navigate(*CoTaskMemPWSTR::from(origin.as_str()).as_ref().as_pcwstr())?;
    }
    Ok(())
}

impl Drop for Server {
    fn drop(&mut self) {
        self.closing.store(true, Ordering::Release);
        // 先让服务关闭自己托管的任务。兜底只回收本次创建的 Bun 子进程。
        let Some(child) = self.child.as_mut() else {
            return;
        };
        drop(child.stdin.take());
        for _ in 0..80 {
            if matches!(child.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(50));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(address: [u8; 4], port: u16, pid: u32) -> [u32; 6] {
        [
            2,
            u32::from_ne_bytes(address),
            port.to_be() as u32,
            0,
            0,
            pid,
        ]
    }

    #[test]
    fn listener_requires_unique_loopback_owner() {
        let mut table = vec![2];
        table.extend(row([127, 0, 0, 1], PORT, 42));
        table.extend(row([127, 0, 0, 1], PORT + 1, 99));
        assert_eq!(owner_from_rows(&table, PORT), Some(42));
        table[7..13].copy_from_slice(&row([0, 0, 0, 0], PORT, 99));
        assert_eq!(owner_from_rows(&table, PORT), None);
        table[7..13].copy_from_slice(&row([127, 0, 0, 1], PORT, 99));
        assert_eq!(owner_from_rows(&table, PORT), None);
        assert_eq!(owner_from_rows(&[2, 1], PORT), None);
    }
}

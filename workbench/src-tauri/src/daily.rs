//! 正式桌面使用项目内的 Bun 服务，只认本次启动的进程和它的就绪管道。
use std::{
    env,
    io::{BufRead, BufReader},
    net::TcpListener,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc,
    },
    thread,
    time::Duration,
};
use tauri::AppHandle;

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
    child: Child,
    closing: Arc<AtomicBool>,
}

impl Server {
    pub fn start(app: AppHandle) -> Result<Self, String> {
        let exe = env::current_exe().map_err(|e| e.to_string())?;
        let root = workbench_dir(&exe)
            .ok_or("未找到 scripts/desktop.mjs。请将 workbench.exe 放回工作台根目录。")?;
        let bun = installed_bun().ok_or("未找到 Bun。请检查本机 Bun 安装或重新构建桌面版。")?;
        TcpListener::bind(("127.0.0.1", PORT)).map_err(|_| {
            format!("无法使用本机端口 {PORT}。请检查工作台是否正在启动或端口是否被占用。未接管或关闭其他进程。")
        })?;

        let child = Command::new(bun)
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
            child,
            closing: closing.clone(),
        };
        let stdout = server
            .child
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
            // 本次服务异常退出时关闭有权限的主窗口，不自动连接后来占用该端口的程序。
            for _ in lines.map_while(Result::ok) {}
            if !closing.load(Ordering::Acquire) {
                app.exit(1);
            }
        });
        rx.recv_timeout(Duration::from_secs(30)).map_err(|_| {
            format!("本机服务未能就绪。请检查 Bun、工作台依赖、前端构建和端口 {PORT}。")
        })??;
        Ok(server)
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        self.closing.store(true, Ordering::Release);
        // 先让服务关闭自己托管的任务。兜底只回收本次创建的 Bun 子进程。
        drop(self.child.stdin.take());
        for _ in 0..80 {
            if matches!(self.child.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(50));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

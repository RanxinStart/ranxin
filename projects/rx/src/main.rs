mod capture;
mod store;
mod view;

use std::{
    env,
    io::{self, BufReader, Write},
    process::{self, Command, Stdio},
    time::Instant,
};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
type Args = std::iter::Skip<env::Args>;

const HELP: &str = r#"rx — preview text commands and retrieve their output by ID

  rx [--small BYTES] [--tail N] [--max-bytes N] [--no-cache] [--] COMMAND [ARGS...]
  rx shell 'SCRIPT'       PowerShell on Windows, /bin/sh on Unix
  rx show ID [--grep TEXT [-C N]] [--lines START:END] [--head N | --tail N]
             [--max-bytes N] [--all]
  rx prompt               Print the copyable Codex instructions

Defaults: up to 2048 bytes in full, otherwise the last 5 lines (max 2048 bytes).
Use --small 0 for a strict tail. Search is literal, case-sensitive, with line numbers.
Queries return up to 8192 bytes unless --all or --max-bytes is supplied.
Only use for non-interactive text commands without credentials. Logs expire in 24h."#;

fn value(args: &mut Args) -> Result<String> {
    args.next().ok_or_else(|| "missing argument".into())
}

fn number(args: &mut Args, min: usize, max: usize) -> Result<usize> {
    let n = value(args)?.parse()?;
    if !(min..=max).contains(&n) {
        return Err("numeric argument out of range".into());
    }
    Ok(n)
}

fn show(mut args: Args) -> Result<i32> {
    let id = value(&mut args)?;
    let query = view::Query::parse(args)?;
    let text = store::read(&id)?;
    let (out, clipped) = query.select(&text);
    io::stdout().lock().write_all(out.as_bytes())?;
    if clipped {
        eprintln!("[rx: clipped, use --lines START:END or --all]");
    }
    Ok(0)
}

fn shell(script: String) -> Command {
    #[cfg(windows)]
    let mut cmd = {
        let mut c = Command::new("pwsh.exe");
        c.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command"]);
        c
    };
    #[cfg(not(windows))]
    let mut cmd = {
        let mut c = Command::new("/bin/sh");
        c.arg("-c");
        c
    };
    cmd.arg(script);
    cmd
}

fn run() -> Result<i32> {
    let mut args = env::args().skip(1);
    let mut small = view::SMALL;
    let mut max = None;
    let mut tail = view::TAIL;
    let mut cache = true;
    let mut cmd = loop {
        let Some(word) = args.next() else {
            println!("{HELP}");
            return Ok(0);
        };
        match word.as_str() {
            "-h" | "--help" => {
                println!("{HELP}");
                return Ok(0);
            }
            "-V" | "--version" => {
                println!("rx {}", env!("CARGO_PKG_VERSION"));
                return Ok(0);
            }
            "prompt" => {
                print!("{}", include_str!("../PROMPT.md"));
                return Ok(0);
            }
            "show" => return show(args),
            "--small" => small = number(&mut args, 0, usize::MAX)?,
            "--max-bytes" => max = Some(number(&mut args, 1, usize::MAX)?),
            "--tail" => tail = number(&mut args, 1, usize::MAX)?,
            "--no-cache" => cache = false,
            "shell" => {
                let script = value(&mut args)?;
                if args.next().is_some() {
                    return Err("shell requires one quoted script".into());
                }
                break shell(script);
            }
            _ => {
                let name = if word == "--" {
                    value(&mut args)?
                } else if word.starts_with('-') {
                    return Err("unknown option, see rx --help".into());
                } else {
                    word
                };
                let mut cmd = Command::new(name);
                cmd.args(args);
                break cmd;
            }
        }
    };
    let (reader, writer) = io::pipe()?;
    let start = Instant::now();
    cmd.stdin(Stdio::null())
        .stdout(writer.try_clone()?)
        .stderr(writer);
    let mut child = match cmd.spawn() {
        Ok(p) => p,
        Err(e) => {
            let code = if e.kind() == io::ErrorKind::NotFound {
                127
            } else {
                126
            };
            eprintln!("[rx exit={code} id=-] cannot start command: {e}");
            return Ok(code);
        }
    };
    drop(cmd); // Drop the parent's pipe writers before reading to EOF.
    let result = capture::collect(BufReader::new(reader));
    let status = child.wait()?;
    #[cfg(unix)]
    let code = {
        use std::os::unix::process::ExitStatusExt;
        status
            .code()
            .unwrap_or_else(|| 128 + status.signal().unwrap_or(0))
    };
    #[cfg(not(unix))]
    let code = status.code().unwrap_or(1);
    let ms = start.elapsed().as_millis();
    let log = match result {
        Ok(log) => log,
        Err(e) => {
            eprintln!("[rx exit={code} id=-] capture failed: {e}");
            return Ok(code);
        }
    };
    let id = if cache {
        store::save(&log.body).unwrap_or_else(|e| {
            eprintln!("[rx: not cached: {e}]");
            "-".into()
        })
    } else {
        "-".into()
    };
    let preview = view::preview(
        &log.body,
        small,
        tail,
        max.unwrap_or(small.max(view::SMALL)),
    );
    let truncated = if preview.len() < log.body.len() || log.partial {
        "yes"
    } else {
        "no"
    };
    let partial = if log.partial { " partial=yes" } else { "" };
    {
        let mut out = io::stdout().lock();
        writeln!(
            out,
            "[rx id={id} exit={code} ms={ms} lines={} bytes={} truncated={truncated}{partial}]",
            log.lines,
            log.body.len()
        )?;
        out.write_all(preview.as_bytes())?;
    }
    Ok(code)
}

fn main() {
    let code = run().unwrap_or_else(|e| {
        if e.downcast_ref::<io::Error>()
            .is_none_or(|e| e.kind() != io::ErrorKind::BrokenPipe)
        {
            eprintln!("rx: {e}");
        }
        2
    });
    process::exit(code);
}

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
type Args = std::iter::Peekable<std::iter::Skip<env::Args>>;

const HELP: &str = r#"rx — preview text commands and retrieve their output by ID

  rx [--full | --small BYTES --tail N --max-bytes N] [--verbose] [--no-cache] [--] COMMAND [ARGS...]
  rx shell 'SCRIPT'       PowerShell on Windows, /bin/sh on Unix
  rx show ID --info       Show execution details without the log
  rx show ID [--grep TEXT [-C N]] [--lines START:END] [--head N | --tail N]
             [--max-bytes N] [--all]
  rx prompt               Print the copyable Codex instructions

Success: plain text up to 2048 bytes, otherwise the last 5 lines (max 2048 bytes).
Failures and previews: [rx:ID EXIT LINESL …]. An ellipsis means clipped, ! means partial.
--full prints all retained text. --verbose always prints the v0.1 header and requests an ID.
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
    if args.peek().map(String::as_str) == Some("--info") {
        if args.len() != 1 {
            return Err("--info must be used alone".into());
        }
        println!("{}", store::info(&id)?);
        return Ok(0);
    }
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
    let mut args = env::args().skip(1).peekable();
    let mut small = None;
    let mut max = None;
    let mut tail = None;
    let mut full = false;
    let mut verbose = false;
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
            "--full" => full = true,
            "--verbose" => verbose = true,
            "--small" => small = Some(number(&mut args, 0, usize::MAX)?),
            "--max-bytes" => max = Some(number(&mut args, 1, usize::MAX)?),
            "--tail" => tail = Some(number(&mut args, 1, usize::MAX)?),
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
    if full && (small.is_some() || tail.is_some() || max.is_some()) {
        return Err("--full cannot be combined with preview limits".into());
    }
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
            eprintln!("[rx:- {code} 0L] cannot start command: {e}");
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
            eprintln!("[rx:- {code} 0L !] capture failed: {e}");
            return Ok(code);
        }
    };
    let small = small.unwrap_or(view::SMALL);
    let preview = if full {
        log.body.as_str()
    } else {
        view::preview(
            &log.body,
            small,
            tail.unwrap_or(view::TAIL),
            max.unwrap_or(small.max(view::SMALL)),
        )
    };
    let clipped = preview.len() < log.body.len();
    // A complete success needs neither a header nor a log nobody can address.
    if !verbose && code == 0 && !clipped && !log.partial {
        io::stdout().lock().write_all(preview.as_bytes())?;
        return Ok(code);
    }
    let truncated = if clipped || log.partial { "yes" } else { "no" };
    let partial = if log.partial { " partial=yes" } else { "" };
    let details = format!(
        "exit={code} ms={ms} lines={} bytes={} truncated={truncated}{partial}",
        log.lines,
        log.body.len()
    );
    let id = if cache {
        store::save(&log.body, &details).unwrap_or_else(|e| {
            eprintln!("[rx: not cached: {e}]");
            "-".into()
        })
    } else {
        "-".into()
    };
    {
        let mut out = io::stdout().lock();
        if verbose {
            writeln!(out, "[rx id={id} {details}]")?;
        } else {
            let more = if clipped { " …" } else { "" };
            let gap = if log.partial { " !" } else { "" };
            writeln!(out, "[rx:{id} {code} {}L{more}{gap}]", log.lines)?;
        }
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

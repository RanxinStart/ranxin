use std::{
    fs,
    path::PathBuf,
    process::{Command, Output},
    sync::atomic::{AtomicUsize, Ordering},
    time::{Duration, SystemTime},
};
const BIN: &str = env!("CARGO_BIN_EXE_rx");
struct Sandbox(PathBuf);

impl Sandbox {
    fn new() -> Self {
        static INDEX: AtomicUsize = AtomicUsize::new(0);
        let path = std::env::temp_dir().join(format!(
            "rx-tests-{}-{}",
            std::process::id(),
            INDEX.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
    fn run(&self, args: &[&str]) -> Output {
        Command::new(BIN)
            .env("RX_CACHE_DIR", &self.0)
            .args(args)
            .output()
            .unwrap()
    }
    fn ok(&self, args: &[&str]) -> String {
        let s = self.run(args);
        assert!(s.status.success(), "{}", String::from_utf8_lossy(&s.stderr));
        String::from_utf8(s.stdout).unwrap()
    }
    fn seed(&self, body: &str) -> String {
        let result = self.ok(&[BIN, "--version"]);
        let id = id(&result);
        fs::write(self.0.join(format!("v1/{id}.log")), body).unwrap();
        id.into()
    }
}
impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn id(s: &str) -> &str {
    s.split_once("id=")
        .unwrap()
        .1
        .split_whitespace()
        .next()
        .unwrap()
}
fn body(s: &str) -> &str {
    s.split_once('\n').unwrap().1
}

#[test]
fn short_result_in_full_including_more_than_five_lines() {
    let d = Sandbox::new();
    let result = d.ok(&[BIN, "--help"]);
    assert!(result.contains("exit=0") && result.contains("truncated=no"));
    assert!(body(&result).lines().count() > 5);
    assert_eq!(body(&result), d.ok(&["show", id(&result), "--all"]));
}

#[test]
fn long_result_returns_five_lines_and_replays_without_rerun() {
    let d = Sandbox::new();
    let original = d.ok(&["--small", "10", BIN, "--help"]);
    assert!(original.contains("truncated=yes"));
    assert_eq!(body(&original).lines().count(), 5);
    assert_eq!(
        body(&original),
        d.ok(&["show", id(&original), "--tail", "5"])
    );
    let s = d.ok(&["--small", "0", "--tail", "2", BIN, "--help"]);
    assert_eq!(body(&s).lines().count(), 2);
    assert_ne!(id(&original), id(&s));
}

#[test]
fn grep_is_literal_and_context_does_not_duplicate() {
    let d = Sandbox::new();
    let id = d.seed("one\nerr.1\nthree\nerr.1\nfive\nerrX1\n");
    assert_eq!(
        d.ok(&["show", &id, "--grep", "err.1", "-C", "1"]),
        "1: one\n2: err.1\n3: three\n4: err.1\n5: five\n"
    );
    assert_eq!(d.ok(&["show", &id, "--grep", "none"]), "");
    assert_eq!(
        d.ok(&["show", &id, "--grep", "err", "--head", "1"]),
        "2: err.1\n"
    );
}

#[test]
fn ranges_and_unicode_byte_budget() {
    let d = Sandbox::new();
    let id = d.seed("第一行\n第二行\n第三行\n");
    assert_eq!(d.ok(&["show", &id, "--lines", "2:3"]), "第二行\n第三行\n");
    assert_eq!(d.ok(&["show", &id, "--max-bytes", "4"]), "第");
    assert_eq!(
        d.ok(&["show", &id, "--tail", "1", "--max-bytes", "5"]),
        "行\n"
    );
}

#[test]
fn shell_capture_combines_streams_preserves_failure_and_masks_before_storage() {
    let d = Sandbox::new();
    #[cfg(windows)]
    let script = "'ok'; [Console]::Error.WriteLine('oops'); 'API_KEY=dummy_fixture'; exit 37";
    #[cfg(not(windows))]
    let script = "echo ok; echo oops >&2; echo API_KEY=dummy_fixture; exit 37";
    let result = d.run(&["shell", script]);
    assert_eq!(result.status.code(), Some(37));
    let s = String::from_utf8(result.stdout).unwrap();
    assert!(s.contains("exit=37") && s.contains("ok") && s.contains("oops"));
    assert!(!s.contains("dummy_fixture"));
    let file = fs::read_to_string(d.0.join(format!("v1/{}.log", id(&s)))).unwrap();
    assert_eq!(file, body(&s));
    assert!(file.contains("removed"));
}

#[test]
fn validated_inputs_and_missing_command() {
    let d = Sandbox::new();
    for args in [
        &["show", "../../file"][..],
        &["--tail", "0", BIN],
        &["show", "123456abcdef", "--lines", "5:1"],
        &["shell", "one", "two"],
    ] {
        assert_eq!(d.run(args).status.code(), Some(2));
    }
    assert_eq!(
        d.run(&["no-such-rx-fixture-456-xyz"]).status.code(),
        Some(127)
    );
}

#[test]
fn no_cache_and_prompt_leave_no_files() {
    let d = Sandbox::new();
    let out = d.ok(&["--no-cache", BIN, "--version"]);
    assert_eq!(id(&out), "-");
    assert!(d.ok(&["prompt"]).contains("rx show"));
    assert_eq!(fs::read_dir(&d.0).unwrap().count(), 0);
}

#[test]
fn expired_results_are_not_read_and_pruning_ignores_other_files() {
    let d = Sandbox::new();
    let old = d.seed("old\n");
    let path = d.0.join(format!("v1/{old}.log"));
    let other = path.with_file_name("unrelated.log");
    fs::write(&other, "keep").unwrap();
    for p in [&path, &other] {
        fs::File::options()
            .write(true)
            .open(p)
            .unwrap()
            .set_modified(SystemTime::now() - Duration::from_secs(90_000))
            .unwrap();
    }
    assert!(!d.run(&["show", &old]).status.success());
    d.ok(&[BIN, "--version"]);
    assert!(!path.exists());
    assert!(other.exists());
}

#[test]
fn failed_cache_write_never_reexecutes_or_changes_exit() {
    let d = Sandbox::new();
    fs::write(d.0.join("v1"), "blocked").unwrap();
    let s = d.run(&[BIN, "--version"]);
    assert!(s.status.success());
    assert!(String::from_utf8_lossy(&s.stdout).contains("id=-"));
    assert!(String::from_utf8_lossy(&s.stderr).contains("not cached"));
}

# rx

English · [简体中文](README.zh-CN.md) · [Releases](https://github.com/RanxinStart/rx/releases) · [MIT](LICENSE)

**Run a command once. Read the last five lines. Search the rest by ID.**

A build finishes with “1 test failed” and the useful error is 2,000 lines above it. Give `rx` the command up front. It prints the exit code, a short preview and a local ID. You or a coding agent can then look up the error without repeating the build.

```console
$ rx --small 0 shell '1..100'
[rx id=8a29bfb902ce exit=0 ms=240 lines=100 bytes=292 truncated=yes]
96
97
98
99
100

$ rx show 8a29bfb902ce --grep "42" -C 1
41: 41
42: 42
43: 43
```

This example uses PowerShell 7 on Windows. On Linux or macOS try `rx --small 0 shell 'seq 1 100'`. Replace the sample ID with the one you receive.

## Try it

**Windows x64** — Download the ZIP and SHA-256 checksum from [Releases](https://github.com/RanxinStart/rx/releases). Verify the archive with `Get-FileHash -Algorithm SHA256`, extract it, then run `.\rx.exe --help`. The executable is unsigned. No installer or background service is required.

**Build from source** — Use Rust 1.88+ and Cargo. The project uses only the standard library.

```sh
git clone https://github.com/RanxinStart/rx.git
cd rx
cargo test --locked --offline
cargo build --release --locked --offline
```

Run `./target/release/rx` or `.\target\release\rx.exe`. The examples below assume the executable is on your PATH.

## Running a command

```sh
rx git status --short
rx cargo test
rx --small 4096 --tail 8 -- bun run build
rx --no-cache git diff --stat
```

| Setting | Default | Behavior |
| --- | --- | --- |
| `--small N` | 2048 bytes | Print short results in full. Use 0 to always take the tail. |
| `--tail N` | 5 lines | Select the last N lines of longer results. |
| `--max-bytes N` | Larger of 2048 and `--small` | Limit the preview body at a UTF-8 boundary. |
| `--no-cache` | Off | Skip disk storage. The preview is still visible. |

Put options before the program. Use `rx -- COMMAND ...` to escape reserved names. Direct execution passes arguments to the program and preserves its exit code. For pipelines and shell built-ins, pass **one trusted script** to `rx shell`. This uses `pwsh.exe` on Windows and `/bin/sh` on Unix. The shell determines the exit code.

## Reading a result

| Command | Output |
| --- | --- |
| `rx show ID` | Default preview of the saved text |
| `rx show ID --grep "failed" -C 3` | Case-sensitive literal matches with line numbers and three lines of context |
| `rx show ID --lines 11:25` | Lines 11 through 25 inclusive, counting from 1 |
| `rx show ID --head 20` | First 20 lines |
| `rx show ID --tail 50 --max-bytes 4096` | Last 50 lines within 4096 bytes |
| `rx show ID --all` | All retained text |

Selection applies the range first, then search, then head or tail. Explicit queries have an 8192-byte default limit. Use `--all` to lift it or `--max-bytes` to choose a budget. No matches produce empty output. A lookup never runs the command again.

## Using rx with a coding agent

Copy this instruction into your agent settings. `rx prompt` also prints a [Chinese version](PROMPT.md). Neither command execution nor installation changes agent settings.

> Wrap ordinary non-interactive text commands with rx. Check the exit code and preview. If the preview is incomplete, use rx show ID --grep "text" -C 3 or rx show ID --lines A:B. Request --all only when needed. Never rerun a command just to view its output. Skip rx for interactive, binary or sensitive operations.

## Limits and privacy

- Use UTF-8 text commands. Standard input is closed. Standard output and error share one pipe. Line endings are normalized. The preview header is part of stdout, so keep rx outside machine-readable pipelines.
- **Keep credentials out of commands and output.** Logs are local plaintext. Masking catches some common credential patterns but cannot guarantee removal. Use a private account directory. Read [SECURITY.md](SECURITY.md) before handling logs.
- Logs live under `~/.cache/rx/v1/` or `RX_CACHE_DIR/v1/`. Lookups expire after 24 hours. New writes prune old logs and enforce an approximate 256 MiB budget. A result with `id=-` was not cached.
- `truncated=yes` means the preview is incomplete. `partial=yes` means even the saved text is incomplete. A 32 MiB limit keeps the beginning and a rolling suffix. Lines over 1 MiB and lines containing null bytes are replaced with markers. Line numbers refer to retained text.
- A missing program returns 127, other launch failures 126 and invalid arguments or lookups 2. A failed cache write preserves the child's exit code.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and pull requests, [SECURITY.md](SECURITY.md) for private reports and [CHANGELOG.md](CHANGELOG.md) for releases. Licensed under [MIT](LICENSE).

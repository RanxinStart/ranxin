# Contributing to rx

Issues and pull requests are welcome in English or Chinese. Please use [private reporting](SECURITY.md) for vulnerabilities.

## Before opening a change

1. Check existing issues. For a new command or a change to the output format, describe the use case and include a small example first.
2. Fork the repository and branch from `main`. Keep each pull request focused on one change.
3. Use Rust 1.88 or newer. The CLI builds offline with the standard library. Discuss new dependencies before adding them.

## Verify locally

```sh
cargo fmt --check
cargo clippy --locked --offline --all-targets -- -D warnings
cargo test --locked --offline
cargo build --release --locked --offline
```

Use synthetic output and a dedicated temporary cache for tests. Never include real logs, API keys, environment dumps or identifying local paths. For an output change, test short results, truncation, UTF-8 boundaries and ID lookup. Execution changes should also cover a nonzero exit and a failing cache write.

## Pull requests

Explain the user-visible problem and the change. Include a minimal example and the checks you ran, with OS and shell where relevant. Update the English and Chinese guides together for CLI changes. Call out changes to saved data, exit codes, platform behavior or compatibility. Contributions are made under the [MIT license](LICENSE).

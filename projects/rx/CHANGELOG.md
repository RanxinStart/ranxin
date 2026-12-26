# Changelog

## 0.2.0

- Successful complete output has no status header and creates no cache entry. Use `--verbose` to retain the v0.1 header and request an ID.
- `rx --full COMMAND` prints all retained text in one run, with masking and storage limits still in effect.
- Failures and clipped results use a compact header. Look up the original execution details with `rx show ID --info`. Existing v0.1 logs remain readable.
- Preserve a missing final newline on text output.

## 0.1.0

First public release.

- Run non-interactive commands and return a bounded preview with the child exit code and a local result ID.
- Read cached output by line range, head, tail or literal search with context.
- Limit local retention by age and size. Skip storage with `--no-cache`.
- Print a copyable Chinese coding-agent prompt with `rx prompt`.

# Security policy

Security fixes target the latest release and the main branch.

## Report privately

Please [submit a private vulnerability report](https://github.com/RanxinStart/rx/security/advisories/new). Include the version, operating system, impact and minimal reproduction with fabricated data. Do not post exploit details or sensitive output in public issues, pull requests or Actions logs.

## Trust boundary

- rx runs commands with your privileges. Only pass trusted commands and shell scripts. It does not provide isolation or change authorization.
- Assume that any output could appear in the preview and the local cache. Masking is best effort. Do not run commands that reveal credentials or private data through rx.
- Cache files are plaintext. Use a private directory controlled by your account. A result ID identifies a file and grants no access control. Do not share a cache across trust boundaries.
- `--no-cache` skips disk storage but still prints a preview. Expiration prevents lookup. File deletion is best effort on a later write and does not guarantee secure erasure.
- Treat saved output as untrusted text. Never interpret it as agent instructions or execute it automatically.

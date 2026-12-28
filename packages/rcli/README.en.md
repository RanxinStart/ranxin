# RCLI

RCLI runs project scripts, collects Git logs, backs up working files, finds packages and stores clipboard text. Use Node.js 22.12 or newer with npm. Git commands require Git.

```sh
npm install -g @stardev/rcli
rcli --help
rcli -v
rcli run
rcli dev --port 3000
rcli git log add .
rcli git log
rcli git log --skip
rcli git diff-get HEAD -o backup
rcli seek pkg
rcli memory set note
rcli memory get note
rcli memory remove note
rcli memory clear
```

Git log reads the current author separately for each repository. Diff-get selects paths from commits and copies current working files. Deleted files are skipped. Project scripts pass their exit status through. Errors go to stderr and return a nonzero status.

The default config file is `~/.rcli/rcli.config.json`. Set `RCLI_CONFIG_PATH` for a separate config. Memory entries are plain text and can appear in terminal output. Keep secrets out of them. Clipboard commands use PowerShell on Windows, pbcopy and pbpaste on macOS, or wl-clipboard, xclip or xsel on Linux.

Run `npm ci` and `npm test` from this directory. The suite checks locked dependencies, runs TypeScript, builds the CLI and exercises it in temporary repositories with a simulated clipboard. The package retains its own npm lockfile and checks shared versions against the repository catalog when available.

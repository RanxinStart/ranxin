---
name: git-commit-push
description: Analyze git changes, generate a conventional commit message following project style, commit, push, and produce a structured change report. Use when the user says "提交代码", "commit and push", "推送", "按风格提交", "提交并总结", or any variation of committing changes with a summary report.
---

# Git Commit & Push with Report

Analyze working tree changes, craft a project-style commit message, commit, push, and output a structured change report.

## Instructions

### Step 1: Gather context

Run these three commands in parallel:

```bash
git status
git diff
git log --oneline -15
```

From the output, determine:
- **What changed**: which files, which subsystems, nature of change (feature/fix/refactor/docs/style)
- **Commit message style**: observe the pattern from recent `git log` (conventional commits, language, length)
- **Branch**: current branch and whether it tracks a remote

### Step 2: Classify the change

Pick exactly one type prefix from the project's conventional commit set (common set below; adapt if the project uses different ones):

| Prefix | When |
|--------|------|
| `feat` | New feature or significant capability addition |
| `fix` | Bug fix or correction |
| `refactor` | Code restructuring without behavior change |
| `style` | Formatting, whitespace, semicolons — no logic change |
| `docs` | Documentation only |
| `test` | Adding or updating tests |
| `chore` | Build, CI, dependency, tooling changes |
| `perf` | Performance improvement |

If the change spans multiple types, pick the **dominant** one. Avoid compound prefixes like `feat+fix`.

### Step 3: Draft the commit message

**Format** (single-line subject + optional body):

```
<type>: <中文简述>

<optional body: bullet points explaining WHY, not WHAT>
```

Rules:
- Subject line: `type: ` prefix + concise Chinese description, ideally ≤ 72 chars
- Body (optional): use for multi-file or architecturally significant changes; explain motivation and impact, not file-by-file narration
- Do NOT reference task IDs, issue numbers, or "added by AI" unless the project convention includes them
- Do NOT use emojis in commit messages unless the project consistently does

### Step 4: Stage and commit

```bash
git add <changed-files>
git commit -m "<subject>"          # single-line for simple changes
git commit -m "<subject>" -m "<body>"  # with body for complex changes
```

**Never stage**:
- `.env`, `*.env`, `*.env.*` (secrets)
- Files the user explicitly asked to exclude

**Never commit** with `--no-verify` unless the user explicitly requests it.

If commit fails due to a pre-commit hook, fix the issue and create a **new** commit (do not amend).

### Step 5: Push

```bash
git push
```

If the branch has no upstream, use `git push -u origin <branch>`.

If push fails (e.g., rejected), report the error to the user — do NOT force push.

### Step 6: Output the change report

After successful commit + push, output a structured summary. Use this template:

```markdown
## 变更报告

**提交**: `<short-hash>` <commit-subject>
**分支**: <branch> → <remote-branch>
**文件数**: <N> files changed, +<additions> / -<deletions>

### 核心变更

**1. <变更类别一>**
- <具体改动点>
- <具体改动点>

**2. <变更类别二>**
- <具体改动点>

### 涉及子系统/模块

| 模块 | 变更类型 | 说明 |
|------|----------|------|
| <module> | <feat/fix/refactor> | <one-line summary> |
```

Adapt the report structure to the actual changes. For small fixes, a single paragraph is fine — don't force the full template.

## Important

- **Read AGENTS.md first** if it exists in the project root — it may contain project-specific commit rules, red lines, or coding standards that override the defaults above.
- **Respect project conventions**: if recent commits use English, use English; if they use a specific prefix set, use that set. The examples above are defaults.
- **Do NOT auto-push** if the branch is `main`/`master` or if the user hasn't explicitly asked to push — ask first.
- **Diff truncation**: if `git diff` output is truncated (saved to a file), read the saved file to understand the full scope before drafting the commit message.

## Troubleshooting

| Error | Cause | Fix |
|-------|-------|-----|
| `pre-commit hook failed` | Linter/formatter rejected code | Fix the issue, `git add`, create NEW commit |
| `rejected (non-fast-forward)` | Remote has commits yours doesn't | `git pull --rebase`, resolve conflicts, retry push |
| `nothing to commit` | No staged changes | Check if files need `git add` first |
| `fatal: not a git repository` | Wrong working directory | Confirm cwd with the user |

#!/usr/bin/env python3
"""把 skills/ranxin-skill-http 与调用脚本打成 web/public 下可下载的 .skill 包。

用法：python scripts/build-http-skill.py
"""

import pathlib
import re
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / "skills" / "ranxin-skill-http"
SCRIPT = ROOT / "scripts" / "capability-call.sh"
OUTPUT = ROOT / "web" / "public" / "ranxin-skill-http.skill"

NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


def fail(message: str) -> None:
    print(message, file=sys.stderr)
    raise SystemExit(1)


def metadata(document: str) -> tuple[str, str]:
    lines = document.splitlines()
    if not lines or lines[0] != "---":
        fail("SKILL.md 缺少 YAML frontmatter")
    try:
        end = lines.index("---", 1)
    except ValueError:
        fail("SKILL.md 的 frontmatter 没有结束标记")
    name = description = ""
    for line in lines[1:end]:
        if line.startswith("name:"):
            name = line[len("name:") :].strip()
        elif line.startswith("description:"):
            description = line[len("description:") :].strip()
    if not NAME.fullmatch(name):
        fail(f"技能名只能由小写字母、数字和连字符组成：{name!r}")
    if not description:
        fail("SKILL.md 缺少 description")
    if len(description) > 1024:
        fail("description 超过 1024 字符")
    return name, description


def main() -> int:
    document = SOURCE / "SKILL.md"
    if not document.is_file() or not SCRIPT.is_file():
        fail("缺少 skills/ranxin-skill-http/SKILL.md 或 scripts/capability-call.sh")
    text = document.read_text(encoding="utf-8")
    if len(text.encode()) > 64 * 1024:
        fail("SKILL.md 超过 64 KiB")
    name, _ = metadata(text)

    # 技能包必须使用 LF：Windows 工作区的 CRLF 会让 SKILL.md 首行判定失败，
    # shell 脚本带 CRLF 更会直接无法执行。
    def lf(data: bytes) -> bytes:
        return data.replace(b"\r\n", b"\n")

    entries = {
        "SKILL.md": lf(text.encode("utf-8")),
        "scripts/capability-call.sh": lf(SCRIPT.read_bytes()),
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    # 固定时间戳，保证同样输入产出同样的字节。
    with zipfile.ZipFile(OUTPUT, "w", zipfile.ZIP_DEFLATED) as archive:
        for path, data in entries.items():
            info = zipfile.ZipInfo(path, date_time=(1980, 1, 1, 0, 0, 0))
            info.external_attr = (0o100755 if path.endswith(".sh") else 0o100644) << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, data)

    print(f"{OUTPUT.relative_to(ROOT)}  {name}  {OUTPUT.stat().st_size} 字节")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

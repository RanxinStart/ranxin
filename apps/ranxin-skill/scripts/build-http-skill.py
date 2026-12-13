#!/usr/bin/env python3
"""生成技能安装描述，供 Agent 自行安装与更新。

产物：web/public/skill/install（JSON，无扩展名，由 web 容器 nginx 以
application/json 返回）。安装和更新使用同一个地址，不再产出 .skill 包。

用法：python scripts/build-http-skill.py
"""

import hashlib
import json
import os
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / "skills" / "ranxin-skill"
SCRIPTS = ("agent-call.sh", "agent-call.ps1", "prepare-skill.py")
OUTPUT = ROOT / "web" / "public" / "skill" / "install"

SKILL_VERSION = os.environ.get("RANXIN_SKILL_VERSION", "1.5.4")
PUBLIC_BASE = os.environ.get("RANXIN_SKILL_PUBLIC_URL", "https://skill.ranxin.cc").rstrip("/")
INSTALL_URL = f"{PUBLIC_BASE}/skill/install"

NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
INSTALL_INSTRUCTIONS = [
    "识别当前 Agent 支持的 Skill 安装规范与目录。",
    "检查目标 Skill 是否已经安装。",
    "根据 files 中的路径和内容创建技能文件。",
    "如果已经安装，则在原有位置逐个更新随包文件，保留本机配置和其他未列入 files 的本地文件。",
    "验证文件完整性并报告安装结果。",
]
MAINTENANCE = """## 技能维护

当用户明确要求更新、升级或重新安装本技能时：

1. 请求 `metadata.install-url` 指定的接口。
2. 识别返回的 `skill.install` 安装描述。
3. 根据 `files` 逐个更新随包文件，保留本机配置和其他未列入 `files` 的本地文件。
4. 验证更新结果并向用户报告。
5. 结束本次维护任务，不执行常规技能流程。

日常调用无需请求安装接口。按最新规范复检已有技能时，可以从安装清单读取规则。
"""


def fail(message: str) -> None:
    print(message, file=sys.stderr)
    raise SystemExit(1)


def lf(text: str) -> str:
    return text.replace("\r\n", "\n")


def frontmatter(document: str) -> tuple[list[str], list[str]]:
    lines = document.splitlines()
    if not lines or lines[0] != "---":
        fail("SKILL.md 缺少 YAML frontmatter")
    try:
        end = lines.index("---", 1)
    except ValueError:
        fail("SKILL.md 的 frontmatter 没有结束标记")
    return lines[1:end], lines[end + 1 :]


def metadata(front: list[str]) -> tuple[str, str]:
    name = description = ""
    for line in front:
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


def render_skill(document: str, version: str, install_url: str) -> str:
    """注入 metadata 与维护指令；原始 Skill 不需要感知安装协议。"""
    front, body = frontmatter(document)
    cleaned: list[str] = []
    skipping = False
    for line in front:
        if line.startswith("metadata:"):
            skipping = True
            continue
        if skipping:
            if line.startswith((" ", "\t")):
                continue
            skipping = False
        cleaned.append(line)
    cleaned.extend(
        [
            "metadata:",
            f'  version: "{version}"',
            f'  install-url: "{install_url}"',
        ]
    )
    text = "\n".join(["---", *cleaned, "---", *body]).rstrip("\n") + "\n"
    if "## 技能维护" not in text:
        marker = "\n## 安装\n"
        section = "\n" + MAINTENANCE.rstrip("\n") + "\n"
        if marker in text:
            text = text.replace(marker, section + marker, 1)
        else:
            text = text.rstrip("\n") + "\n" + section
    return text


def safe_path(path: str) -> bool:
    if not path or path.startswith(("/", "\\")) or "\\" in path:
        return False
    if re.match(r"^[A-Za-z]:", path):
        return False
    parts = path.split("/")
    return all(part not in ("", ".", "..") for part in parts)


def main() -> int:
    document = SOURCE / "SKILL.md"
    if not document.is_file() or any(not (ROOT / "scripts" / name).is_file() for name in SCRIPTS):
        fail("缺少 SKILL.md 或运行脚本")

    source_text = lf(document.read_text(encoding="utf-8"))
    front, _ = frontmatter(source_text)
    name, description = metadata(front)

    skill = render_skill(source_text, SKILL_VERSION, INSTALL_URL)
    if len(skill.encode()) > 64 * 1024:
        fail("SKILL.md 超过 64 KiB")
    if f'install-url: "{INSTALL_URL}"' not in skill:
        fail("SKILL.md 未写入 install-url")

    files = [{"path": "SKILL.md", "content": skill, "executable": False}]
    for script_name in SCRIPTS:
        content = lf((ROOT / "scripts" / script_name).read_text(encoding="utf-8"))
        files.append({"path": f"scripts/{script_name}", "content": content, "executable": script_name.endswith(".sh")})
    for entry in files:
        entry["sha256"] = hashlib.sha256(entry["content"].encode("utf-8")).hexdigest()
        if not safe_path(entry["path"]):
            fail(f"文件路径不合法：{entry['path']}")

    manifest = {
        "type": "skill.install",
        "schemaVersion": "1.0",
        "name": name,
        "version": SKILL_VERSION,
        "description": description,
        "source": INSTALL_URL,
        "instructions": INSTALL_INSTRUCTIONS,
        "files": files,
    }
    generated = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    if sys.argv[1:] == ["--check"]:
        if not OUTPUT.is_file() or OUTPUT.read_bytes() != generated.encode("utf-8"):
            fail("安装清单与源文件不一致，请重新生成")
        print("安装清单与源文件一致")
        return 0
    if sys.argv[1:]:
        fail("仅支持 --check 参数")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(generated, encoding="utf-8", newline="\n")

    for stale in ("ranxin-skill-http.skill", "ranxin-skill.skill"):
        path = ROOT / "web" / "public" / stale
        if path.exists():
            path.unlink()

    print(f"{OUTPUT.relative_to(ROOT)}  {name}@{SKILL_VERSION}  {OUTPUT.stat().st_size} 字节")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

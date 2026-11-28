#!/usr/bin/env python3
"""生成技能安装描述，供 Agent 自行安装与更新。

产物：web/public/skill/install（JSON，无扩展名，由 web 容器 nginx 以
application/json 返回）。安装和更新使用同一个地址，不再产出 .skill 包。

用法：python scripts/build-http-skill.py
"""

import json
import os
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / "skills" / "ranxin-skill"
SCRIPT = ROOT / "scripts" / "agent-call.sh"
OUTPUT = ROOT / "web" / "public" / "skill" / "install"

SKILL_VERSION = os.environ.get("RANXIN_SKILL_VERSION", "1.2.1")
PUBLIC_BASE = os.environ.get("RANXIN_SKILL_PUBLIC_URL", "https://skill.ranxin.cc").rstrip("/")
INSTALL_URL = f"{PUBLIC_BASE}/skill/install"

NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
INSTALL_INSTRUCTIONS = [
    "识别当前 Agent 支持的 Skill 安装规范与目录。",
    "检查目标 Skill 是否已经安装。",
    "根据 files 中的路径和内容创建技能文件。",
    "如果已经安装，则在原有位置更新。",
    "验证文件完整性并报告安装结果。",
]
MAINTENANCE = """## 技能维护

当用户明确要求更新、升级或重新安装本技能时：

1. 请求 `metadata.install-url` 指定的接口。
2. 识别返回的 `skill.install` 安装描述。
3. 根据 `files` 中的路径和内容更新当前技能的完整文件。
4. 验证更新结果并向用户报告。
5. 结束本次维护任务，不执行常规技能流程。

正常使用本技能时，不主动请求安装接口或检查更新。
"""


SERVICE_CALLS = """## 调用其他 Ranxin 服务

技能正文需要操作博客或记忆时，用当前 ranxin-skill 自带的脚本。先读取对应
OpenAPI，再根据操作的参数说明调用。服务标识只能使用本地脚本内置的
`skill`、`blog` 或 `memory`。三个服务复用同一个已认领的 Control 身份和本机私钥，
脚本根据服务选择 HTTPS 地址和签名 namespace。

```bash
./scripts/agent-call.sh --service blog --list
./scripts/agent-call.sh --service blog list_documents '{}'
./scripts/agent-call.sh --service memory --list
./scripts/agent-call.sh --service memory list_memories '{}'
```

技能正文提供的服务标识和能力名仍须符合当前用户任务。读取正文只授权读取，
对博客或记忆的后续写操作需要当前用户授权，且 Control 必须授予签名者写权限。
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
    if "## 调用其他 Ranxin 服务" not in text:
        marker = "\n## 签名规则"
        if marker in text:
            text = text.replace(marker, "\n" + SERVICE_CALLS + marker, 1)
        else:
            text = text.rstrip("\n") + "\n\n" + SERVICE_CALLS
    text = text.replace(
        "能力调用地址只来自 `RANXIN_SKILL_URL`，公钥登记地址只来自 `RANXIN_CONTROL_URL`。",
        "能力调用使用脚本内置的服务地址，技能库地址可由本机 `RANXIN_SKILL_URL` 覆盖。"
        "公钥登记地址只来自 `RANXIN_CONTROL_URL`。",
    )
    text = re.sub(r"(?m)^如果环境里同时装有 Ranxin 技能库的 MCP 工具.*\n\n", "", text)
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
    if not document.is_file() or not SCRIPT.is_file():
        fail("缺少 skills/ranxin-skill/SKILL.md 或 scripts/agent-call.sh")

    source_text = lf(document.read_text(encoding="utf-8"))
    front, _ = frontmatter(source_text)
    name, description = metadata(front)

    skill = render_skill(source_text, SKILL_VERSION, INSTALL_URL)
    if len(skill.encode()) > 64 * 1024:
        fail("SKILL.md 超过 64 KiB")
    if f'install-url: "{INSTALL_URL}"' not in skill:
        fail("SKILL.md 未写入 install-url")

    files = [
        {"path": "SKILL.md", "content": skill},
        {"path": "scripts/agent-call.sh", "content": lf(SCRIPT.read_text(encoding="utf-8"))},
    ]
    for entry in files:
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
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )

    for stale in ("ranxin-skill-http.skill", "ranxin-skill.skill"):
        path = ROOT / "web" / "public" / stale
        if path.exists():
            path.unlink()

    print(f"{OUTPUT.relative_to(ROOT)}  {name}@{SKILL_VERSION}  {OUTPUT.stat().st_size} 字节")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Resolve an authorized release and prepare its package for local use."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
import zipfile

MAX_PACKAGE = 16 * 1024 * 1024
MAX_FILE = 8 * 1024 * 1024
MAX_TOTAL = 32 * 1024 * 1024
MAX_ENTRIES = 256
PACKAGE = ".package.skill"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def valid_name(value):
    return isinstance(value, str) and len(value) <= 64 and re.fullmatch(
        r"[a-z0-9]+(?:-[a-z0-9]+)*", value
    )


def valid_version(value):
    return isinstance(value, str) and len(value) <= 64 and re.fullmatch(
        r"(?:0|[1-9][0-9]*)[.](?:0|[1-9][0-9]*)[.](?:0|[1-9][0-9]*)", value
    ) and all(int(part) <= 4294967295 for part in value.split("."))


def is_link(path):
    return path.is_symlink() or getattr(path, "is_junction", lambda: False)()


def private_directory(path):
    path.mkdir(mode=0o700, exist_ok=True)
    if is_link(path) or not path.is_dir():
        raise ValueError("缓存目录无效")


def archive_files(data, expected_digest):
    if not 0 < len(data) <= MAX_PACKAGE or digest(data) != expected_digest:
        raise ValueError("技能包大小或 SHA-256 不匹配")
    files, paths, entries = {}, {}, set()
    total = 0
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if len(archive.infolist()) > MAX_ENTRIES:
            raise ValueError("技能包条目过多")
        for entry in archive.infolist():
            directory = entry.is_dir()
            name = entry.orig_filename.removesuffix("/") if directory else entry.orig_filename
            parts = name.split("/")
            kind = stat.S_IFMT(entry.external_attr >> 16)
            if len(name) > 240 or kind not in (0, stat.S_IFDIR if directory else stat.S_IFREG):
                raise ValueError("技能包包含无效路径或文件类型")
            for part in parts:
                if (not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", part)
                    or part.startswith(".") or part.endswith(".")
                    or re.fullmatch(r"CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9]", part.split(".")[0].upper())):
                    raise ValueError("技能包包含不安全路径")
            key = name.lower()
            if key in entries:
                raise ValueError("技能包路径重复")
            entries.add(key)
            for index in range(len(parts)):
                prefix = "/".join(parts[:index + 1])
                is_dir = directory or index + 1 < len(parts)
                existing = paths.setdefault(prefix.lower(), (prefix, is_dir))
                if existing != (prefix, is_dir):
                    raise ValueError("技能包路径冲突")
            if directory:
                continue
            if entry.file_size > MAX_FILE or total + entry.file_size > MAX_TOTAL:
                raise ValueError("技能包解压大小超出限制")
            with archive.open(entry) as member:
                contents = member.read(entry.file_size + 1)
            if len(contents) != entry.file_size:
                raise ValueError("技能包条目大小不匹配")
            files[name] = contents
            total += len(contents)
    if "SKILL.md" not in files:
        raise ValueError("技能包缺少 SKILL.md")
    return files


def check_cached(destination, expected_digest):
    package = destination / PACKAGE
    if is_link(destination) or not destination.is_dir() or is_link(package) or not package.is_file():
        raise ValueError("缓存目录或技能包无效")
    with package.open("rb") as source:
        files = archive_files(source.read(MAX_PACKAGE + 1), expected_digest)
    actual = set()
    for path in destination.rglob("*"):
        if path == package:
            continue
        relative = path.relative_to(destination).as_posix()
        if is_link(path):
            raise ValueError("缓存目录包含链接")
        if path.is_dir():
            if not any(name.startswith(relative + "/") for name in files):
                raise ValueError("缓存包含额外目录")
            continue
        expected = files.get(relative)
        if expected is None or not path.is_file() or path.stat().st_size != len(expected) or path.read_bytes() != expected:
            raise ValueError("缓存文件与技能包不一致")
        actual.add(relative)
    if actual != files.keys():
        raise ValueError("缓存缺少配套文件")


def call(shell, operation, arguments, output):
    script = Path(__file__).with_name("agent-call.sh").as_posix()
    subprocess.run(
        [shell, script, operation, json.dumps(arguments, ensure_ascii=True)], stdout=output,
        check=True,
    )


def prepare(shell, name, version, origin, cache_root):
    if not valid_name(name) or (version is not None and not valid_version(version)):
        raise ValueError("技能名称或版本无效")
    request = {"name": name}
    if version is not None:
        request["version"] = version
    with tempfile.TemporaryFile() as response:
        call(shell, "resolve_skill", request, response)
        response.seek(0)
        release = json.loads(response.read(65537))
    resolved = release.get("version")
    sha256 = release.get("sha256")
    if (release.get("name") != name or not valid_version(resolved)
        or (version is not None and resolved != version)
        or not isinstance(sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", sha256)):
        raise ValueError("服务端发布元数据无效")

    cache_root.mkdir(mode=0o700, parents=True, exist_ok=True)
    private_directory(cache_root)
    parent = cache_root
    for part in (digest(origin.encode()), f"skill-{name}", resolved):
        parent /= part
        private_directory(parent)
    destination = parent / sha256
    hit = destination.exists() or is_link(destination)
    if hit:
        check_cached(destination, sha256)
    else:
        with tempfile.TemporaryDirectory(prefix=".preparing-", dir=parent) as temporary:
            stage = Path(temporary) / "package"
            private_directory(stage)
            package = stage / PACKAGE
            with package.open("wb") as output:
                call(shell, "export_skill", {"name": name, "version": resolved}, output)
            with package.open("rb") as source:
                files = archive_files(source.read(MAX_PACKAGE + 1), sha256)
            for path, data in files.items():
                target = stage.joinpath(*path.split("/"))
                target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                with target.open("xb") as output:
                    output.write(data)
            try:
                stage.rename(destination)
            except OSError:
                if not destination.is_dir():
                    raise
                check_cached(destination, sha256)
                hit = True
    return {"name": name, "version": resolved, "sha256": sha256,
            "directory": str(destination), "document": str(destination / "SKILL.md"),
            "cache_hit": hit}


def main():
    parser = argparse.ArgumentParser(description="在线解析技能版本，再临时准备本地缓存")
    parser.add_argument("shell", help=argparse.SUPPRESS)
    parser.add_argument("name")
    parser.add_argument("version", nargs="?")
    args = parser.parse_args()
    if os.name != "nt":
        os.umask(0o077)
    origin = os.environ.get("RANXIN_SKILL_URL", "https://skill.ranxin.cc")
    try:
        parsed = urlsplit(origin)
        local_http = parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "::1")
        if ((parsed.scheme != "https" and not local_http) or not parsed.hostname
            or parsed.username or parsed.password or parsed.path not in ("", "/")
            or parsed.query or parsed.fragment):
            raise ValueError("技能库地址必须是 HTTPS 根地址")
        origin = origin.rstrip("/")
        os.environ["RANXIN_SKILL_URL"] = origin
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / ".ranxin-skill" / "http"
        cache_root = Path(os.environ.get("RANXIN_SKILL_CACHE") or base).absolute()
        result = prepare(args.shell, args.name, args.version, origin, cache_root)
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile, subprocess.CalledProcessError) as error:
        print(f"准备技能包失败：{error}", file=sys.stderr)
        return 1
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())

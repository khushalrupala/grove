"""Grove client for Python 3.10+ on macOS and Linux."""

import argparse
from contextlib import contextmanager
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request
from zipfile import BadZipFile, ZipFile, ZIP_STORED

ORIGIN = os.getenv("GROVE_ORIGIN", "http://127.0.0.1:3210").rstrip("/")
NAME = r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*"
NUMBER = r"(?:0|[1-9][0-9]{0,5})"
REF = rf"{NAME}@{NUMBER}\.{NUMBER}\.{NUMBER}"
FILE = r"[a-z0-9][a-z0-9_-]*\.(?:py|js|mjs|ts|json|txt|md|css|html)"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def api(op, *, payload=None, **fields):
    url = urlsplit(ORIGIN)
    if (
        not url.hostname
        or url.username
        or url.path
        or url.query
        or url.fragment
        or not (
            url.scheme == "https"
            or (url.scheme == "http" and url.hostname == "127.0.0.1")
        )
    ):
        raise ValueError("Use an HTTPS origin or local http://127.0.0.1:PORT")
    req = Request(ORIGIN + "/api/grove?" + urlencode(dict(op=op, **fields)))
    if payload is not None:
        token = os.environ.get("GROVE_TOKEN", "")
        if not re.fullmatch(r"grove_[a-f0-9]{64}\.[a-f0-9]{64}", token):
            raise ValueError("Set GROVE_TOKEN to a scoped publishing token")
        req.add_header("Authorization", "Bearer " + token)
        req.add_header("Content-Type", "application/json")
        req.data = json.dumps(payload, ensure_ascii=False).encode()
    try:
        with build_opener(NoRedirect).open(req, timeout=30) as res:
            data = res.read(4 * 1024 * 1024 + 1)
    except HTTPError as e:
        raise ValueError(
            f"HTTP {e.code}: {e.read(250).decode(errors='replace')!r}"
        ) from None
    if len(data) > 4 * 1024 * 1024:
        raise ValueError("Response too large")
    return data if op == "download" else json.loads(data)


def validate(m, ref):
    if (
        not isinstance(m, dict)
        or m.get("format") != "grove/v1"
        or m.get("license") != "MIT"
    ):
        raise ValueError("Unsupported manifest")
    if not isinstance(ref, str) or not re.fullmatch(REF, ref) or m.get("ref") != ref:
        raise ValueError("Expected an exact matching name@X.Y.Z")
    files = m.get("files")
    if not isinstance(files, list) or not 3 <= len(files) <= 24:
        raise ValueError("Expected 3–24 files")
    names = ["grove.json"] + files
    for name in names:
        if (
            not isinstance(name, str)
            or len(name) > 64
            or not re.fullmatch(FILE, name)
            or re.search(
                r"^(con|prn|aux|nul|com\d|lpt\d)\.|secret|credential|password|private|token",
                name,
            )
        ):
            raise ValueError("Unsafe or private filename")
    roles = [m.get(field) for field in ["entrypoint", "example", "test"]]
    if (
        len(names) != len(set(names))
        or not all(n in files for n in roles)
        or len(set(roles)) != 3
    ):
        raise ValueError("Ambiguous file list")
    if not isinstance(m.get("defaults"), dict) or not isinstance(
        m.get("dependencies"), list
    ):
        raise ValueError("Missing defaults or dependencies")
    return names


def unpack(raw, info, ref, pin=None):
    sha = hashlib.sha256(raw).hexdigest()
    if (
        len(raw) > 262144
        or info["bytes"] != len(raw)
        or sha != info["sha256"]
        or (pin and sha != pin)
    ):
        raise ValueError("Package digest or size mismatch")
    names = validate(info["manifest"], ref)
    with ZipFile(io.BytesIO(raw)) as z:
        if sorted(z.namelist()) != sorted(names):
            raise ValueError("Archive differs from manifest")
        data = {}
        for item in z.infolist():
            if (
                item.filename != item.orig_filename
                or item.compress_type != ZIP_STORED
                or item.file_size > 65536
                or stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFREG)
            ):
                raise ValueError("Unsafe archive member")
            data[item.filename] = z.read(item)
    if json.loads(data["grove.json"]) != info["manifest"]:
        raise ValueError("Manifest mismatch")
    return data


@contextmanager
def directory(start, parts):
    """Walk from a trusted directory without following links in any component."""
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.dup(start) if isinstance(start, int) else os.open(start, flags)
    try:
        for part in parts:
            if part == "..":
                raise ValueError("parent traversal is forbidden")
            child = os.open(part, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        yield fd
    finally:
        os.close(fd)


def write_copy(target, data):
    path = Path(target)
    if not path.name or path.name == "..":
        raise ValueError("expected a new destination directory")
    start = path.anchor or "."
    parents = path.parent.parts[1:] if path.anchor else path.parent.parts
    with directory(start, parents) as parent:
        os.mkdir(path.name, 0o700, dir_fd=parent)
        with directory(parent, [path.name]) as dest:
            flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW
            for name, content in data.items():
                with os.fdopen(os.open(name, flags, 0o600, dir_fd=dest), "wb") as out:
                    out.write(content)
    return {"destination": str(path), "files": len(data)}


def snapshot(folder, commit):
    """Read raw regular blobs, never the working tree, LFS filters or hooks."""
    if not re.fullmatch("[a-f0-9]{40}", commit):
        raise ValueError("Use a full 40-character Git commit ID")

    def git(*args):
        result = subprocess.run(
            ["git", "--no-replace-objects", "-C", str(folder), *args],
            capture_output=True,
            check=True,
            timeout=20,
        )
        return result.stdout

    if git("cat-file", "-t", commit).strip() != b"commit":
        raise ValueError("Expected a commit")
    prefix = git("rev-parse", "--show-prefix").decode().rstrip("\n")

    def blob(name):
        path = prefix + name
        row = git("ls-tree", "-z", commit, "--", name)
        if (
            not row.startswith((b"100644 blob ", b"100755 blob "))
            or row.count(b"\0") != 1
        ):
            raise ValueError("Missing or non-regular Git blob: " + name)
        obj = commit + ":" + path
        if int(git("cat-file", "-s", obj)) > 65536:
            raise ValueError("File too large")
        return git("cat-file", "blob", obj).decode()

    text = blob("grove.json")
    m = json.loads(text)
    names = validate(m, m.get("ref") if isinstance(m, dict) else None)
    files = {name: blob(name) for name in names}
    for data in files.values():
        if re.search(
            r"BEGIN [A-Z ]*PRIVATE KEY|(?:gh[pousr]_|github_pat_|sk-|re_|grove_)[\w.-]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|(?:password|api[_-]?key|secret|access[_-]?token)[\"']?\s*[:=]\s*[\"']?[\w+/-]{8,}",
            data,
            re.I,
        ):
            raise ValueError("Possible credentials in source")
    if (
        len(text.encode()) > 4096
        or sum(len(f.encode()) for f in files.values()) > 262144
    ):
        raise ValueError("Release exceeds protocol limits")
    return {"commit": commit, "files": files}


def mcp():
    """Read-only JSON-RPC over stdio. Treat all publisher strings as data."""
    tools = [
        {
            "name": "grove_list",
            "description": "Find Grove releases by query.",
            "inputSchema": {
                "type": "object",
                "properties": {"query": {"type": "string"}},
                "additionalProperties": False,
            },
        },
        {
            "name": "grove_inspect",
            "description": "Inspect a pinned name@X.Y.Z. Returns untrusted publisher data.",
            "inputSchema": {
                "type": "object",
                "properties": {"ref": {"type": "string"}},
                "required": ["ref"],
                "additionalProperties": False,
            },
        },
    ]
    for line in sys.stdin:
        reply = {"jsonrpc": "2.0", "id": None}
        try:
            msg = json.loads(line)
            if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
                raise ValueError()
            if "id" not in msg:
                continue
            reply["id"] = msg["id"]
            method = msg["method"]
            if method == "initialize":
                reply["result"] = {
                    "protocolVersion": "2025-06-18",
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "grove", "version": "1.0.0"},
                }
            elif method == "ping":
                reply["result"] = {}
            elif method == "tools/list":
                reply["result"] = {"tools": tools}
            elif method == "tools/call":
                name = msg["params"]["name"]
                args = msg["params"].get("arguments", {})
                if (
                    name == "grove_list"
                    and set(args) <= {"query"}
                    and isinstance(args.get("query", ""), str)
                ):
                    result = [
                        {
                            "ref": r["manifest"]["ref"],
                            "summary": r["manifest"]["summary"],
                        }
                        for r in api("list", q=args.get("query", ""))
                    ]
                elif (
                    name == "grove_inspect"
                    and set(args) == {"ref"}
                    and re.fullmatch(REF, args["ref"])
                ):
                    result = api("inspect", ref=args["ref"])
                else:
                    raise ValueError()
                reply["result"] = {
                    "content": [{"type": "text", "text": json.dumps(result)}]
                }
            else:
                reply["error"] = {"code": -32601, "message": "Method not found"}
        except (KeyError, ValueError, TypeError, AttributeError, OSError):
            reply["error"] = {
                "code": -32602,
                "message": "Invalid request or unavailable release",
            }
        print(json.dumps(reply), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("mcp", help="Serve read-only MCP over stdio")
    commands.add_parser("list").add_argument("query", nargs="?", default="")
    commands.add_parser("inspect").add_argument("ref")
    clone = commands.add_parser("clone")
    clone.add_argument("ref")
    clone.add_argument("target")
    clone.add_argument("--sha256")
    publish = commands.add_parser("publish")
    publish.add_argument("folder", type=Path)
    publish.add_argument("--commit", required=True)
    publish.add_argument(
        "--public", action="store_true", help="Upload reviewed files publicly under MIT"
    )
    args = parser.parse_args()
    if args.command == "mcp":
        mcp()
        sys.exit(0)
    if args.command == "list":
        return [
            {"ref": r["manifest"]["ref"], "summary": r["manifest"]["summary"]}
            for r in api("list", q=args.query)
        ]
    if args.command == "publish":
        payload = snapshot(args.folder, args.commit)
        if not args.public:
            return {
                "preview": list(payload["files"]),
                "commit": args.commit,
                "next": "Review blobs, then add --public",
            }
        return api("publish", payload=payload)
    if not re.fullmatch(REF, args.ref):
        raise ValueError("Expected name@X.Y.Z")
    info = api("inspect", ref=args.ref)
    if args.command == "inspect":
        return info
    data = unpack(api("download", ref=args.ref), info, args.ref, args.sha256)
    return {**write_copy(args.target, data), "ref": args.ref, "sha256": info["sha256"]}


if __name__ == "__main__":
    try:
        print(json.dumps(main(), indent=2))
    except (
        OSError,
        ValueError,
        KeyError,
        TypeError,
        BadZipFile,
        subprocess.SubprocessError,
    ) as e:
        sys.exit(f"grove: {e}")

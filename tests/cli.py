"""The CLI talks to the real HTTP adapter, isolated from development data."""

import io
import json
import os
from pathlib import Path
import socket
import subprocess as sp
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import grove


class Handoff(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.base = Path(tmp.name).resolve()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        cls.url = f"http://127.0.0.1:{port}"
        cls.env = dict(
            PATH=os.environ["PATH"],
            HOME=str(cls.base),
            GROVE_ORIGIN=cls.url,
            GIT_CONFIG_NOSYSTEM="1",
            GIT_CONFIG_GLOBAL="/dev/null",
        )
        cls.server = sp.Popen(
            ["node", "--import", "tsx", "scripts/local.ts"],
            cwd=ROOT,
            stdout=sp.PIPE,
            env=dict(
                cls.env,
                NODE_ENV="test",
                PORT=str(port),
                GROVE_TEST_DIR=str(cls.base / "state"),
            ),
        )
        cls.addClassCleanup(cls.server.wait, 10)
        cls.addClassCleanup(cls.server.terminate)
        assert b"Grove at" in cls.server.stdout.readline()

    def post(self, op, body, cookie="", status=200):
        req = urllib.request.Request(
            self.url + "/api/grove?op=" + op,
            data=json.dumps(body).encode(),
            headers={
                "Content-Type": "application/json",
                "Origin": self.url,
                "Cookie": cookie,
            },
        )
        try:
            response = urllib.request.urlopen(req, timeout=8)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            self.assertEqual(response.status, status)
            return json.load(response), response.headers.get("Set-Cookie", "").split(
                ";"
            )[0]

    def cli(self, *args, fail=False, token="", stdin=None):
        result = sp.run(
            [sys.executable, "-IB", ROOT / "grove.py", *args],
            cwd=self.base,
            input=stdin,
            env=dict(self.env, GROVE_TOKEN=token),
            capture_output=True,
            text=True,
            timeout=30,
        )
        if fail:
            self.assertNotEqual(result.returncode, 0)
            return result.stderr
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_publication(self):
        identity = {"email": "agent@example.invalid"}
        credentials = {**identity, "password": "safe synthetic example"}

        def confirm(op, password):
            self.post(op, identity)
            mail = (self.base / "state/mail.txt").read_text().strip()
            data = {"token": mail.split("#confirm/")[1], "password": password}
            self.post("confirm", data)
            self.post("confirm", data, status=401)

        self.post("login", credentials, status=401)
        confirm("register", credentials["password"])
        _, cookie = self.post("login", credentials)
        self.assertTrue(cookie)
        self.post("token", {"tool": "receipt"}, status=401)

        def issue(name):
            return self.post("token", {"tool": name}, cookie)[0]["token"]

        folder = self.base / "source"
        folder.mkdir()
        for path in (ROOT / "catalog/invoice/1.0.0").iterdir():
            if path.is_file():
                (folder / path.name).write_bytes(
                    path.read_bytes().replace(b"invoice@1", b"receipt@1")
                )
        (folder / ".env").write_text("NEVER UPLOAD")

        def git(*args):
            return (
                sp.check_output(["git", *args], cwd=folder, env=self.env)
                .decode()
                .strip()
            )

        git("init", "-q", "--template=")
        git("add", "--all")
        git(
            "-c",
            "user.name=Lab",
            "-c",
            "user.email=lab@example.invalid",
            "commit",
            "-qm",
            "snapshot",
        )
        pin = git("rev-parse", "HEAD")
        (folder / "invoice.py").write_text("raise RuntimeError('dirty worktree')")
        args = ["publish", str(folder), "--commit", pin]
        self.assertNotIn(".env", self.cli(*args)["preview"])
        args.append("--public")
        self.assertIn("403", self.cli(*args, token=issue("wrong"), fail=True))
        token = issue("receipt")
        info = self.cli(*args, token=token)
        self.assertEqual(info["commit"], pin)
        self.assertIn("409", self.cli(*args, token=token, fail=True))
        ref = "receipt@1.0.0"
        self.assertEqual(self.cli("list", "receipt")[0]["ref"], ref)
        self.assertEqual(info, self.cli("inspect", ref))
        self.assertNotIn(identity["email"], json.dumps(info))
        self.assertNotIn("owner", info)
        self.assertIn("404", self.cli("inspect", "receipt@9.9.9", fail=True))
        self.cli("clone", ref, "bad", "--sha256", "0" * 64, fail=True)
        self.assertFalse((self.base / "bad").exists())
        for name in ("one", "two"):
            self.cli("clone", ref, name, "--sha256", info["sha256"])
            self.assertFalse((self.base / name / ".env").exists())
            self.assertEqual(
                (self.base / name / "invoice.py").read_bytes(),
                (ROOT / "catalog/invoice/1.0.0/invoice.py").read_bytes(),
            )

        def render(name):
            return sp.check_output(
                [sys.executable, "-IB", "invoice.py", "example.json"],
                cwd=self.base / name,
            )

        before = render("two")
        self.assertEqual(render("one"), before)
        code = self.base / "one/invoice.py"
        code.write_bytes(code.read_bytes().replace(b'return f"$', b'return f"USD '))
        self.assertIn(b"USD 205.00", render("one"))
        self.assertEqual(render("two"), before)
        self.cli("clone", ref, "one", fail=True)
        (self.base / "link").symlink_to(self.base / "two")
        for path in ("link", "link/out", "two/../out"):
            self.cli("clone", ref, path, fail=True)
        self.assertFalse((self.base / "two/out").exists())
        self.post("revoke", {}, cookie)
        self.assertIn("401", self.cli(*args, token=token, fail=True))
        token = issue("receipt")
        confirm("reset", "new synthetic password")
        self.assertIn("401", self.cli(*args, token=token, fail=True))
        self.post("token", {"tool": "receipt"}, cookie, status=401)
        self.post("login", credentials, status=401)
        _, cookie = self.post(
            "login", {**identity, "password": "new synthetic password"}
        )
        self.post("logout", {}, cookie)
        self.post("token", {"tool": "receipt"}, cookie, status=401)
        (folder / "invoice.py").unlink()
        (folder / "invoice.py").symlink_to("example.json")
        git("add", "invoice.py")
        git(
            "-c",
            "user.name=Lab",
            "-c",
            "user.email=lab@example.invalid",
            "commit",
            "-qm",
            "link",
        )
        self.cli(
            "publish", str(folder), "--commit", git("rev-parse", "HEAD"), fail=True
        )

    def test_mcp(self):
        def call(method, **params):
            return self.cli(
                "mcp",
                stdin=json.dumps(
                    dict(jsonrpc="2.0", method=method, params=params, id=1)
                )
                + "\n",
            )

        self.assertEqual(len(call("tools/list")["result"]["tools"]), 2)
        self.assertIn(
            "result",
            call(
                "tools/call", name="grove_inspect", arguments={"ref": "invoice@1.0.0"}
            ),
        )
        self.assertIn("error", call("tools/call", name="publish"))

    def test_bad_zip(self):
        m = self.cli("inspect", "invoice@1.0.0")["manifest"]
        for malformed in ("../bad", "link"):
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w") as z:
                for name in ["grove.json"] + m["files"]:
                    item = zipfile.ZipInfo(name)
                    if name == "invoice.py":
                        if malformed == "link":
                            item.external_attr = 0o120777 << 16
                        else:
                            item.filename = malformed
                    z.writestr(
                        item, (ROOT / "catalog/invoice/1.0.0" / name).read_bytes()
                    )
            b = buf.getvalue()
            info = dict(
                manifest=m, sha256=grove.hashlib.sha256(b).hexdigest(), bytes=len(b)
            )
            with self.assertRaises(ValueError):
                grove.unpack(b, info, m["ref"])


if __name__ == "__main__":
    unittest.main(verbosity=2)

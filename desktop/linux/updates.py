"""Verified updates for the portable Linux bundle."""
import hashlib
import ctypes
import json
import os
from pathlib import Path
import re
import tarfile
import tempfile
import threading
import urllib.request
from urllib.parse import urlparse

REPO = "SCamposs/regexile"
FEED = f"https://api.github.com/repos/{REPO}/releases?per_page=50"


def exchange(current, staged):
    # RENAME_EXCHANGE keeps the previous bundle in the staging folder for rollback.
    rename = ctypes.CDLL(None, use_errno=True).renameat2
    if rename(-100, os.fsencode(current), -100, os.fsencode(staged), 2):
        raise OSError(ctypes.get_errno(), "Cannot exchange bundles")


def candidate(releases, current):
    best = tuple(map(int, current.split(".")))
    found = None
    for release in releases:
        if release.get("draft") is not False or release.get("prerelease") is not False:
            continue
        match = re.fullmatch(r"companion-v(\d{1,5}\.\d{1,5}\.\d{1,5})", release.get("tag_name", ""))
        if not match:
            continue
        version = match[1]
        number = tuple(map(int, version.split(".")))
        if number <= best:
            continue
        name = f"Regexile-Companion-v{version}-linux-x64.tar.gz"
        for asset in release.get("assets", []):
            if (asset.get("name") == name and asset.get("state") == "uploaded"
                    and 0 < asset["size"] <= 300 * 1024 * 1024
                    and re.fullmatch(r"sha256:[a-f0-9]{64}", asset.get("digest") or "")):
                best = number
                found = dict(version=version, size=asset["size"], digest=asset["digest"][7:],
                             url=f"https://github.com/{REPO}/releases/download/{match[0]}/{name}")
    return found


def unpack(archive, parent, target):
    if archive.tell() != target["size"]:
        raise ValueError("size")
    archive.seek(0)
    if hashlib.file_digest(archive, "sha256").hexdigest() != target["digest"]:
        raise ValueError("digest")
    archive.seek(0)
    size = 0
    with tarfile.open(fileobj=archive, mode="r:gz") as bundle:
        for member in bundle:
            path = Path(member.name)
            size += member.size
            if (not path.parts or path.parts[0] != "companion-linux" or ".." in path.parts
                    or not (member.isfile() or member.isdir()) or size > 800 * 1024 * 1024):
                raise ValueError("invalid bundle")
            bundle.extract(member, parent, filter="data")
    root = parent / "companion-linux"
    if json.loads((root / "companion-version.json").read_text())["version"] != target["version"]:
        raise ValueError("version")
    for file in ("regexile-companion", "node", "engine/regexile-engine", "tunnel/remote-stdio", "tunnel/tunnel-client-runtime"):
        if not (root / file).is_file() or not os.access(root / file, os.X_OK):
            raise ValueError("missing executable")
    for file in ("ui/index.html", "ui/app.js", "mcp.cjs", "bridge.cjs", "updates.py", "tunnel.py"):
        if not (root / file).is_file():
            raise ValueError("missing component")
    return root


class Updates:
    def __init__(self, root, data, version, emit, restart):
        self.root = root
        self.preference = data / "Regexile/updates-disabled"
        self.state = dict(version=version, phase="idle", available=None, periodic=not self.preference.exists(),
                          justUpdated=False, highlights=[], progress=0, error=None)
        self.emit = emit
        self.restart = restart
        self.lock = threading.Lock()
        self.target = None

    def notify(self, **changes):
        self.state.update(changes)
        self.emit(dict(self.state))

    def check(self):
        self.notify(phase="checking", error=None)
        with urllib.request.urlopen(FEED, timeout=12) as response:
            releases = json.loads(response.read(2097152))
        self.target = candidate(releases, self.state["version"])
        self.notify(phase="available" if self.target else "up_to_date",
                    available=self.target["version"] if self.target else None)

    def install(self):
        target = self.target
        self.notify(phase="downloading", progress=0, error=None)
        with tempfile.TemporaryFile() as archive, urllib.request.urlopen(target["url"], timeout=30) as response:
            url = urlparse(response.geturl())
            if url.scheme != "https" or url.hostname not in ("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"):
                raise ValueError("unexpected origin")
            while chunk := response.read(1024 * 1024):
                archive.write(chunk)
                if archive.tell() > target["size"]:
                    raise ValueError("size")
                self.notify(progress=int(archive.tell()*100/target["size"]))
            stage = Path(tempfile.mkdtemp(prefix=".regexile-update-", dir=self.root.parent))
            try:
                new = unpack(archive, stage, target)
            except Exception:
                import shutil
                shutil.rmtree(stage)
                raise
        self.notify(phase="restarting")
        self.restart(new)

    def action(self, name, payload):
        if name == "updates.status" or not self.lock.acquire(blocking=False):
            return dict(self.state)
        try:
            if name == "updates.check":
                self.check()
            elif name == "updates.periodic":
                if payload.get("enabled") is True:
                    self.preference.unlink(missing_ok=True)
                else:
                    self.preference.touch(mode=0o600)
                self.notify(periodic=not self.preference.exists())
            elif name == "updates.install" and self.target and payload.get("version") == self.target["version"]:
                self.install()
        except Exception:
            self.notify(phase="available" if self.target else "idle",
                        error="Não foi possível verificar ou instalar a atualização. Tente novamente.")
        finally:
            self.lock.release()
        return dict(self.state)

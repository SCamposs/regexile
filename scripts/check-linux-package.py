"""Verify the release archive without using a personal account, keyring or install."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from uuid import uuid4

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path("desktop/linux").resolve()))
from updates import candidate, exchange, unpack
from tunnel import Tunnel

version = json.loads(Path("desktop/companion-version.json").read_text())["version"]
archive = Path(f"build/Regexile-Companion-v{version}-linux-x64.tar.gz")
with archive.open("rb") as stream:
    digest = hashlib.file_digest(stream, "sha256").hexdigest()
asset = dict(name=archive.name, digest="sha256:" + digest, size=archive.stat().st_size, state="uploaded")
release = dict(tag_name="companion-v" + version, assets=[asset], draft=False, prerelease=False)
assert candidate([release],version) is None
assert candidate([dict(release,prerelease=True)],"0.0.0") is None
assert candidate([dict(release,assets=[dict(asset,name="windows.zip")])],"0.0.0") is None
target = candidate([release],"0.0.0")
assert target and target["version"] == version

with tempfile.TemporaryDirectory(prefix="regexile linux ") as folder:
    parent = Path(folder)
    current = parent / "current"
    current.mkdir()
    (current / "old").touch()
    data = parent / "data"
    with archive.open("rb") as stream:
        stream.seek(0,2)
        try:
            unpack(stream,parent,dict(target,digest="0"*64))
        except ValueError as error:
            assert str(error) == "digest"
        else:
            raise AssertionError("Unverified package accepted")
        stream.seek(0,2)
        staged = unpack(stream,parent,target)
    exchange(current,staged)
    assert (staged / "old").exists()
    result = subprocess.check_output([current/"node",current/"bridge.cjs"], input=b'{"action":"characterState"}',
                                     env={"LOCALAPPDATA":folder},cwd=parent)
    assert json.loads(result)["ok"]
    subprocess.run(["node","scripts/check-companion-tunnel.mjs",current],check=True)
    subprocess.run(["/usr/bin/python3","-I","scripts/check-linux-import.py",current],check=True)
    subprocess.run(["/usr/bin/python3","-I","scripts/check-linux-ui.py",current],check=True)

    # Use a synthetic keyring and long-lived local stand-in to exercise lifecycle.
    remote = Tunnel(current, data)
    remote.runtime = parent / "test-runtime"
    remote.runtime.write_text("#!/bin/sh\nexec /usr/bin/sleep 60\n")
    remote.runtime.chmod(0o700)
    vault = {}
    def secret(operation, tid, key=None):
        if operation=="store":
            vault[tid] = key
        elif operation=="clear":
            del vault[tid]
        else:
            return vault[tid]
    remote.secret = secret
    remote.select(str(uuid4()))
    tid = "tunnel_demo_" + "0"*32
    fake = "sk-synthetic-test-credential"
    try:
        remote.action("remote.configure", {"tunnelId":tid}, fake)
        assert fake not in remote.settings.read_text()
        assert remote.action("remote.connect", {})["processRunning"]
        assert fake not in remote.health.with_name("profile.yaml").read_text()
        child = remote.child
        remote.select(str(uuid4()))
        assert child.poll() is not None and not remote.wanted
        remote.action("remote.remove", {})
        assert not vault and not remote.settings.exists()
    finally:
        remote.close()
    exchange(current,staged)
    assert (current / "old").exists()
    print("Verified Linux bundle, update selection, integrity, rollback, profile isolation and revocation.")

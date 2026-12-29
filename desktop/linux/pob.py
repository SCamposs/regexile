"""Supervise the bundled, headless PoB2 process for one import."""
import fcntl
import json
import os
from pathlib import Path
import select
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
ENGINE = ROOT.parent / "engine"


def prepare(folder, profile):
    # The upstream application writes its last API response to its working
    # directory. Keep that temporary and persist only its own private user data.
    for source in (ENGINE / "src").iterdir():
        (folder / source.name).symlink_to(source)
    (folder / "lua").symlink_to(ENGINE / "runtime/lua")
    (folder / "userdata").symlink_to(profile)
    for name in ("import.lua", "regexile-link.lua"):
        (folder / name).symlink_to(ROOT / name)
    version = json.loads((ENGINE / "runtime.json").read_text())["version"]
    (folder / "manifest.xml").write_text(
        f'<PoBVersion><Version number="{version}" branch="master" platform="linux"/></PoBVersion>')


def main():
    os.umask(0o077)
    data = Path(os.environ["XDG_DATA_HOME"]) / "Regexile" / "Companion"
    profile = data / "pob2"
    for path in (profile, profile / "Path of Building (PoE2)", profile / "Path of Building (PoE2)/Builds"):
        path.mkdir(mode=0o700, exist_ok=True)
        if path.is_symlink() or path.stat().st_uid != os.getuid():
            return 6
        path.chmod(0o700)
    with (profile / ".import.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 3
        with tempfile.TemporaryDirectory(prefix=".pob-", dir=data) as tmp:
            prepare(Path(tmp), profile)
            with subprocess.Popen([ENGINE / "pob2"], cwd=tmp, stdin=subprocess.DEVNULL) as pob:
                try:
                    while pob.poll() is None:
                        if select.select([sys.stdin], [], [], 0.1)[0]:
                            return 0
                    return pob.returncode
                finally:
                    if pob.poll() is None:
                        pob.kill()
                    pob.wait()


if __name__ == "__main__":
    sys.exit(main())

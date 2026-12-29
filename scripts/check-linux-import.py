"""Exercise first-use login and cancellation offline, without a desktop or account."""
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import threading
from urllib.parse import urlsplit

root = Path(sys.argv[1]).resolve()
key = secrets.token_hex(32)
ready = threading.Event()


class Bridge(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Never log authorization data.

    def do_GET(self):
        assert self.headers.get("Authorization") == "Bearer " + key
        assert self.path == "/request"
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"version":1,"name":"QA_One","art":true}')

    def do_POST(self):
        assert self.headers.get("Authorization") == "Bearer " + key
        assert self.path == "/authorize"
        url = urlsplit(self.rfile.read(int(self.headers["Content-Length"])).decode())
        assert (url.scheme, url.netloc, url.path) == ("https", "www.pathofexile.com", "/oauth/authorize")
        self.send_response(204)
        self.end_headers()
        ready.set()


with tempfile.TemporaryDirectory() as home, HTTPServer(("127.0.0.1", 0), Bridge) as server:
    data = Path(home) / "Regexile/Companion"
    data.mkdir(parents=True)
    env = dict(HOME=home, PATH="", XDG_DATA_HOME=home, REGEXILE_POB_BACKGROUND=key,
               REGEXILE_POB_PORT=str(server.server_port))
    command = [sys.executable, "-I", root / "pob/pob.py"]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with subprocess.Popen(command, env=env, stdin=subprocess.PIPE) as worker:
            try:
                assert ready.wait(15), "Bundled PoB2 did not reach login"
                assert subprocess.run(command, env=env, timeout=5).returncode == 3
            finally:
                worker.stdin.close()
                assert worker.wait(timeout=5) == 0
        assert not list(data.glob(".pob-*"))
        assert (data / "pob2").stat().st_mode & 0o777 == 0o700
    finally:
        server.shutdown()
print("Offline PoB2 login, exclusive access and cancellation passed.")

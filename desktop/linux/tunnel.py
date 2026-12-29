"""Remote MCP process and Secret Service integration for the Linux host."""
import fcntl
import http.client
import json
import os
import re
import shlex
import shutil
import signal
import subprocess
import tempfile
import threading
import time
from uuid import UUID

ID = re.compile(r"tunnel_(?:[a-z0-9]{4}_)?[a-z0-9]{32}")
POLL = re.compile(r"^commands_poll_last_successful_timestamp_seconds(?:\{[^\r\n]*\})?\s+([0-9eE.+-]+)", re.M)


class UserError(Exception):
    pass


class Tunnel:
    def __init__(self, root, data):
        self.root = root
        self.data = data
        self.home = data / "Regexile/RemoteMcp"
        self.home.mkdir(parents=True, exist_ok=True, mode=0o700)
        if self.home.is_symlink() or self.home.parent.is_symlink():
            raise UserError("Pasta de configuração inválida.")
        self.settings = self.home / "settings.json"
        self.runtime = root / "tunnel/tunnel-client-runtime"
        self.lock = threading.RLock()
        self.active = self.child = self.lease = self.scratch = None
        self.wanted = False
        self.closed = False
        self.initialized = False
        self.retry = 0
        self.error = None
        self.phase = "not_configured"
        self.config = {}
        if self.settings.exists():
            cfg = json.loads(self.settings.read_text())
            if ID.fullmatch(cfg["tunnelId"]) and str(UUID(cfg["profileId"])) == cfg["profileId"]:
                self.config = cfg
                self.phase = "disconnected"

    def save(self, config):
        with tempfile.NamedTemporaryFile(dir=self.home, mode="w", delete=False) as file:
            json.dump(config, file)
            file.flush()
            os.fsync(file.fileno())
        os.replace(file.name, self.settings)
        self.config = config

    def secret(self, operation, tunnel_id, key=None):
        args = ["secret-tool", operation]
        if operation == "store":
            args.append("--label=Regexile Companion MCP")
        args.extend(["application", "regexile-companion", "tunnel", tunnel_id])
        try:
            result = subprocess.run(args, input=key, text=True, capture_output=True, timeout=60, check=True)
            return result.stdout.strip()
        except (OSError, subprocess.SubprocessError):
            raise UserError("Desbloqueie o cofre de senhas e confira o Secret Service.")

    def select(self, profile):
        with self.lock:
            self.active = profile
            if profile != self.config.get("profileId"):
                self.stop()
            elif not self.initialized and self.config.get("automatic"):
                self.wanted = True
            self.initialized = True

    def action(self, name, payload, key=None):
        with self.lock:
            if self.closed:
                raise UserError("Janela fechada.")
            tunnel = self.config.get("tunnelId")
            if name == "remote.configure":
                new = payload.get("tunnelId", "")
                if not self.active or not ID.fullmatch(new) or not key or not re.fullmatch(r"sk-\S{13,}", key):
                    raise UserError("Confira o perfil, o Tunnel ID e a Runtime API Key.")
                self.stop()
                self.secret("store", new, key)
                self.save(dict(tunnelId=new, profileId=self.active, automatic=False))
                self.phase = "disconnected"
                if tunnel and tunnel != new:
                    self.secret("clear", tunnel)
            elif name == "remote.status":
                pass
            elif not tunnel:
                raise UserError("Configure o túnel.")
            elif name == "remote.remove":
                self.stop()
                self.secret("clear", tunnel)
                self.settings.unlink(missing_ok=True)
                self.config = {}
                self.phase = "not_configured"
            elif name == "remote.automatic":
                self.save(dict(self.config, automatic=payload.get("enabled") is True))
            elif name == "remote.disconnect":
                self.stop()
                self.save(dict(self.config, automatic=False))
            elif name == "remote.connect" and self.active:
                self.save(dict(self.config, profileId=self.active))
                self.wanted = True
                self.retry = 0
            else:
                raise UserError("Selecione o perfil antes de conectar.")
            return self.check()

    def start(self):
        tid = self.config["tunnelId"]
        self.lease = (self.home / (tid + ".lock")).open("a")
        try:
            fcntl.flock(self.lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise UserError("Este túnel já está em uso.")
        self.scratch = tempfile.TemporaryDirectory(dir=self.home)
        self.health = self.home / self.scratch.name / "health.url"
        profile = self.health.with_name("profile.yaml")
        command = shlex.join([str(self.root / "tunnel/remote-stdio"), str(self.root / "node"),
                              str(self.root / "mcp.cjs"), self.active])
        profile.write_text(json.dumps(dict(
            config_version=1,
            control_plane=dict(base_url="https://api.openai.com", tunnel_id=tid, api_key="env:CONTROL_PLANE_API_KEY"),
            health=dict(listen_addr="127.0.0.1:0", url_file=str(self.health)),
            log=dict(level="warn", format="json"), mcp=dict(commands=[dict(channel="main", command=command)]))))
        env = dict(XDG_DATA_HOME=str(self.data), HOME=os.environ["HOME"],
                   CONTROL_PLANE_API_KEY=self.secret("lookup", tid))
        self.child = subprocess.Popen([self.runtime, "run", "--profile-file", profile,
                                       "--control-plane.poll-channel", "main",
                                       "--control-plane.exit-on-required-upgrade"], cwd=self.root, env=env,
                                      stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                      stderr=subprocess.DEVNULL, start_new_session=True)
        self.phase = "connecting"
        self.error = None

    def stop(self):
        self.wanted = False
        if self.child:
            try:
                os.killpg(self.child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            self.child.wait()
            self.child = None
        if self.scratch:
            self.scratch.cleanup()
            self.scratch = None
        if self.lease:
            self.lease.close()
            self.lease = None
        self.phase = "disconnected" if self.config else "not_configured"
        self.error = None

    def close(self):
        with self.lock:
            self.closed = True
            self.stop()

    def observe(self):
        url = self.health.read_text().strip()
        match = re.fullmatch(r"http://127\.0\.0\.1:([0-9]{1,5})/?", url)
        if not match:
            raise ValueError()
        def get(path):
            connection = http.client.HTTPConnection("127.0.0.1", int(match[1]), timeout=1)
            try:
                connection.request("GET", path)
                return connection.getresponse().read(1048576).decode()
            finally:
                connection.close()
        health = json.loads(get("/health?details=true"))
        metric = POLL.search(get("/metrics"))
        polling = bool(metric and abs(time.time() - float(metric[1])) < 75)
        components = health.get("components", {})
        status = components.get("control-plane", {}).get("details", {}).get("http_status")
        if str(status) in ("401", "403"):
            self.stop()
            self.phase = "authentication_failed"
            return {}
        listing = components.get("mcp", {}).get("details", {}).get("tools_list", {})
        complete = bool(listing.get("complete") and not listing.get("partial") and not listing.get("limited"))
        ready = bool(health.get("ready"))
        self.phase = "connected" if ready and polling else "connecting"
        return dict(runtimeReady=ready, polling=polling, discovered=complete,
                    observedTools=listing.get("tool_names", [])[:128] if complete else [])

    def check(self):
        with self.lock:
            info = dict(runtimeReady=False, polling=False, discovered=False)
            if self.child and self.child.poll() is not None:
                self.stop()
                self.phase = "reconnecting"
                self.wanted = True
                self.retry = time.monotonic() + 15
            if self.wanted and not self.child and time.monotonic() >= self.retry and not self.closed:
                try:
                    self.start()
                except (UserError, OSError) as exc:
                    self.stop()
                    self.error = str(exc) if isinstance(exc, UserError) else "Falha ao iniciar o túnel."
            if self.child:
                try:
                    info.update(self.observe())
                except (OSError, ValueError, http.client.HTTPException):
                    self.phase = "connecting"
            return dict(tunnelId=self.config.get("tunnelId"), profileId=self.config.get("profileId"),
                        available=bool(shutil.which("secret-tool") and self.runtime.is_file()),
                        automatic=self.config.get("automatic", False), phase=self.phase,
                        error=self.error, processRunning=bool(self.child), **info)

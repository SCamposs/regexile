#!/usr/bin/python3 -I
"""Linux desktop host. Only trusted packaged assets can send commands."""
import json
import mimetypes
import os
from pathlib import Path
import signal
import stat
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

import gi
gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, Gio, GLib, Gtk, WebKit2

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from tunnel import Tunnel, UserError
from updates import Updates, exchange
ORIGIN = "regexile://companion/"
PAGE = ORIGIN + "index.html"
VERSION = json.loads((ROOT / "companion-version.json").read_text())["version"]
DATA = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share")
if not DATA.is_absolute():
    DATA = Path.home() / ".local/share"
DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
os.umask(0o077)
BRIDGE = set("""
characterState characterPobLink characterCreate characterSelect characterDelete characterAccess
characterDiscardItem characterClearSession characterSetFocus characterClearFocus
characterEditsAccess characterRefreshAccess characterPassivePlanAccess characterClearPassivePlan
characterGearPlanAccess characterClearGearPlan buildApprove buildReject buildUndo
buildRestore buildReconcile collection.price collection.add collection.favorite
collection.remove history.clear history.retention history.save history.remove
build.artPreference build.analysis build.compare build.tree budget.plan
recommendations.read corrections.status mcp.catalog market.leagues focus.preview
collection.list build.history build.equipment build.art build.artLookup
""".split())
LINKS = {
    "local-guide": (ROOT / "MCP-INTEGRATION.txt").as_uri(),
    "tunnels": "https://platform.openai.com/settings/organization/tunnels",
    "keys": "https://platform.openai.com/settings/organization/api-keys",
    "plugins": "https://chatgpt.com/#settings/Connectors",
    "openai-guide": "https://developers.openai.com/api/docs/guides/secure-mcp-tunnels",
}


def read_build(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as source:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise UserError("Selecione um arquivo local.")
        data = source.read(1048577)
        if len(data) > 1048576:
            raise UserError("Escolha uma build de até 1 MiB.")
        return data.decode("utf-8-sig")


class Companion:
    def __init__(self):
        self.window = Gtk.Window(title="Regexile Companion")
        # Keep GTK's native resize edges and use the React titlebar for the controls.
        self.window.set_titlebar(Gtk.Box(no_show_all=True, visible=False))
        self.press = None
        self.window.connect("window-state-event", self.window_state)
        self.window.set_default_size(1100, 740)
        self.window.set_size_request(390, 460)
        self.window.connect("destroy", self.close)
        self.pool = ThreadPoolExecutor(max_workers=3)
        self.lock = threading.Lock()
        self.children = set()
        self.importing = None
        self.closed = False
        self.tunnel = Tunnel(ROOT, DATA)
        self.updates = Updates(ROOT, DATA, VERSION,
                               lambda data: GLib.idle_add(self.post, dict(event="updates", data=data)),
                               lambda new: GLib.idle_add(self.restart, new))
        GLib.timeout_add_seconds(3600, self.periodic)
        self.pending_health = None
        GLib.timeout_add_seconds(5, self.poll_health)
        self.manager = WebKit2.UserContentManager()
        self.manager.connect("script-message-received::regexile", self.receive)
        self.manager.register_script_message_handler("regexile")
        self.view = WebKit2.WebView.new_with_user_content_manager(self.manager)
        context = self.view.get_context()
        context.register_uri_scheme("regexile", self.asset)
        security = context.get_security_manager()
        security.register_uri_scheme_as_secure("regexile")
        security.register_uri_scheme_as_cors_enabled("regexile")
        self.over_tree = False
        self.pan_x = self.pan_y = 0.0
        self.pan_frame = None
        self.view.connect("scroll-event", self.scroll_tree)
        self.view.connect("button-press-event", self.button_press)
        self.view.connect("button-release-event", self.button_release)
        self.view.connect("decide-policy", self.policy)
        self.view.connect("permission-request", self.deny)
        self.view.connect("context-menu", lambda *_: True)
        # Claim the gesture on the parent before WebKit can scale the entire page.
        self.pinch = Gtk.GestureZoom.new(self.window)
        self.pinch.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        self.pinch.connect("begin", self.begin_pinch)
        self.pinch.connect("scale-changed", self.scale_pinch)
        self.window.add(self.view)
        self.view.load_uri(PAGE)

    def periodic(self):
        if not self.closed and self.updates.state["periodic"]:
            self.pool.submit(self.updates.action, "updates.check", {})
        return not self.closed

    def restart(self, new):
        if self.closed:
            return False
        try:
            with self.lock:
                if self.children:
                    raise UserError("Aguarde os cálculos terminarem e tente novamente.")
                self.tunnel.close()
                exchange(ROOT, new)
                try:
                    os.execv(ROOT / "regexile-companion", [str(ROOT / "regexile-companion")])
                except OSError:
                    exchange(ROOT, new)
                    raise
        except (OSError, UserError) as exc:
            if self.tunnel.closed:
                self.tunnel = Tunnel(ROOT, DATA)
            message = str(exc) if isinstance(exc, UserError) else "Verifique as permissões da pasta de instalação."
            self.updates.notify(phase="available", error=message)
        return False

    def asset(self, request):
        uri = request.get_uri()
        path = (ROOT / "ui" / uri.removeprefix(ORIGIN)).resolve()
        if not uri.startswith(ORIGIN) or not path.is_relative_to(ROOT / "ui") or not path.is_file():
            request.finish_error(GLib.Error("Asset unavailable"))
            return
        stream = Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(path.read_bytes()))
        request.finish(stream, path.stat().st_size, mimetypes.guess_type(path)[0] or "application/octet-stream")

    def window_state(self, window, event):
        maximized = bool(event.new_window_state & Gdk.WindowState.MAXIMIZED)
        self.post(dict(event="window", data=dict(maximized=maximized, pinned=False)))
        return False

    def scroll_tree(self, view, event):
        # Only GDK knows the physical source. Smooth mouse wheels and touchpads
        # both arrive in WebKit as pixel wheel events.
        if not self.over_tree or event.direction != Gdk.ScrollDirection.SMOOTH:
            return False
        if event.state & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.MOD1_MASK):
            return False
        device = event.get_source_device()
        if not device or device.get_source() != Gdk.InputSource.TOUCHPAD:
            return False
        if event.delta_x or event.delta_y:
            # Match WebKit's precise scrolling step in logical pixels.
            self.pan_x += event.delta_x * 40
            self.pan_y += event.delta_y * 40
            if self.pan_frame is None:
                self.pan_frame = view.add_tick_callback(self.flush_pan)
        return True

    def flush_pan(self, view, clock):
        self.pan_frame = None
        if self.over_tree:
            self.post(dict(event="tree.pan", data=dict(dx=self.pan_x, dy=self.pan_y)))
        self.pan_x = self.pan_y = 0.0
        return False

    def begin_pinch(self, gesture, sequence):
        gesture.set_state(Gtk.EventSequenceState.CLAIMED)
        valid, x, y = gesture.get_bounding_box_center()
        point = self.window.translate_coordinates(self.view, int(x), int(y)) if valid else None
        x, y = point or (-1, -1)
        self.post(dict(event="pinch", data=dict(phase="begin", x=x, y=y)))

    def scale_pinch(self, gesture, scale):
        if 0 < scale < 100:
            self.post(dict(event="pinch", data=dict(phase="scale", scale=scale)))

    def button_press(self, view, event):
        if event.button == 1:
            self.press = (1, int(event.x_root), int(event.y_root), event.time)
        return False

    def button_release(self, view, event):
        self.press = None
        return False

    def poll_health(self):
        if self.closed:
            return False
        if self.tunnel.wanted and (not self.pending_health or self.pending_health.done()):
            self.pending_health = self.pool.submit(self.update_health)
        return True

    def update_health(self):
        GLib.idle_add(self.post, dict(event="remote", data=self.tunnel.check()))

    def policy(self, view, decision, kind):
        if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION:
            if decision.get_navigation_action().get_request().get_uri() == PAGE:
                return False
        elif kind == WebKit2.PolicyDecisionType.RESPONSE:
            if decision.get_response().get_uri().startswith(ORIGIN):
                return False
        decision.ignore()
        return True

    def deny(self, view, request):
        request.deny()
        return True

    def close(self, *_):
        with self.lock:
            self.closed = True
            for child in self.children:
                if child.poll() is None:
                    child.kill()
        self.pool.shutdown(wait=False, cancel_futures=True)
        self.tunnel.close()
        Gtk.main_quit()

    def post(self, message):
        if not self.closed and self.view.get_uri() == PAGE:
            script = "window.dispatchEvent(new CustomEvent('regexile-reply',{detail:" + json.dumps(message) + "}))"
            self.view.evaluate_javascript(script, -1, None, None, None, None, None)
        return False

    def choose(self, focus=False):
        picker = Gtk.FileChooserNative.new("Abrir plano" if focus else "Abrir build do PoB2",
                                           self.window, Gtk.FileChooserAction.OPEN, "Abrir", "Cancelar")
        picker.set_local_only(True)
        try:
            if picker.run() == Gtk.ResponseType.ACCEPT:
                return picker.get_filename()
        finally:
            picker.destroy()

    def receive(self, manager, result):
        if self.view.get_uri() != PAGE:
            return
        message = json.loads(result.get_js_value().to_json(0))
        serial = message.get("id")
        action = message.get("action")
        payload = message.get("payload") or {}
        if not isinstance(serial, str) or not isinstance(payload, dict) or not isinstance(action, str):
            return
        def reply(data):
            self.post(dict(id=serial, ok=True, data=data))
        try:
            if action == "tree.hover":
                self.over_tree = payload.get("inside") is True
                return
            if action == "build.cancel":
                with self.lock:
                    if self.importing and self.importing.poll() is None:
                        self.importing.terminate()
                return
            if action == "window.close":
                return self.window.close()
            if action == "window.minimize":
                return self.window.iconify()
            if action == "window.maximize":
                return self.window.unmaximize() if self.window.is_maximized() else self.window.maximize()
            if action == "window.drag":
                if self.press:
                    self.window.begin_move_drag(*self.press)
                    self.press = None
                return
            if action == "focus.open":
                path = self.choose(True)
                return reply(dict(text=read_build(path) if path else ""))
            if action == "remote.help":
                Gio.AppInfo.launch_default_for_uri(LINKS[payload["page"]], None)
                return reply(None)
            if action == "remote.configure":
                dialog = Gtk.Dialog(title="Runtime API Key", transient_for=self.window, modal=True)
                dialog.add_buttons("Cancelar", Gtk.ResponseType.CANCEL, "Salvar no cofre", Gtk.ResponseType.OK)
                entry = Gtk.Entry(visibility=False, width_chars=44, placeholder_text="sk-…")
                entry.set_input_purpose(Gtk.InputPurpose.PASSWORD)
                dialog.get_content_area().add(entry)
                dialog.show_all()
                accepted = dialog.run() == Gtk.ResponseType.OK
                secret = entry.get_text().strip()
                entry.set_text("")
                dialog.destroy()
                if not accepted:
                    action = "remote.status"
                payload = dict(tunnelId=payload.get("tunnelId"), secret=secret)
            elif action == "build.file":
                path = self.choose()
                if not path:
                    action = "app.read"
                payload = dict(profileId=payload.get("profileId"), path=path)
            elif action == "build.paste":
                text = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).wait_for_text()
                if not text:
                    raise UserError("Copie um código de build no PoB2 primeiro.")
                payload = dict(profileId=payload.get("profileId"), text=text.strip())
            self.pool.submit(self.dispatch, serial, action, payload)
        except UserError as error:
            self.post(dict(id=serial, ok=False, error=str(error)))
        except Exception:
            self.post(dict(id=serial, ok=False, error="Não foi possível abrir o arquivo ou link."))

    def bridge(self, command):
        env = dict(HOME=str(Path.home()), XDG_DATA_HOME=str(DATA), REGEXILE_ENGINE_ROOT=str(ROOT / "engine"))
        managed = command["action"] == "pobManagedRefresh"
        if managed:
            for key in ("DISPLAY", "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR",
                        "XDG_CURRENT_DESKTOP", "XAUTHORITY", "XDG_DATA_DIRS", "LANG"):
                if key in os.environ:
                    env[key] = os.environ[key]
        with self.lock:
            if managed and self.importing:
                raise UserError("Há outra importação em andamento.")
            if self.closed:
                raise UserError("A janela foi fechada.")
            child = subprocess.Popen([ROOT / "node", ROOT / "bridge.cjs"], cwd=ROOT, env=env,
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            self.children.add(child)
            if managed:
                self.importing = child
        try:
            raw, _ = child.communicate(json.dumps(command, ensure_ascii=False).encode(), timeout=165)
        except subprocess.TimeoutExpired:
            child.kill()
            child.communicate()
            raise UserError("Tempo esgotado. Tente novamente.")
        finally:
            with self.lock:
                self.children.discard(child)
                if managed:
                    self.importing = None
        result = json.loads(raw)
        if not result.get("ok"):
            raise UserError(result.get("message") or "A operação falhou.")
        return result

    def dispatch(self, serial, action, payload):
        try:
            result = self.command(action, payload)
            response = dict(id=serial, ok=True, data=result)
        except UserError as error:
            response = dict(id=serial, ok=False, error=str(error))
        except (OSError, UnicodeError):
            response = dict(id=serial, ok=False, error="Confira o arquivo, o formato e as permissões.")
        except Exception:
            response = dict(id=serial, ok=False, error="A ação local não pôde ser concluída.")
        GLib.idle_add(self.post, response)

    def command(self, action, payload):
        if action == "app.read":
            state = self.bridge(dict(action="characterState"))
            self.tunnel.select(state["activeId"])
            state["mcpCommand"] = ('[mcp_servers.regexile-companion]\ncommand = ' + json.dumps(str(ROOT / "node")) +
                                   '\nargs = [' + json.dumps(str(ROOT / "mcp.cjs")) +
                                   ']\nenv = { XDG_DATA_HOME = ' + json.dumps(str(DATA)) + ' }')
            return state
        if action == "build.update":
            return self.bridge(dict(action="pobManagedRefresh", profileId=payload["profileId"]))
        if action == "build.reload":
            return self.bridge(dict(action="reloadLinkedXml", profileId=payload["profileId"]))
        if action in ("build.file", "build.paste"):
            command = dict(action="characterImport", profileId=payload["profileId"])
            if action == "build.file":
                command.update(linkedXml=payload["path"], text=read_build(payload["path"]))
            else:
                command["text"] = payload["text"]
            return self.bridge(command)
        if action == "item.add":
            return self.bridge(dict(action="characterItem", profileId=payload["profileId"], raw=payload["text"]))
        if action in BRIDGE:
            result = self.bridge(dict(payload, action=action))
            if action in ("characterCreate", "characterSelect", "characterDelete"):
                self.tunnel.select(result["activeId"])
                self.update_health()
            return result
        if action.startswith("remote."):
            return self.tunnel.action(action, payload, payload.get("secret"))
        if action.startswith("updates."):
            if action == "updates.status" and self.updates.state["phase"] == "idle":
                self.pool.submit(self.updates.action, "updates.check", {})
            return self.updates.action(action, payload)
        raise UserError("Recurso indisponível nesta instalação.")


if __name__ == "__main__":
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    app = Companion()
    app.window.show_all()
    Gtk.main()

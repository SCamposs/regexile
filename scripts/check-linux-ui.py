"""Exercise the packaged GTK host and the real WebKit renderer with an isolated profile."""
import json
import math
import os
from pathlib import Path
import runpy
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

package = Path(sys.argv[1] if len(sys.argv)>1 else "build/companion-linux").resolve()
with tempfile.TemporaryDirectory() as folder:
    os.environ["XDG_DATA_HOME"] = folder
    host = runpy.run_path(str(package / "regexile-companion"))
    app = host["Companion"]()
    profile = app.command("characterCreate", {"label":"Teste Linux"})["activeId"]
    fixture = str(Path("tests/pob/ice-shot.xml").resolve())
    app.choose = lambda: fixture
    stage = -4
    last = ""
    app.window.show_all()

    def pinch(x, y, scale):
        gdk = host["Gdk"]
        for phase, factor in [(0,1), (1,(1+scale)/2), (1,scale), (2,scale)]:
            event = gdk.Event.new(gdk.EventType.TOUCHPAD_PINCH)
            detail = event.touchpad_pinch
            detail.window = app.view.get_window()
            detail.phase, detail.n_fingers = phase, 2
            detail.x, detail.y, detail.scale = x, y, factor
            event.set_device(app.window.get_display().get_default_seat().get_pointer())
            host["Gtk"].main_do_event(event)

    def glide(dx, dy, source="TOUCHPAD", state=0):
        gdk = host["Gdk"]
        device = SimpleNamespace(get_source=lambda: getattr(gdk.InputSource, source))
        event = gdk.Event.new(gdk.EventType.SCROLL)
        event.scroll.window = app.view.get_window()
        event.scroll.x, event.scroll.y = anchor
        event.scroll.direction = gdk.ScrollDirection.SMOOTH
        event.scroll.delta_x, event.scroll.delta_y = dx, dy
        event.scroll.state = gdk.ModifierType(state)
        event.set_device(app.window.get_display().get_default_seat().get_pointer())
        # A virtual display has no physical touchpad. Substitute only the device.
        with patch.object(gdk.EventScroll, "get_source_device", return_value=device):
            if source == "TOUCHPAD" and not state and app.over_tree:
                host["Gtk"].main_do_event(event)
                return app.pan_frame is not None
            return app.scroll_tree(app.view, event.scroll)

    def hover(inside):
        event = "pointerenter" if inside else "pointerleave"
        script = f"document.querySelector('canvas[data-zoom]').dispatchEvent(new PointerEvent('{event}'))"
        app.view.evaluate_javascript(script, -1, None, None, None, None, None)

    def inspect(view, result):
        global stage, last, initial, anchor, scroll, center
        last = view.evaluate_javascript_finish(result).to_string()
        state = json.loads(last)
        assert state["scale"] == 1 and view.get_zoom_level() == 1, "App zoom changed"
        if stage == -4 and "Maximizar" in last:
            stage = -3
            double_click()
        elif stage == -3 and "Restaurar" in last and app.window.is_maximized():
            stage = -2
            double_click()
        elif stage == -2 and "Maximizar" in last and not app.window.is_maximized():
            stage = -1
            click("Maximizar")
        elif stage == -1 and "Restaurar" in last and app.window.is_maximized():
            stage = 0
            click("Restaurar")
        elif stage == 0 and "Importar e avaliar" in last and "Abrir XML" in last and not app.window.is_maximized():
            stage = 1
            click("Abrir XML")
        elif stage == 1 and "Importar da conta" in last and "617" in last and "Recarregar arquivo" in last:
            stage = 2
            click("Árvore")
        elif stage == 2 and "map-ready" in last:
            stage = 3
            view.evaluate_javascript("document.querySelector('canvas[data-zoom]').scrollIntoView({block:'center'})",
                                     -1, None, None, None, None, None)
        elif stage == 3:
            initial = state["zoom"]
            anchor = state["anchor"]
            stage = 4
            pinch(30, 20, 1.4)
        elif stage == 4:
            assert state["zoom"] == initial, "Pinch outside the map changed the tree"
            stage = 5
            pinch(*anchor, 1.35)
        elif stage == 5 and math.isclose(state["zoom"], initial*1.35):
            stage = 6
            pinch(*anchor, 1/1.35)
        elif stage == 6 and math.isclose(state["zoom"], initial):
            scroll = state["scroll"]
            center = state["center"]
            stage = 7
            hover(True)
        elif stage == 7 and app.over_tree:
            assert not glide(1, 0, "MOUSE")
            assert not glide(0, 1, state=host["Gdk"].ModifierType.CONTROL_MASK)
            assert glide(.2, -.5) and glide(.4, .1)
            stage = 8
        elif stage == 8 and state["center"] != center:
            assert math.isclose(state["center"][0], center[0] + 24/initial)
            assert math.isclose(state["center"][1], center[1] - 16/initial)
            assert state["scroll"] == scroll and math.isclose(state["zoom"], initial)
            stage = 9
            hover(False)
        elif stage == 9 and not app.over_tree:
            assert not glide(0, 1)
            stage = 10
            gdk = host["Gdk"]
            event = gdk.Event.new(gdk.EventType.SCROLL)
            event.scroll.window = app.view.get_window()
            event.scroll.x, event.scroll.y = anchor
            event.scroll.direction = gdk.ScrollDirection.UP if scroll > 0 else gdk.ScrollDirection.DOWN
            event.set_device(app.window.get_display().get_default_seat().get_pointer())
            host["Gtk"].main_do_event(event)
        elif stage == 10 and state["scroll"] != scroll:
            assert math.isclose(state["zoom"], initial), "Plain scrolling zoomed the map"
            stage = 11
            click("Fechar")

    def click(label):
        script = "[...document.querySelectorAll('button,[role=tab]')].find(b=>(b.title||b.innerText.trim())==='" + label + "').click()"
        app.view.evaluate_javascript(script, -1, None, None, None, None, None)

    def double_click():
        script = "document.querySelector('.title-drag').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))"
        app.view.evaluate_javascript(script, -1, None, None, None, None, None)

    def timeout():
        global stage
        stage = "timeout at " + str(stage)
        app.window.destroy()

    def poll():
        script = """JSON.stringify({
           scale: window.visualViewport.scale,
           scroll: document.querySelector(".scroll-viewport")?.scrollTop,
           center: (()=>{const d=document.querySelector('canvas[data-zoom]')?.dataset;
             return d && [Number(d.centerX), Number(d.centerY)]})(),
           zoom: Number(document.querySelector('canvas[data-zoom]')?.dataset.zoom),
           anchor: (()=>{const b=document.querySelector('canvas[data-zoom]')?.getBoundingClientRect();
             return b && [b.left+b.width/2,b.top+b.height/2]})(),
           controls: [...document.querySelectorAll('.window-button')].map(b=>b.title),
           tabs: [...document.querySelectorAll('[role=tab][aria-selected=true]')].map(t=>t.textContent),
           map: document.querySelector('canvas[data-zoom]') ? 'map-ready' : document.querySelector('.build-tree')?.innerText,
           text: document.body.innerText
        })"""
        app.view.evaluate_javascript(script, -1, None, None, None, inspect)
        return True

    host["GLib"].timeout_add(500, poll)
    host["GLib"].timeout_add_seconds(60, timeout)
    host["Gtk"].main()
    assert stage == 11, (stage,last[:900])
    print("WebKitGTK: profile, file import, native calculation, tree-only zoom, diagonal pan and normal scrolling validated.")

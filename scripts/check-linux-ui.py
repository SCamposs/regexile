"""Exercise the packaged GTK host and the real WebKit renderer with an isolated profile."""
import os
from pathlib import Path
import runpy
import sys
import tempfile

package = Path(sys.argv[1] if len(sys.argv)>1 else "build/companion-linux").resolve()
with tempfile.TemporaryDirectory() as folder:
    os.environ["XDG_DATA_HOME"] = folder
    host = runpy.run_path(str(package / "regexile-companion"))
    app = host["Companion"]()
    profile = app.command("characterCreate", {"label":"Teste Linux"})["activeId"]
    fixture = str(Path("tests/pob/ice-shot.xml").resolve())
    app.choose = lambda: fixture
    stage = 0
    last = ""
    app.window.show_all()

    def inspect(view, result):
        global stage, last
        last = view.evaluate_javascript_finish(result).to_string()
        if stage == 0 and "Abrir XML" in last:
            stage = 1
            click("Abrir XML")
        elif stage == 1 and "617" in last and "Recarregar arquivo" in last:
            stage = 2
            click("Árvore")
        elif stage == 2 and "Nome, efeito ou #ID" in last:
            stage = 3
            app.window.destroy()

    def click(label):
        script = "[...document.querySelectorAll('button,[role=tab]')].find(b=>b.innerText.trim()==='" + label + "').click()"
        app.view.evaluate_javascript(script, -1, None, None, None, None, None)

    def poll():
        script = "document.body.innerText+' '+Array.from(document.querySelectorAll('input')).map(i=>i.placeholder).join(' ')"
        app.view.evaluate_javascript(script, -1, None, None, None, inspect)
        return True

    host["GLib"].timeout_add(500, poll)
    host["GLib"].timeout_add_seconds(90, app.window.destroy)
    host["Gtk"].main()
    assert stage == 3, (stage,last[:900])
    print("WebKitGTK: profile, file import, native calculation and passive tree validated.")

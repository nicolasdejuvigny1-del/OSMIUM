"""Build the two standalone pages of Osmium (no server needed):

- editor/osmium-editor.html : interface + theme editor drawer + demo data
- docs/index.html           : the plain app, published with GitHub Pages

Both bundle the interface, a JavaScript port of the engine, the background
images and the theme stored in tools/editor/theme.json.

    python tools/build_editor.py
"""

from __future__ import annotations

import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "osmium" / "static"
EDITOR = Path(__file__).parent / "editor"
EDITOR_OUTPUT = ROOT / "editor" / "osmium-editor.html"
DEMO_OUTPUT = ROOT / "docs" / "index.html"


def data_url(path: Path, mime: str) -> str:
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()


def bundle(with_editor: bool) -> str:
    html = (STATIC / "index.html").read_text(encoding="utf-8")

    # Images are injected by the editor script, so the stylesheet must not point at /static/.
    css = (STATIC / "styles.css").read_text(encoding="utf-8")
    css = css.replace('url("/static/rock.jpg")', "none").replace('url("/static/marble.jpg")', "none")
    editor_css = (EDITOR / "editor.css").read_text(encoding="utf-8") if with_editor else ""

    styles = f"<style>\n{css}\n{editor_css}</style>"
    html = html.replace(
        '<link rel="stylesheet" href="/static/styles.css">\n  <link rel="stylesheet" href="/static/theme.css">',
        styles,
    )

    theme = json.loads((EDITOR / "theme.json").read_text(encoding="utf-8"))
    images = (
        "globalThis.OSMIUM_IMAGES = {"
        f'rock: "{data_url(STATIC / "rock.jpg", "image/jpeg")}", '
        f'marble: "{data_url(STATIC / "marble.jpg", "image/jpeg")}"'
        "};"
    )
    flags = "" if with_editor else "globalThis.OSMIUM_EDITOR_UI = false; delete globalThis.OSMIUM_DEMO;"
    scripts = "\n".join([
        f'<script id="oe-config" type="application/json">{json.dumps(theme, ensure_ascii=False)}</script>',
        f"<script>{images}</script>",
        f"<script>\n{(EDITOR / 'engine.js').read_text(encoding='utf-8')}{flags}</script>",
        f'<script type="module">\n{(STATIC / "app.js").read_text(encoding="utf-8")}</script>',
        f"<script>\n{(EDITOR / 'editor.js').read_text(encoding='utf-8')}</script>",
    ])
    html = html.replace('<script src="/static/app.js" type="module"></script>', scripts)

    if 'href="/static/' in html or 'src="/static/' in html:
        raise SystemExit("A /static/ file reference was left in the bundle.")
    return html


def main() -> None:
    for output, with_editor in ((EDITOR_OUTPUT, True), (DEMO_OUTPUT, False)):
        output.parent.mkdir(exist_ok=True)
        output.write_text(bundle(with_editor), encoding="utf-8")
        print(f"Wrote {output.relative_to(ROOT)} ({output.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()

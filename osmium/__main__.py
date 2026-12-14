"""Run Osmium locally: `python -m osmium` then open http://127.0.0.1:8000."""

from __future__ import annotations

import argparse
import threading
import webbrowser

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser(prog="osmium", description="Unit cost price (PRU) calculator.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true", help="do not open a browser tab")
    args = parser.parse_args()

    url = f"http://{args.host}:{args.port}"
    if not args.no_browser:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    print(f"Osmium is running on {url}  (Ctrl+C to stop)")
    uvicorn.run("osmium.api:app", host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()

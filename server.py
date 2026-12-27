#!/usr/bin/env python3
"""Lightweight local HTTP server for DriveSpeak PWA (zero external dependencies)."""

import http.server
import json
import mimetypes
import os
import socket
import sys
import webbrowser
from functools import partial

PORT = int(os.environ.get("DRIVESPEAK_PORT", "8085"))
ROOT = os.path.dirname(os.path.abspath(__file__))

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("image/svg+xml", ".svg")


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return None


class DriveSpeakHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()

    def do_GET(self):
        if self.path == "/api/info":
            lan_ip = get_lan_ip()
            payload = {
                "localUrl": f"http://localhost:{PORT}",
                "lanUrl": f"http://{lan_ip}:{PORT}" if lan_ip else None,
                "port": PORT,
                "version": "1.0"
            }
            body = json.dumps(payload).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


def main():
    open_browser = "--no-open" not in sys.argv
    handler = partial(DriveSpeakHandler, directory=ROOT)
    server = http.server.ThreadingHTTPServer(("0.0.0.0", PORT), handler)

    local_url = f"http://localhost:{PORT}"
    lan_ip = get_lan_ip()

    print("\n==============================================", flush=True)
    print("  DriveSpeak — Angielski w aucie (Hands-Free)", flush=True)
    print("==============================================", flush=True)
    print(f"  Komputer (Chrome): {local_url}", flush=True)
    if lan_ip:
        print(f"  Wi-Fi (podgląd)  : http://{lan_ip}:{PORT}", flush=True)
        print("  (Uwaga: mikrofon na telefonie wymaga HTTPS, np. GitHub Pages)", flush=True)
    print("  Zatrzymanie: Ctrl+C", flush=True)
    print("==============================================\n", flush=True)

    if open_browser:
        webbrowser.open(local_url)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nZamykanie serwera DriveSpeak...")
        server.server_close()


if __name__ == "__main__":
    main()

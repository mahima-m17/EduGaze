#!/usr/bin/env python3
"""
share.py — serve webgazer.zip via a one-click web link.
Usage:  python3 share.py [port]
"""

import http.server
import os
import socket
import sys

FILE_PATH = "/Users/paul/Projects/webgazer.zip"
ROUTE     = "/webgazer.zip"
PORT      = int(sys.argv[1]) if len(sys.argv) > 1 else 8080


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != ROUTE:
            self.send_error(404, "Not found — only GET /webgazer.zip is served here.")
            return

        if not os.path.isfile(FILE_PATH):
            self.send_error(404, f"File not found: {FILE_PATH}")
            return

        size = os.path.getsize(FILE_PATH)
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Disposition", 'attachment; filename="webgazer.zip"')
        self.send_header("Content-Length", str(size))
        self.end_headers()

        with open(FILE_PATH, "rb") as f:
            while chunk := f.read(65536):
                self.wfile.write(chunk)

        print(f"  → Download served to {self.client_address[0]}")

    def log_message(self, *_):
        pass  # suppress default noisy output


def local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


if __name__ == "__main__":
    if not os.path.isfile(FILE_PATH):
        print(f"✗ File not found: {FILE_PATH}")
        sys.exit(1)

    size_mb = os.path.getsize(FILE_PATH) / 1_048_576
    ip = local_ip()

    server = http.server.HTTPServer(("0.0.0.0", PORT), Handler)

    print(f"\n  WebGazer Share Server")
    print(f"  ─────────────────────────────────────")
    print(f"  File   : webgazer.zip  ({size_mb:.1f} MB)")
    print(f"  Local  : http://localhost:{PORT}{ROUTE}")
    print(f"  Network: http://{ip}:{PORT}{ROUTE}")
    print(f"\n  Share the Network link with anyone on the same Wi-Fi.")
    print(f"  Press Ctrl+C to stop.\n")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Server stopped.")

"""
Used by start.command: serves the game to this computer only, and stops by
itself once the game has been closed.

A window opened by the launcher keeps one request to /__alive open. The browser
drops it when the tab or window closes, so a few seconds without any such
request means the player has left. No timer runs in the page, which keeps this
reliable while the tab is hidden or minimised.
"""
import select
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

# Seconds without a game window before the server stops.
FIRST_WINDOW_WAIT = 90  # time for the browser to open
CLOSED_WAIT = 6  # long enough to reload the page


class Windows:
    """Counts open game windows and knows when the last one has gone."""

    def __init__(self):
        self.lock = threading.Lock()
        self.count = 0
        # Kept apart: noticing a closed window must not cancel an expected one.
        self.expected_until = time.monotonic() + FIRST_WINDOW_WAIT
        self.reload_until = 0

    def opened(self):
        with self.lock:
            self.count += 1
            self.expected_until = 0

    def closed(self):
        with self.lock:
            self.count -= 1
            if self.count == 0:
                self.reload_until = time.monotonic() + CLOSED_WAIT

    def expect(self):
        """Another window is about to open (second double-click)."""
        with self.lock:
            self.expected_until = time.monotonic() + FIRST_WINDOW_WAIT

    def all_gone(self):
        with self.lock:
            waiting_until = max(self.expected_until, self.reload_until)
            return self.count == 0 and time.monotonic() > waiting_until


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript',
        '.json': 'application/json',
    }

    def __init__(self, *args, windows, **kwargs):
        # The base class handles the request inside its constructor.
        self.windows = windows
        super().__init__(*args, **kwargs)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/__alive':
            self.hold_window()
        elif path == '/__expect':
            self.expect_window()
        else:
            super().do_GET()

    def hold_window(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.windows.opened()
        try:
            self.wfile.write(b'retry: 1000\n\n')
            while True:
                # Readable with nothing to read means the browser hung up.
                readable = select.select([self.connection], [], [], 1)[0]
                if readable and not self.connection.recv(1024):
                    break
                self.wfile.write(b':\n\n')
        except OSError:
            pass
        finally:
            self.windows.closed()

    def expect_window(self):
        self.windows.expect()
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain')
        self.end_headers()
        self.wfile.write(b'web-apocalypse')

    def log_message(self, *args):
        pass


def main():
    port = int(sys.argv[1])
    root = Path(__file__).resolve().parent.parent
    windows = Windows()
    handler = partial(Handler, directory=str(root), windows=windows)
    server = ThreadingHTTPServer(('127.0.0.1', port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        while not windows.all_gone():
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    server.shutdown()


if __name__ == '__main__':
    main()

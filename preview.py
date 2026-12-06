"""Máy chủ thử trên máy cá nhân. Hỗ trợ HTTP Range để tua MP4 theo mốc."""

import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class PreviewHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        self.bytes_remaining = None
        path = Path(self.translate_path(self.path))
        range_header = self.headers.get("Range")
        if path.suffix.lower() != ".mp4" or not range_header or not path.is_file():
            return super().send_head()

        size = path.stat().st_size
        match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header)
        if not match:
            return super().send_head()
        start, end = match.groups()
        if start:
            first = int(start)
            last = min(int(end), size - 1) if end else size - 1
        else:
            first = max(0, size - int(end or "0"))
            last = size - 1

        if first > last:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None

        source = path.open("rb")
        source.seek(first)
        self.bytes_remaining = last - first + 1
        self.send_response(206)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Range", f"bytes {first}-{last}/{size}")
        self.send_header("Content-Length", str(self.bytes_remaining))
        self.end_headers()
        return source

    def copyfile(self, source, outputfile):
        if self.bytes_remaining is None:
            return super().copyfile(source, outputfile)
        while self.bytes_remaining:
            chunk = source.read(min(self.bytes_remaining, 64 * 1024))
            if not chunk:
                break
            outputfile.write(chunk)
            self.bytes_remaining -= len(chunk)


if __name__ == "__main__":
    handler = partial(PreviewHandler, directory=Path(__file__).resolve().parent)
    with ThreadingHTTPServer(("127.0.0.1", 8765), handler) as server:
        print("http://127.0.0.1:8765/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

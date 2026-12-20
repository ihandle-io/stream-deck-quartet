#!/usr/bin/env python3
"""macOS 27 Metal FPS for the foreground game. Emits {"fps": number|null} at 1 Hz.

Usage: /usr/bin/python3 -B fps.py [--game-bundle <extra game bundle ID>]
Only the active game PID is observed. No HUD, broad traces or log files.
"""
import argparse
import ctypes as C
import json
import os
import plistlib
import signal
import subprocess
import time

TRACE = "/usr/bin/metalperftrace"


def is_game(path, bundle, extra):
    """Match game categories or Steam titles, excluding clients and web views."""
    token = bundle.lower()
    if (path.startswith("/System/") or
            any(s in token for s in ("browser", "chrome", "firefox", "safari", "webkit",
                                     "opera", "brave", "microsoft.edgemac", "steamhelper",
                                     "steamwebhelper", "launcher", "discord", "org.mozilla")) or
            token in ("com.valvesoftware.steam", "com.apple.games")):
        return False
    if bundle and bundle in extra:
        return True
    if "/steamapps/common/" in path.lower() and "/contents/frameworks/" not in path.lower():
        return True
    try:
        # Read the app category only, never window titles or user documents.
        with open(os.path.join(path, "Contents", "Info.plist"), "rb") as f:
            category = plistlib.load(f).get("LSApplicationCategoryType", "")
        return (category == "public.app-category.games" or
                (category.startswith("public.app-category.") and category.endswith("-games")))
    except (OSError, ValueError, AttributeError):
        return False


class Foreground:
    """Identify a foreground game through public macOS app metadata."""
    def __init__(self, extra):
        self.extra = extra
        self.last = self.pid = None
        self.appkit = C.CDLL("/System/Library/Frameworks/AppKit.framework/AppKit")
        self.objc = C.CDLL("/usr/lib/libobjc.A.dylib")
        self.cf = C.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
        self.mode = C.c_void_p.in_dll(self.cf, "kCFRunLoopDefaultMode")
        self.cf.CFRunLoopRunInMode.argtypes = [C.c_void_p, C.c_double, C.c_ubyte]
        self.cls = self.objc.objc_getClass
        self.sel = self.objc.sel_registerName
        self.cls.restype = self.sel.restype = C.c_void_p
        self.send = C.CFUNCTYPE(C.c_void_p, C.c_void_p, C.c_void_p)(("objc_msgSend", self.objc))
        self.identifier = C.CFUNCTYPE(C.c_int, C.c_void_p, C.c_void_p)(("objc_msgSend", self.objc))

    def string(self, value):
        raw = self.send(value, self.sel(b"UTF8String"))
        return C.string_at(raw).decode("utf-8", "replace") if raw else ""

    def active_game(self):
        pool = self.send(self.cls(b"NSAutoreleasePool"), self.sel(b"new"))
        try:
            self.cf.CFRunLoopRunInMode(self.mode, 0.001, 0)
            workspace = self.send(self.cls(b"NSWorkspace"), self.sel(b"sharedWorkspace"))
            app = self.send(workspace, self.sel(b"frontmostApplication"))
            pid = self.identifier(app, self.sel(b"processIdentifier"))
            if pid != self.last:
                self.last, self.pid = pid, None
                if pid > 0:
                    url = self.send(app, self.sel(b"bundleURL"))
                    path = self.string(self.send(url, self.sel(b"path")))
                    bundle = self.string(self.send(app, self.sel(b"bundleIdentifier")))
                    if path and is_game(path, bundle, self.extra):
                        self.pid = pid
            return self.pid
        finally:
            self.send(pool, self.sel(b"drain"))


def presented_fps(sample, pid):
    """Use only the busiest presenting layer. Never count skipped drawables."""
    if sample.get("PID") != pid or abs(time.time() - sample.get("Timestamp", 0)) > 5:
        return None
    fps = []
    for layer in sample.get("Layers", []):
        stats = layer.get("Performance Stats", {}).get("Presented Frame Stats", {})
        rate = stats.get("FPS")
        if (isinstance(rate, (int, float)) and 0 < rate <= 1000
                and stats.get("Frame Count", 0) > 0):
            fps.append(rate)
    return max(1, round(max(fps))) if fps else None


class Listener:
    def __init__(self, pid):
        self.pid = pid
        self.buffer = b""
        self.latest = None
        self.at = 0
        # macOS 27.2 can pretty-print concatenated JSON despite the NDJSON flag.
        # Avoid waiting several seconds for the child's stdout buffer to fill.
        self.child = subprocess.Popen(
            [TRACE, "listen", "--json", "--pid", str(pid)],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            env={**os.environ, "NSUnbufferedIO": "YES"})
        os.set_blocking(self.child.stdout.fileno(), False)

    def poll(self):
        if self.child.poll() is not None:
            return None
        chunk = self.child.stdout.read(512 * 1024)
        if chunk:
            self.buffer += chunk
            if len(self.buffer) > 1024 * 1024:
                self.buffer = b""
                self.latest = None
            try:
                text = self.buffer.decode("utf-8").lstrip()
            except UnicodeDecodeError:
                return None
            while text:
                try:
                    record, end = json.JSONDecoder().raw_decode(text)
                except json.JSONDecodeError:
                    break  # Wait for the rest of the record.
                text = text[end:].lstrip()
                try:
                    self.latest = presented_fps(record, self.pid)
                except (TypeError, ValueError, AttributeError):
                    self.latest = None
                self.at = time.monotonic()
            self.buffer = text.encode("utf-8")
        return self.latest if time.monotonic() - self.at < 3.5 else None

    def close(self):
        if self.child.poll() is None:
            self.child.terminate()
            try:
                self.child.wait(timeout=0.5)
            except subprocess.TimeoutExpired:
                self.child.kill()
                self.child.wait()
        self.child.stdout.close()


def run(extra):
    foreground = Foreground(extra) if os.access(TRACE, os.X_OK) else None
    listener = None
    previous = None
    try:
        while True:
            tick = time.monotonic()
            pid = foreground.active_game() if foreground else None
            if previous != pid:
                previous = pid
                if listener:
                    listener.close()
                    listener = None
                if pid:
                    try:
                        listener = Listener(pid)
                    except OSError:
                        pass
            fps = listener.poll() if listener else None
            print(json.dumps({"fps": fps}, separators=(",", ":")), flush=True)
            time.sleep(max(0, tick + 1 - time.monotonic()))
    finally:
        if listener:
            listener.close()


def stop(*_):
    raise SystemExit(0)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--game-bundle", action="append", default=[])
    options = args.parse_args()
    signal.signal(signal.SIGTERM, stop)
    try:
        run(set(options.game_bundle))
    except BrokenPipeError:
        os._exit(0)

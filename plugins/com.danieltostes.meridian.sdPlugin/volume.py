#!/usr/bin/python3
"""Default CoreAudio controls. Read-only unless a valid dial command arrives."""
import ctypes as C
import json
import math
import os
import select
import sys
import time

U32 = C.c_uint32
Float = C.c_float
Addr = U32 * 3  # AudioObjectPropertyAddress: selector, scope, element
audio = C.CDLL('/System/Library/Frameworks/CoreAudio.framework/CoreAudio')
audio.AudioObjectHasProperty.restype = C.c_uint8
audio.AudioObjectHasProperty.argtypes = [U32, C.POINTER(Addr)]
audio.AudioObjectIsPropertySettable.argtypes = [U32, C.POINTER(Addr), C.POINTER(C.c_uint8)]
shared = [U32, C.POINTER(Addr), U32, C.c_void_p]
audio.AudioObjectGetPropertyData.argtypes = shared + [C.POINTER(U32), C.c_void_p]
audio.AudioObjectSetPropertyData.argtypes = shared + [U32, C.c_void_p]


def address(selector, scope='glob'):
    return Addr(int.from_bytes(selector.encode('ascii'), 'big'),
                int.from_bytes(scope.encode('ascii'), 'big'), 0)


routes = {'mic': (address('dIn '), 'inpt'), 'output': (address('dOut'), 'outp')}
offline = {'level': 0, 'muted': False, 'available': False}


def read(device, addr, kind=U32, writable=False):
    p = C.byref(addr)
    if not audio.AudioObjectHasProperty(device, p):
        return None
    if writable:
        flag = C.c_uint8()
        if audio.AudioObjectIsPropertySettable(device, p, C.byref(flag)) or not flag.value:
            return None
    value = kind()
    size = U32(C.sizeof(value))
    if audio.AudioObjectGetPropertyData(device, p, 0, None, C.byref(size), C.byref(value)):
        return None
    return value.value if size.value == C.sizeof(value) else None


def write(device, addr, value):
    err = audio.AudioObjectSetPropertyData(device, C.byref(addr), 0, None,
                                           C.sizeof(value), C.byref(value))
    if err:
        print('CoreAudio control failed: ' + str(err), file=sys.stderr, flush=True)
    return not err


def current(name):
    # Resolve at action time too: switching headset must never adjust an old device.
    selector, scope = routes[name]
    device = read(1, selector)  # kAudioObjectSystemObject
    if not device or read(device, address('livn')) == 0:
        return None
    mute = address('mute', scope)
    flag = read(device, mute, U32, writable=True)
    # Reducing input gain to 0 is not a substitute for muting a microphone.
    if flag is None:
        return None
    for selector in ('volm', 'vmvc'):  # scalar or CoreAudio virtual main volume
        volume = address(selector, scope)
        level = read(device, volume, Float, writable=True)
        if level is not None and math.isfinite(level) and 0 <= level <= 1:
            return device, volume, mute, {'level': round(level * 100),
                                         'muted': bool(flag), 'available': True}
    return None


class Controls:
    def __init__(self):
        self.pending = {}
        self.last = {}

    def command(self, cmd):
        if not isinstance(cmd, dict) or cmd.get('id') not in ('mic', 'output'):
            return
        name, op, ticks = cmd['id'], cmd.get('op'), cmd.get('ticks')
        route = current(name)
        if route is None:
            return
        device, volume, mute, state = route
        if op == 'toggle':
            field, addr, kind = 'muted', mute, U32
        elif op == 'rotate' and type(ticks) is int and ticks:
            field, addr, kind = 'level', volume, Float
        else:
            return
        # CoreAudio property writes can be asynchronous. Accumulate quick turns
        # until read-back catches up. Only actual hardware values are displayed.
        now = time.monotonic()
        key = (name, field)
        target = state[field]
        previous = self.pending.get(key)
        if previous and previous[0] == device and now < previous[2]:
            target = previous[1]
        target = (not target) if field == 'muted' else min(100, max(0, target + ticks * 3))
        value = kind(target if field == 'muted' else target / 100.)
        if read(1, routes[name][0]) == device and write(device, addr, value):
            self.pending[key] = (device, target, now + 0.25)

    def publish(self):
        for name in routes:
            route = current(name)
            state = route[3] if route else offline
            for field in ('muted', 'level'):
                key = (name, field)
                pending = self.pending.get(key)
                if pending and (not route or pending[0] != route[0] or
                                state[field] == pending[1] or time.monotonic() >= pending[2]):
                    self.pending.pop(key, None)
            if self.last.get(name) != state:
                print(json.dumps({'id': name, **state}), flush=True)
                self.last[name] = state


def main():
    ctl = Controls()
    partial = b''
    while True:
        ctl.publish()
        ready, _, _ = select.select([0], [], [], 0.035 if ctl.pending else 0.4)
        if not ready:
            continue
        data = os.read(0, 16384)
        if not data:
            return
        *lines, partial = (partial + data).split(b'\n')
        if len(partial) > 1024:
            return
        for line in lines:
            try:
                ctl.command(json.loads(line))
            except (UnicodeError, ValueError):
                pass


if __name__ == '__main__':
    try:
        main()
    except BrokenPipeError:
        os._exit(0)

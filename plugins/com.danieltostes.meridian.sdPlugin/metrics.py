#!/usr/bin/env python3
"""macOS dashboard sampler. Emit one newline-delimited JSON record a second."""
import ctypes as C
import json
import os
import signal
import socket
import struct
import time

import mac_sensors


lib = C.CDLL(None)
host = lib.mach_host_self()
page_size = os.sysconf("SC_PAGE_SIZE")
total_pages = os.sysconf("SC_PHYS_PAGES")
total_gb = total_pages * page_size / (1 << 30)


def cpu_ticks():
    # HOST_CPU_LOAD_INFO returns aggregate user, system, idle, nice ticks.
    ticks = (C.c_uint32 * 4)()
    count = C.c_uint32(4)
    if lib.host_statistics(host, 3, ticks, C.byref(count)) == 0 and count.value == 4:
        return tuple(ticks)


def cpu_percent(before, after):
    if before and after:
        delta = [(b - a) & 0xFFFFFFFF for a, b in zip(before, after)]
        total = sum(delta)
        if total:
            return round(100 * (total - delta[2]) / total, 1)


def memory():
    # HOST_VM_INFO64, word offsets from <mach/vm_statistics.h>.
    # Approximate Activity Monitor's memory used, excluding cached files.
    vm = (C.c_uint32 * 128)()
    count = C.c_uint32(len(vm))
    if lib.host_statistics64(host, 4, vm, C.byref(count)) or count.value < 36:
        return None, None
    wired, purgeable, compressed, anonymous = vm[3], vm[22], vm[32], vm[35]
    used = min(total_pages, max(0, wired + compressed + anonymous - purgeable))
    return round(100 * used / total_pages, 1), round(used * page_size / (1 << 30), 2)


def network_counters():
    # Darwin NET_RT_IFLIST2. Sum only physical Ethernet/Wi-Fi en* adapters.
    # This excludes loopback, tunnels, and most duplicate VPN traffic.
    mib = (C.c_int * 6)(4, socket.AF_ROUTE, 0, 0, 6, 0)
    size = C.c_size_t()
    if lib.sysctl(mib, len(mib), None, C.byref(size), None, 0):
        return {}
    buffer = C.create_string_buffer(size.value)
    if lib.sysctl(mib, len(mib), buffer, C.byref(size), None, 0):
        return {}
    result = {}
    pos = 0
    while pos + 14 <= size.value:
        # if_msghdr2, followed by if_data64 as defined in <net/if.h>.
        length, kind, index = struct.unpack_from("<HxB8xH", buffer, pos)
        if length < 4 or pos + length > size.value:
            break
        if kind == 0x12 and length >= 112:  # RTM_IFINFO2
            try:
                name = socket.if_indextoname(index)
            except OSError:
                name = ""
            if name.startswith("en") and name[2:].isdigit():
                # ifi_ibytes and ifi_obytes are 64-bit counters, in bytes.
                result[name] = struct.unpack_from("<QQ", buffer, pos + 96)
        pos += length
    return result


def network_rates(previous, current, seconds):
    shared = previous.keys() & current.keys()
    if not shared or seconds <= 0 or seconds > 5:
        return None, None

    def mbps(i):
        added = sum(max(0, current[k][i] - previous[k][i]) for k in shared)
        return round(added * 8 / seconds / 1_000_000, 3)

    return mbps(0), mbps(1)


def run():
    old_ticks = cpu_ticks()
    old_net = network_counters()
    previous = time.monotonic()
    deadline = previous + 0.25  # Gather an initial CPU and throughput interval.
    while True:
        time.sleep(max(0, deadline - time.monotonic()))
        now = time.monotonic()
        ticks = cpu_ticks()
        net = network_counters()
        cpu = cpu_percent(old_ticks, ticks) if now - previous <= 5 else None
        down, up = network_rates(old_net, net, now - previous)
        old_ticks, old_net, previous = ticks, net, now
        ram, ram_gb = memory()
        battery, plugged = mac_sensors.battery()
        data = {
            "cpu": cpu, "ram": ram, "ramGB": ram_gb, "ramTotalGB": total_gb,
            "up": up, "down": down, "battery": battery, "plugged": plugged,
            "fps": None,  # No game-specific frame source. Display refresh is not FPS.
            **mac_sensors.snapshot(),
        }
        print(json.dumps(data, separators=(",", ":"), allow_nan=False), flush=True)
        deadline += 1
        if deadline <= time.monotonic():  # Skip missed samples after a sleep/wake.
            deadline = time.monotonic() + 1


def stop(*_):
    raise SystemExit(0)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, stop)
    try:
        run()
    except BrokenPipeError:
        # Discard pending bytes so Python's final flush cannot retry a closed pipe.
        os._exit(0)

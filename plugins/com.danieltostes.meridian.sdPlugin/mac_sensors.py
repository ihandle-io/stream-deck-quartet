#!/usr/bin/env python3
"""Read-only Apple silicon snapshot. Missing readings become JSON null."""
import ctypes as C
from functools import lru_cache
import json
import struct


# Base M4 sensor map: https://github.com/sebhildebrandt/macos-smc/blob/main/docs/smc-keys.md
CPU = "Tp01 Tp05 Tp09 Tp0D Tp0V Tp0Y Tp0b Tp0e Te05 Te0S Te09 Te0H".split()
GPU = "Tg0G Tg0H Tg0K Tg0L Tg0d Tg0e Tg0j Tg0k".split()

lib = C.CDLL(None)
io = C.CDLL("/System/Library/Frameworks/IOKit.framework/IOKit")
cf = C.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
ptr = C.c_void_p
io.IOServiceMatching.restype = ptr
io.IORegistryEntryCreateCFProperty.restype = ptr
cf.CFStringCreateWithCString.restype = ptr
cf.CFDictionaryGetValue.restype = ptr
cf.CFGetTypeID.restype = cf.CFNumberGetTypeID.restype = C.c_ulong
cf.CFBooleanGetTypeID.restype = cf.CFDictionaryGetTypeID.restype = C.c_ulong
cf.CFNumberGetValue.restype = cf.CFBooleanGetValue.restype = C.c_ubyte


@lru_cache(maxsize=1)
def _base_m4():
    name = C.create_string_buffer(128)
    size = C.c_size_t(len(name))
    return (lib.sysctlbyname(b"machdep.cpu.brand_string", name, C.byref(size), None, 0) == 0
            and name.value == b"Apple M4")


def _service(name):
    match = io.IOServiceMatching(name)
    return io.IOServiceGetMatchingService(0, ptr(match)) if match else 0


@lru_cache(maxsize=None)
def _key(name):
    # Four constant CFString keys retained for the process lifetime.
    return ptr(cf.CFStringCreateWithCString(None, name, 0x08000100))


def _property(service, key, nested=None):
    """Read an IORegistry number/boolean without spawning ioreg for each sample."""
    entry = _service(service)
    if not entry:
        return None
    try:
        prop = io.IORegistryEntryCreateCFProperty(entry, _key(key), None, 0)
    finally:
        io.IOObjectRelease(entry)
    if not prop:
        return None
    try:
        value = ptr(prop)
        if nested:
            if cf.CFGetTypeID(value) != cf.CFDictionaryGetTypeID():
                return None
            value = ptr(cf.CFDictionaryGetValue(value, _key(nested)))
            if not value:
                return None
        kind = cf.CFGetTypeID(value)
        if kind == cf.CFBooleanGetTypeID():
            return bool(cf.CFBooleanGetValue(value))
        if kind == cf.CFNumberGetTypeID():
            number = C.c_double()
            if cf.CFNumberGetValue(value, 6, C.byref(number)):  # kCFNumberFloat64Type
                return number.value
    finally:
        cf.CFRelease(ptr(prop))


def _read_celsius(port, key):
    # AppleSMC's 80-byte struct: https://github.com/yolo-labz/fand/blob/main/docs/SMC-PROTOCOL.md
    request = C.create_string_buffer(80)
    request[:4] = key.encode("ascii")[::-1]
    for command in (9, 5):  # get key metadata, then read the value
        request[42] = command
        reply = C.create_string_buffer(80)
        size = C.c_size_t(80)
        error = io.IOConnectCallStructMethod(port, 2, request, C.c_size_t(80), reply, C.byref(size))
        if error or size.value != 80 or reply[40] != b"\0":
            return None
        if command == 9:
            if reply[32:36][::-1] != b"flt " or int.from_bytes(reply[28:32], "little") != 4:
                return None
            request[28:40] = reply[28:40]
    value = struct.unpack_from("<f", reply, 48)[0]
    return value if 0 < value < 150 else None


def temperatures():
    """Return the hottest valid sensor per group in °C, not a time average."""
    if not _base_m4():
        return None, None
    task = C.c_uint32.in_dll(lib, "mach_task_self_")
    port = C.c_uint32()
    service = _service(b"AppleSMC")
    if not service:
        return None, None
    try:
        if io.IOServiceOpen(service, task, 0, C.byref(port)):
            return None, None
    finally:
        io.IOObjectRelease(service)

    def hottest(keys):
        readings = (_read_celsius(port, key) for key in keys)
        peak = max((x for x in readings if x is not None), default=None)
        return round(peak, 1) if peak is not None else None

    try:
        return hottest(CPU), hottest(GPU)
    finally:
        io.IOServiceClose(port)


def gpu_usage():
    """IOAccelerator's current device utilization percentage."""
    value = _property(b"IOAccelerator", b"PerformanceStatistics", b"Device Utilization %")
    return value if value is not None and 0 <= value <= 100 else None


def battery():
    """AppleSmartBattery reports the displayed percentage and connection to AC."""
    value = _property(b"AppleSmartBattery", b"CurrentCapacity")
    plugged = _property(b"AppleSmartBattery", b"ExternalConnected")
    return (round(value) if value is not None and 0 <= value <= 100 else None,
            None if plugged is None else bool(plugged))


def snapshot():
    result = {"cpuTemp": None, "gpuTemp": None, "gpu": None}
    try:
        result["cpuTemp"], result["gpuTemp"] = temperatures()
    except (OSError, ValueError, AttributeError):
        pass
    try:
        result["gpu"] = gpu_usage()
    except (OSError, ValueError, AttributeError):
        pass
    return result


if __name__ == "__main__":
    print(json.dumps(snapshot(), allow_nan=False))

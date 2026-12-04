"""Independent test-only envelope/record tools, using SPEC.md rather than codec.py."""

import struct
import zlib


def field(number, kind, payload, flags=0):
    return struct.pack("<HBBI", number, kind, flags, len(payload)) + payload


def record(*fields):
    return struct.pack("<I", len(fields)) + b"".join(fields)


def decimal(coefficient, scale=0):
    return struct.pack("<qB", coefficient, scale)


def records(*items):
    return struct.pack("<I", len(items)) + b"".join(
        struct.pack("<I", len(item)) + item for item in items
    )


def envelope(sections, major=1, minor=0):
    body = b"".join(
        struct.pack(
            "<4sHHQII", code.encode("ascii"), version, flags, len(payload), zlib.crc32(payload), 0
        )
        + payload
        for code, version, flags, payload in sections
    )
    header = struct.pack(
        "<4sBBHQIIQII",
        b"RCPB",
        major,
        minor,
        40,
        len(body) + 40,
        len(sections),
        0,
        0,
        zlib.crc32(body),
        0,
    )
    return header[:36] + struct.pack("<I", zlib.crc32(header[:36])) + body


def repair_outer(data):
    out = bytearray(data)
    struct.pack_into("<I", out, 32, zlib.crc32(out[40:]))
    struct.pack_into("<I", out, 36, zlib.crc32(out[:36]))
    return bytes(out)


def sections(data):
    assert data[:4] == b"RCPB"
    assert len(data) == struct.unpack_from("<Q", data, 8)[0]
    assert zlib.crc32(data[:36]) == struct.unpack_from("<I", data, 36)[0]
    assert zlib.crc32(data[40:]) == struct.unpack_from("<I", data, 32)[0]
    result = []
    offset = 40
    for _ in range(struct.unpack_from("<I", data, 16)[0]):
        code, version, flags, length, crc, reserved = struct.unpack_from("<4sHHQII", data, offset)
        assert reserved == 0
        payload = data[offset + 24 : offset + 24 + length]
        assert len(payload) == length
        assert zlib.crc32(payload) == crc
        result.append((code.decode("ascii"), version, flags, payload))
        offset += 24 + length
    assert offset == len(data)
    return result


def replace(data, code, payload, *, version=None, flags=None):
    parts = sections(data)
    out = [
        (key, ver if version is None else version, flag if flags is None else flags, payload)
        if key == code
        else (key, ver, flag, part)
        for key, ver, flag, part in parts
    ]
    return envelope(out, major=data[4], minor=data[5])


def fields(payload):
    """Independent shallow record reader used to check canonical wire output."""
    count = struct.unpack_from("<I", payload)[0]
    result = {}
    offset = 4
    for _ in range(count):
        number, kind, flags, length = struct.unpack_from("<HBBI", payload, offset)
        assert flags == 0 and number not in result
        value = payload[offset + 8 : offset + 8 + length]
        assert len(value) == length
        result[number] = kind, value
        offset += 8 + length
    assert offset == len(payload)
    return result

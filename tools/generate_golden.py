"""Independent SPEC.md vector construction. Intentionally does not import rcpb.

Generator code: Apache-2.0. Generated original fixture bytes: CC0-1.0.
Run with --write only after reviewing intended compatibility changes.
"""

import argparse
import hashlib
import struct
import zlib
from pathlib import Path


def record(fields: list[tuple[int, int, bytes]]) -> bytes:
    return struct.pack("<I", len(fields)) + b"".join(
        struct.pack("<HBBI", number, kind, 0, len(data)) + data for number, kind, data in fields
    )


def decimal(coefficient: int, scale: int = 0) -> bytes:
    return struct.pack("<qB", coefficient, scale)


def envelope(sections: list[tuple[str, int, int, bytes]], minor: int = 0) -> bytes:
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
        1,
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


def vectors() -> dict[str, bytes]:
    text = lambda value: value.encode("utf-8")  # noqa: E731
    meta = record(
        [
            (1, 1, text("golden.tea")),
            (2, 1, text("Tea")),
            (3, 1, b""),
            (4, 1, b""),
            (7, 1, b""),
            (8, 6, struct.pack("<I", 0)),
            (9, 1, b""),
            (12, 1, b""),
            (13, 1, b""),
            (14, 1, b""),
            (15, 2, struct.pack("<Q", 1)),
        ]
    )
    empty = record([(1, 7, struct.pack("<I", 0))])
    yild = record([(1, 3, decimal(1)), (4, 7, struct.pack("<I", 0))])
    sections = [
        ("META", 1, 1, meta),
        ("INGR", 1, 1, empty),
        ("STEP", 1, 1, empty),
        ("YILD", 1, 1, yild),
    ]
    ingredient = record(
        [
            (1, 1, b"leaf"),
            (2, 1, text("Thé 🍵")),
            (3, 3, decimal(125, 1)),
            (4, 1, b"g"),
            (5, 1, b""),
            (6, 1, b""),
            (7, 4, b"\x00"),
            (8, 7, struct.pack("<I", 0)),
        ]
    )
    ingr = record([(1, 7, struct.pack("<II", 1, len(ingredient)) + ingredient)])
    exact_sections = [sections[0], ("INGR", 1, 1, ingr), *sections[2:]]
    return {
        "minimal": envelope(sections),
        "exact-quantity": envelope(exact_sections),
        "future-optional": envelope([*sections, ("XTRA", 7, 0, b"\x00\xffRCPB\x01\x02")], minor=3),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Explicitly replace frozen vectors")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1] / "tests" / "golden"
    output = vectors()
    for name, data in output.items():
        print(f"{hashlib.sha256(data).hexdigest()}  {name}.rcpb  ({len(data)} bytes)")
    if args.write:
        root.mkdir(parents=True, exist_ok=True)
        for name, data in output.items():
            (root / f"{name}.rcpb").write_bytes(data)
            (root / f"{name}.hex").write_text(data.hex(" ") + "\n", encoding="ascii")
        (root / "SHA256SUMS").write_text(
            "".join(
                f"{hashlib.sha256(data).hexdigest()}  {name}.rcpb\n"
                for name, data in output.items()
            ),
            encoding="ascii",
        )


if __name__ == "__main__":
    main()

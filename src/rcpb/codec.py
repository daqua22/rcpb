"""Native RCPB v1 envelope and typed-record codec; no object deserialization hooks."""

import os
import struct
import tempfile
import zlib
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

from . import model as m
from .errors import CompatibilityError, LimitError, ValidationError
from .limits import DEFAULT_LIMITS, Limits
from .numbers import decimal_parts, decimal_value
from .schema import (
    REQUIRED,
    RS,
    SCHEMAS,
    SECTIONS,
    TS,
    B,
    D,
    Embedded,
    Field,
    Items,
    R,
    T,
    U,
    X,
    list_schema,
)
from .validation import FOURCC, require, validate_recipe

HEADER = struct.Struct("<4sBBHQIIQII")
SECTION = struct.Struct("<4sHHQII")
FIELD = struct.Struct("<HBBI")
U32 = struct.Struct("<I")
U64 = struct.Struct("<Q")
DECIMAL = struct.Struct("<qB")


@dataclass(frozen=True)
class SectionInfo:
    code: str
    version: int
    required: bool
    offset: int
    payload_length: int
    checksum: int


@dataclass(frozen=True)
class FileInfo:
    major: int
    minor: int
    file_length: int
    sections: tuple[SectionInfo, ...]


@dataclass
class _Budget:
    limits: Limits
    files: int = 0
    bytes: int = 0
    images: int = 0

    def file(self, size: int, depth: int) -> None:
        if size > self.limits.max_file_bytes:
            raise LimitError("file size limit exceeded")
        if depth > self.limits.max_embed_depth:
            raise LimitError("embedded recipe depth exceeded")
        self.files += 1
        self.bytes += size
        if self.files > self.limits.max_recipes or self.bytes > self.limits.max_total_bytes:
            raise LimitError("aggregate recipe count or byte limit exceeded")


class _Cursor:
    def __init__(self, data: bytes | memoryview) -> None:
        self.data = memoryview(data)
        self.pos = 0

    @property
    def remaining(self) -> int:
        return len(self.data) - self.pos

    def take(self, size: int) -> memoryview:
        require(0 <= size <= self.remaining, "truncated or invalid length")
        result = self.data[self.pos : self.pos + size]
        self.pos += size
        return result

    def count(self, limit: int, minimum: int) -> int:
        count = U32.unpack(self.take(4))[0]
        if count > limit:
            raise LimitError("field or list count limit exceeded")
        require(count <= self.remaining // minimum, "count exceeds remaining data")
        return int(count)

    def end(self) -> None:
        require(self.remaining == 0, "trailing bytes in record, list, or file")


def _text(data: memoryview, limits: Limits) -> str:
    if len(data) > limits.max_text_bytes:
        raise LimitError("text length exceeded")
    try:
        return bytes(data).decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise ValidationError("invalid UTF-8") from exc


def _decode_record(
    data: bytes | memoryview,
    schema: tuple[Field, ...],
    budget: _Budget,
    depth: int = 0,
    cls: type[Any] | None = None,
) -> dict[str, Any]:
    limits = budget.limits
    if depth > limits.max_record_depth:
        raise LimitError("record nesting depth exceeded")
    cursor = _Cursor(data)
    count = cursor.count(limits.max_fields, 8)
    known = {field.id: field for field in schema}
    seen: set[int] = set()
    result: dict[str, Any] = {}
    for _ in range(count):
        number, kind, flags, length = FIELD.unpack(cursor.take(8))
        require(number > 0 and number not in seen, "zero or duplicate field ID")
        require(flags & ~1 == 0, "reserved field flags set")
        seen.add(number)
        value = cursor.take(length)
        field = known.get(number)
        if field is None:
            if flags & 1:
                raise CompatibilityError(f"unknown required field {number}")
            continue
        require(kind == field.kind, f"wrong field kind for {field.name}")
        if kind == T:
            result[field.name] = _text(value, limits)
        elif kind == U:
            require(length == 8, "unsigned field must be 8 bytes")
            result[field.name] = U64.unpack(value)[0]
        elif kind == D:
            require(length == 9, "decimal field must be 9 bytes")
            coefficient, scale = DECIMAL.unpack(value)
            require(
                scale <= 9 and (scale == 0 or coefficient % 10 != 0),
                "invalid or noncanonical decimal",
            )
            result[field.name] = decimal_value(
                Decimal((int(coefficient < 0), tuple(map(int, str(abs(coefficient)))), -scale))
            )
        elif kind == B:
            require(length == 1 and value[0] in (0, 1), "invalid boolean")
            result[field.name] = bool(value[0])
        elif kind == X:
            if cls is m.Media and field.name == "data":
                if length > limits.max_image_bytes:
                    raise LimitError("embedded image exceeds size limit")
                budget.images += length
                if budget.images > limits.max_total_image_bytes:
                    raise LimitError("aggregate image limit exceeded")
            result[field.name] = bytes(value)
        elif kind == R:
            assert field.child is not None
            child = _decode_record(value, SCHEMAS[field.child], budget, depth + 1, field.child)
            result[field.name] = field.child(**child)
        elif kind in (TS, RS):
            sequence = _Cursor(value)
            n = sequence.count(limits.max_items, 4 if kind == TS else 8)
            items: list[Any] = []
            for _ in range(n):
                item_length = U32.unpack(sequence.take(4))[0]
                item = sequence.take(item_length)
                if kind == TS:
                    items.append(_text(item, limits))
                else:
                    assert field.child is not None
                    child = _decode_record(
                        item, SCHEMAS[field.child], budget, depth + 1, field.child
                    )
                    items.append(field.child(**child))
            sequence.end()
            result[field.name] = items
    cursor.end()
    for field in schema:
        require(not field.required or field.id in seen, f"missing required field {field.name}")
    return result


def _parse_envelope(
    data: bytes, limits: Limits
) -> tuple[int, list[tuple[SectionInfo, memoryview]]]:
    if len(data) > limits.max_file_bytes:
        raise LimitError("file size limit exceeded")
    require(len(data) >= HEADER.size, "truncated file header")
    magic, major, minor, header_length, length, count, flags, reserved, body_crc, header_crc = (
        HEADER.unpack_from(data)
    )
    require(magic == b"RCPB", "invalid RCPB magic")
    require(header_length == 40, "invalid header length")
    require(zlib.crc32(data[:36]) == header_crc, "header checksum mismatch")
    if major != 1:
        raise CompatibilityError(f"unsupported RCPB major version {major}")
    require(flags == 0 and reserved == 0, "reserved header fields set")
    require(length == len(data), "declared file length does not match input")
    if count > limits.max_sections:
        raise LimitError("section count limit exceeded")
    require(count >= 4, "missing required sections")
    cursor = _Cursor(memoryview(data)[40:])
    require(count <= cursor.remaining // 24, "section count exceeds file length")
    require(zlib.crc32(cursor.data) == body_crc, "body checksum mismatch")
    seen: set[str] = set()
    sections: list[tuple[SectionInfo, memoryview]] = []
    for _ in range(count):
        offset = cursor.pos + 40
        raw, version, section_flags, size, checksum, section_reserved = SECTION.unpack(
            cursor.take(24)
        )
        try:
            code = raw.decode("ascii")
        except UnicodeDecodeError as exc:
            raise ValidationError("invalid FourCC") from exc
        require(bool(FOURCC.fullmatch(code)), "invalid FourCC")
        require(code not in seen, "duplicate section")
        seen.add(code)
        require(section_flags & ~1 == 0 and section_reserved == 0, "reserved section fields set")
        if size > limits.max_section_bytes:
            raise LimitError("section payload limit exceeded")
        payload = cursor.take(size)
        require(zlib.crc32(payload) == checksum, f"{code} checksum mismatch")
        require(code not in REQUIRED or section_flags == 1, "core section must be marked required")
        sections.append(
            (SectionInfo(code, version, bool(section_flags & 1), offset, size, checksum), payload)
        )
    cursor.end()
    require(REQUIRED <= seen, "missing required sections")
    return minor, sections


def _decode_file(data: bytes, budget: _Budget, depth: int) -> m.Recipe:
    budget.file(len(data), depth)
    minor, sections = _parse_envelope(data, budget.limits)
    values: dict[str, Any] = {"format_minor": minor}
    values["required_sections"] = {
        info.code for info, _ in sections if info.required and info.code not in REQUIRED
    }
    unknown: list[m.UnknownSection] = []
    for info, payload in sections:
        if info.code not in SECTIONS or info.version != 1:
            if info.required:
                raise CompatibilityError(
                    f"unsupported required section {info.code} schema {info.version}"
                )
            unknown.append(m.UnknownSection(info.code, bytes(payload), info.version))
            continue
        attr, cls = SECTIONS[info.code]
        if info.code in ("META", "YILD"):
            values.update(_decode_record(payload, SCHEMAS[cls], budget, cls=cls))
        elif info.code == "PROF":
            values[attr] = cls(**_decode_record(payload, SCHEMAS[cls], budget, cls=cls))
        else:
            items = _decode_record(payload, list_schema(cls), budget)["items"]
            if info.code == "SUBR":
                items = [_decode_file(item.data, budget, depth + 1) for item in items]
            values[attr] = items
    values["unknown_sections"] = unknown
    return m.Recipe(**values)


def loads(data: bytes, *, limits: Limits = DEFAULT_LIMITS) -> m.Recipe:
    """Read and fully validate in-memory bytes under an explicit resource profile."""
    require(isinstance(data, bytes), "loads expects bytes")
    try:
        recipe = _decode_file(data, _Budget(limits), 0)
        validate_recipe(recipe, limits)
        return recipe
    except RecursionError as exc:
        raise LimitError("runtime recursion limit exceeded") from exc


def _append(buffer: bytearray, part: bytes, limit: int) -> None:
    if len(buffer) + len(part) > limit:
        raise LimitError("encoded payload exceeds size limit")
    buffer.extend(part)


def _encode_record(obj: Any, schema: tuple[Field, ...], limits: Limits, depth: int = 0) -> bytes:
    if depth > limits.max_record_depth:
        raise LimitError("record nesting depth exceeded")
    present = [field for field in schema if getattr(obj, field.name) is not None]
    if len(present) > limits.max_fields:
        raise LimitError("field count exceeded")
    buffer = bytearray(U32.pack(len(present)))
    for field in present:
        value = getattr(obj, field.name)
        if field.kind == T:
            encoded = value.encode("utf-8")
        elif field.kind == U:
            encoded = U64.pack(value)
        elif field.kind == D:
            encoded = DECIMAL.pack(*decimal_parts(value))
        elif field.kind == B:
            encoded = bytes((int(value),))
        elif field.kind == X:
            encoded = value
        elif field.kind == R:
            assert field.child is not None
            encoded = _encode_record(value, SCHEMAS[field.child], limits, depth + 1)
        elif field.kind in (TS, RS):
            sequence = bytearray(U32.pack(len(value)))
            for item in value:
                if field.kind == TS:
                    item_bytes = item.encode("utf-8")
                else:
                    assert field.child is not None
                    item_bytes = _encode_record(item, SCHEMAS[field.child], limits, depth + 1)
                _append(sequence, U32.pack(len(item_bytes)), limits.max_section_bytes)
                _append(sequence, item_bytes, limits.max_section_bytes)
            encoded = bytes(sequence)
        else:
            raise AssertionError("unregistered field kind")
        _append(buffer, FIELD.pack(field.id, field.kind, 0, len(encoded)), limits.max_section_bytes)
        _append(buffer, encoded, limits.max_section_bytes)
    return bytes(buffer)


def _section(code: str, version: int, required: bool, payload: bytes) -> bytes:
    return (
        SECTION.pack(
            code.encode("ascii"), version, int(required), len(payload), zlib.crc32(payload), 0
        )
        + payload
    )


def _encode_file(recipe: m.Recipe, budget: _Budget, depth: int) -> bytes:
    limits = budget.limits
    body = bytearray()
    codes: set[str] = set()
    for code, (attr, cls) in SECTIONS.items():
        if code in ("META", "YILD"):
            payload = _encode_record(recipe, SCHEMAS[cls], limits)
        elif code == "PROF":
            if recipe.professional is None:
                continue
            payload = _encode_record(recipe.professional, SCHEMAS[cls], limits)
        else:
            items = getattr(recipe, attr)
            if not items and code not in REQUIRED and code not in recipe.required_sections:
                continue
            if code == "SUBR":
                items = [Embedded(_encode_file(child, budget, depth + 1)) for child in items]
            payload = _encode_record(Items(items), list_schema(cls), limits)
        codes.add(code)
        _append(
            body,
            _section(code, 1, code in REQUIRED or code in recipe.required_sections, payload),
            limits.max_file_bytes - 40,
        )
    for unknown in recipe.unknown_sections:
        require(unknown.code not in codes, "duplicate section")
        codes.add(unknown.code)
        _append(
            body,
            _section(unknown.code, unknown.version, False, unknown.payload),
            limits.max_file_bytes - 40,
        )
    if len(codes) > limits.max_sections:
        raise LimitError("section count limit exceeded")
    budget.file(len(body) + 40, depth)
    prefix = HEADER.pack(
        b"RCPB", 1, recipe.format_minor, 40, len(body) + 40, len(codes), 0, 0, zlib.crc32(body), 0
    )
    return prefix[:36] + U32.pack(zlib.crc32(prefix[:36])) + body


def dumps(recipe: m.Recipe, *, limits: Limits = DEFAULT_LIMITS) -> bytes:
    """Encode a validated recipe; reject inexact or oversized results atomically."""
    try:
        validate_recipe(recipe, limits)
        data = _encode_file(recipe, _Budget(limits), 0)
        loads(data, limits=limits)
        return data
    except RecursionError as exc:
        raise LimitError("runtime recursion limit exceeded") from exc


def _read_bytes(path: str | os.PathLike[str], limits: Limits) -> bytes:
    with Path(path).open("rb") as stream:
        data = stream.read(limits.max_file_bytes + 1)
    if len(data) > limits.max_file_bytes:
        raise LimitError("file size limit exceeded")
    return data


def inspect_bytes(data: bytes, *, limits: Limits = DEFAULT_LIMITS) -> FileInfo:
    loads(data, limits=limits)
    minor, sections = _parse_envelope(data, limits)
    return FileInfo(1, minor, len(data), tuple(info for info, _ in sections))


class RCPBReader:
    loads = staticmethod(loads)

    @staticmethod
    def read(path: str | os.PathLike[str], *, limits: Limits = DEFAULT_LIMITS) -> m.Recipe:
        return loads(_read_bytes(path, limits), limits=limits)

    @staticmethod
    def inspect(path: str | os.PathLike[str], *, limits: Limits = DEFAULT_LIMITS) -> FileInfo:
        return inspect_bytes(_read_bytes(path, limits), limits=limits)


class RCPBWriter:
    dumps = staticmethod(dumps)

    @staticmethod
    def write(
        recipe: m.Recipe, path: str | os.PathLike[str], *, limits: Limits = DEFAULT_LIMITS
    ) -> None:
        """Validate before writing, then atomically replace the destination file."""
        data = dumps(recipe, limits=limits)
        destination = Path(path)
        temporary: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                dir=destination.parent, prefix=f".{destination.name}.", delete=False
            ) as stream:
                temporary = Path(stream.name)
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, destination)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)

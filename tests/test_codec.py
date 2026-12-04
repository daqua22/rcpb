import hashlib
import struct
import zlib
from decimal import Decimal
from pathlib import Path

import pytest

from rcpb import (
    CompatibilityError,
    Ingredient,
    Limits,
    RCPBError,
    RCPBReader,
    RCPBWriter,
    Recipe,
    UnknownSection,
    ValidationError,
    dumps,
    inspect_bytes,
    loads,
)
from rcpb.examples import example_recipes

from .wire_helpers import (
    decimal,
    envelope,
    field,
    fields,
    record,
    records,
    repair_outer,
    replace,
    sections,
)

GOLDEN = Path(__file__).parent / "golden"


@pytest.mark.parametrize("name", ["minimal", "exact-quantity", "future-optional"])
def test_frozen_vectors(name):
    data = (GOLDEN / f"{name}.rcpb").read_bytes()
    assert bytes.fromhex((GOLDEN / f"{name}.hex").read_text()) == data
    sums = dict(line.split()[::-1] for line in (GOLDEN / "SHA256SUMS").read_text().splitlines())
    assert hashlib.sha256(data).hexdigest() == sums[f"{name}.rcpb"]
    recipe = loads(data)
    assert recipe.id == "golden.tea"
    assert dumps(recipe) == data


def test_exact_wire_and_independent_decoder(golden):
    assert dumps(Recipe("Tea", id="golden.tea")) == golden
    assert golden[:8] == b"RCPB\x01\x00\x28\x00"
    assert zlib.crc32(b"123456789") == 0xCBF43926
    parts = sections(golden)
    assert [part[0] for part in parts] == ["META", "INGR", "STEP", "YILD"]
    assert fields(parts[0][3])[2] == (1, b"Tea")
    assert fields(parts[3][3])[1] == (3, decimal(1))
    data = (GOLDEN / "exact-quantity.rcpb").read_bytes()
    recipe = loads(data)
    assert recipe.ingredients[0].quantity == Decimal("12.5")
    assert recipe.ingredients[0].name == "Thé 🍵"
    assert decimal(125, 1) in data


@pytest.mark.parametrize("name", list(example_recipes()))
def test_all_real_examples(name):
    recipe = example_recipes()[name]
    data = dumps(recipe)
    assert loads(data) == recipe
    assert (Path(__file__).parents[1] / "examples" / f"{name}.rcpb").read_bytes() == data
    assert inspect_bytes(data).file_length == len(data)


@pytest.mark.parametrize("size", [0, 1, 3, 4, 6, 8, 16, 32, 39])
def test_short_header(golden, size):
    with pytest.raises(ValidationError):
        loads(golden[:size])


def test_every_truncation(golden):
    for cut in range(len(golden)):
        with pytest.raises(RCPBError):
            loads(golden[:cut])


@pytest.mark.parametrize(
    "offset,value", [(0, 0), (6, 39), (8, 0), (16, 0), (20, 1), (24, 1), (36, 0)]
)
def test_invalid_header(golden, offset, value):
    data = bytearray(golden)
    data[offset] = value
    if offset != 36:
        struct.pack_into("<I", data, 36, zlib.crc32(data[:36]))
    with pytest.raises(RCPBError):
        loads(bytes(data))


def test_versions(golden):
    with pytest.raises(CompatibilityError, match="major"):
        loads(envelope(sections(golden), major=2))
    future = envelope(sections(golden), minor=255)
    assert dumps(loads(future)) == future


def test_missing_duplicate_and_core_flags(golden):
    parts = sections(golden)
    for code in ("META", "INGR", "STEP", "YILD"):
        with pytest.raises(ValidationError, match="missing"):
            loads(envelope([part for part in parts if part[0] != code]))
    with pytest.raises(ValidationError, match="duplicate"):
        loads(envelope([*parts, parts[0]]))
    with pytest.raises(ValidationError, match="marked required"):
        loads(replace(golden, "META", parts[0][3], flags=0))


@pytest.mark.parametrize("offset,value", [(40, 0xFF), (46, 2), (60, 1)])
def test_invalid_section_header(golden, offset, value):
    data = bytearray(golden)
    data[offset] = value
    with pytest.raises(RCPBError):
        loads(repair_outer(data))


def test_corruption_at_each_checksum_layer(golden):
    data = bytearray(golden)
    data[-1] ^= 1
    with pytest.raises(ValidationError, match="body checksum"):
        loads(bytes(data))
    with pytest.raises(ValidationError, match="YILD checksum"):
        loads(repair_outer(data))
    data = bytearray(golden)
    data[4] ^= 1
    with pytest.raises(ValidationError, match="header checksum"):
        loads(bytes(data))


def test_section_lengths_and_trailing_bytes(golden):
    for length in (0, 1, len(golden), (1 << 64) - 1):
        data = bytearray(golden)
        struct.pack_into("<Q", data, 48, length)
        with pytest.raises(RCPBError):
            loads(repair_outer(data))
    with pytest.raises(ValidationError):
        loads(golden + b"trailing")


def test_unknown_sections(golden):
    extra = ("XTRA", 19, 0, b"\x00\xff\x01opaque\x00")
    data = envelope([*sections(golden), extra], minor=5)
    recipe = loads(data)
    assert recipe.unknown_sections == [UnknownSection("XTRA", extra[3], 19)]
    recipe.name = "Edited"
    assert loads(dumps(recipe)).unknown_sections == recipe.unknown_sections
    assert loads(dumps(recipe)).format_minor == 5
    with pytest.raises(CompatibilityError, match="required section XTRA"):
        loads(envelope([*sections(golden), ("XTRA", 1, 1, b"")]))


def test_future_known_optional_schema(golden):
    data = envelope([*sections(golden), ("NUTR", 2, 0, b"future")])
    assert dumps(loads(data)) == data
    with pytest.raises(CompatibilityError):
        loads(envelope([*sections(golden), ("NUTR", 2, 1, b"future")]))
    with pytest.raises(CompatibilityError):
        loads(replace(golden, "META", b"future", version=2))


def test_reordered_sections_fields_and_omitted_defaults(golden):
    meta = record(field(2, 1, b"Tea"), field(1, 1, b"golden.tea"))
    updated = replace(golden, "META", meta)
    assert dumps(loads(envelope(list(reversed(sections(updated)))))) == golden


def test_unknown_optional_and_required_fields(golden):
    meta = [field(1, 1, b"golden.tea"), field(2, 1, b"Tea")]
    data = replace(golden, "META", record(*meta, field(999, 255, b"opaque")))
    assert dumps(loads(data)) == golden  # optional fields are explicitly lossy
    with pytest.raises(CompatibilityError, match="unknown required field"):
        loads(replace(golden, "META", record(*meta, field(999, 255, b"", 1))))
    with pytest.raises(ValidationError, match="reserved field"):
        loads(replace(golden, "META", record(*meta, field(999, 255, b"", 2))))


@pytest.mark.parametrize(
    "meta",
    [
        record(field(1, 1, b"id"), field(1, 1, b"duplicate"), field(2, 1, b"Tea")),
        record(field(1, 1, b"id")),
        record(field(1, 1, b"id"), field(2, 1, b"\xff")),
        record(field(1, 1, b"id"), field(2, 2, b"Tea")),
        record(field(0, 1, b"id"), field(2, 1, b"Tea")),
        struct.pack("<I", 0xFFFFFFFF),
        struct.pack("<IHBBI", 1, 1, 1, 0, 0xFFFFFFFF),
    ],
)
def test_malformed_records(golden, meta):
    with pytest.raises(RCPBError):
        loads(replace(golden, "META", meta))


@pytest.mark.parametrize(
    "payload", [decimal(0, 1), decimal(120, 1), decimal(1, 10), b"short", decimal(-1), decimal(0)]
)
def test_invalid_decimal_and_yield(golden, payload):
    with pytest.raises(RCPBError):
        loads(replace(golden, "YILD", record(field(1, 3, payload))))


@pytest.mark.parametrize(
    "quantity",
    [
        "NaN",
        "Infinity",
        "-Infinity",
        "bad",
        "1e1000000",
        "1e-1000000",
        "9223372036854775808",
        "0.0000000001",
        0.5,
    ],
)
def test_invalid_decimal_inputs(quantity):
    with pytest.raises(ValidationError):
        Ingredient("Invalid", quantity, "g")


def test_decimal_normalization_and_boundaries():
    recipe = Recipe(
        "Boundary",
        id="boundary",
        ingredients=[
            Ingredient("Max", "9223372036854775807", "g", id="max"),
            Ingredient("Small", "0.000000001", "g", id="small"),
        ],
    )
    assert loads(dumps(recipe)) == recipe
    assert Ingredient("X", "1.2500", "g").quantity == Decimal("1.25")
    assert Ingredient("X", "-0", "g").quantity.as_tuple().sign == 0


def test_atomic_writer_and_reader(tmp_path):
    path = tmp_path / "tea.rcpb"
    RCPBWriter.write(Recipe("Tea", id="tea"), path)
    before = path.read_bytes()
    invalid = Recipe("Invalid", id="invalid", servings=0)
    with pytest.raises(RCPBError):
        RCPBWriter.write(invalid, path)
    assert path.read_bytes() == before
    assert RCPBReader.read(path).name == "Tea"
    assert RCPBReader.inspect(path).sections[0].offset == 40
    assert not list(tmp_path.glob(".*.rcpb.*"))


def test_writer_rejects_unknown_required_and_collisions():
    recipe = Recipe("Tea", id="tea", unknown_sections=[UnknownSection("XTRA", b"", required=True)])
    with pytest.raises(CompatibilityError):
        dumps(recipe)
    recipe.unknown_sections = [UnknownSection("META", b"")]
    with pytest.raises(ValidationError):
        dumps(recipe)


@pytest.mark.parametrize("value", [b"", b"\x02", b"\x00\x00"])
def test_invalid_boolean_scalars(golden, value):
    item = record(
        field(1, 1, b"a"),
        field(2, 1, b"Ingredient"),
        field(3, 3, decimal(1)),
        field(4, 1, b"g"),
        field(7, 4, value),
    )
    with pytest.raises(ValidationError, match="boolean"):
        loads(replace(golden, "INGR", record(field(1, 7, records(item)))))


@pytest.mark.parametrize("value", [b"", b"\x01", b"\x00" * 7, b"\x00" * 9])
def test_invalid_unsigned_width(golden, value):
    meta = record(field(1, 1, b"id"), field(2, 1, b"Tea"), field(15, 2, value))
    with pytest.raises(ValidationError, match="8 bytes"):
        loads(replace(golden, "META", meta))


def test_limits_count_actual_fields_not_omitted_defaults(golden):
    data = replace(golden, "META", record(field(1, 1, b"id"), field(2, 1, b"Tea")))
    assert loads(data, limits=Limits(max_fields=2)).name == "Tea"


def test_required_known_optional_sections_survive_edits(golden):
    data = envelope([*sections(golden), ("NUTR", 1, 1, record(field(1, 7, records())))])
    recipe = loads(data)
    assert recipe.required_sections == {"NUTR"}
    assert dumps(recipe) == data
    recipe.name = "Edited"
    assert loads(dumps(recipe)).required_sections == {"NUTR"}


def test_required_professional_section_needs_data():
    with pytest.raises(ValidationError, match="required PROF"):
        dumps(Recipe("Tea", required_sections={"PROF"}))

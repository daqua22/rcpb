---
title: "Binary layout"
description: "Understand the envelope, FourCC sections and typed records."
group: "Specification"
order: 10
---

This page is a guide. [SPEC.md](/docs/specification/) is the canonical normative
definition, including every field offset, schema and validation rule.

## File envelope

The first four bytes are ASCII `RCPB` (`52 43 50 42`). A 40-byte header records
major/minor versions, total length, section count, reserved fields and CRCs.
Multibyte numbers use explicit little-endian encoding. There is no padding.

Each section has a 24-byte header: FourCC, schema version, flags, payload length,
payload CRC-32 and a reserved field. The next section begins immediately after
the payload. Every FourCC must be unique within its file.

| Section | Content | Core requirement |
| --- | --- | --- |
| `META` | Recipe identity and metadata | Required |
| `INGR` | Ingredients | Required |
| `STEP` | Ordered instructions | Required |
| `YILD` | Yield and serving options | Required |
| `NUTR`, `ALLR`, `MEDI` | Nutrition, allergens, images | Optional |
| `EQPT`, `REFS`, `VARI` | Equipment, references, variations | Optional |
| `SUBR`, `PROF`, `EXTN` | Embedded recipes, kitchen data, extensions | Optional |

An author can mark a supported advanced section as required to understand. Readers
must preserve that requirement during edits, even when its list is empty.

## Typed records

Known section payloads contain typed records. A record starts with a u32 field
count. Each field has an eight-byte header containing its ID, kind, flags and byte
length, followed by its payload.

Kinds cover UTF-8 text, u64, exact decimal, boolean, nested record, text list,
record list and opaque bytes. There is no null kind: omitted optional fields use
their schema defaults. Duplicate IDs and trailing bytes are errors.

CRC-32 checks cover the header, body and individual section payloads. They detect
corruption and do not authenticate the author.

See [the envelope definition](/docs/specification/#2-envelope-and-byte-order) and
[primitive encodings](/docs/specification/#3-primitive-encodings), or download
[SPEC.md](/downloads/SPEC.md).

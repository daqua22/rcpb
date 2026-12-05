---
title: "Compatibility and editing"
description: "Handle future versions and optional data without silently deleting it."
group: "Specification"
order: 60
---

A wire 1.0 reader rejects other major versions. It accepts higher minor versions
when the envelope is unchanged and every required meaning is understood. The
minor byte is retained when the document is written again.

Minor revisions may add optional data. They cannot reinterpret existing fields,
remove requirements or change the envelope. Each defined section currently uses
schema version 1.

## Unknown sections

An unknown optional section, or an unsupported optional schema version, remains
opaque. Readers validate its framing and checksum, then preserve its FourCC,
version, flags and payload bytes for a supported edit/export round trip.

An unknown required section produces `CompatibilityError`. An unsupported schema
cannot replace a required core section. Known optional sections marked required
must retain their flags, including when their lists are empty.

Preserved bytes may become semantically stale after an edit. The viewer/editor
must disclose opaque data instead of implying it understands every section.

## Unknown fields

Unknown fields can also appear inside known records. Required unknown fields are
compatibility errors; optional unknown fields can be skipped safely. The Python
reference currently drops those optional fields on writing, a documented
limitation permitted by the specification.

The TypeScript editor contract is stricter: retain opaque record metadata during
supported edits, or reject an operation that cannot preserve it. Do not rebuild
an imported recipe from only the visible form fields. Keep nested record metadata,
`section_records` and `embedding_wire` with their owning records.

Changing a file can legitimately alter known payloads, order and checksums.
Preserving opaque data does not mean that every exported byte matches the input.
When an operation deliberately removes a record or stale declaration, explain
that removal before exporting rather than silently losing its contents.

See [versioning rules](/docs/specification/#8-compatibility-and-registration) and
[conformance tests](/docs/conformance/).

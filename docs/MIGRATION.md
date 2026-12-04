# Migration and compatibility

SPDX-License-Identifier: CC-BY-4.0

The starting repository was empty, with no commits or v0.1 source, fixtures, or
published byte layout. No v0.1 converter can therefore be implemented or claimed.
If an experimental v0.1 file is supplied later, document its actual layout, add
test vectors, and implement an explicit converter that reports lost data.

Wire major 1 rejects all other majors. Additive future minors keep the same
envelope and existing semantics. Unknown optional sections survive read/write
with exact payload, version and code; unsupported required sections fail.
Known section schemas from a future version are opaque if optional. Unknown
optional fields inside known sections are skipped and currently not preserved.
The reader retains the input minor version. Editors needing exact future-field
retention should retain original bytes or implement that capability explicitly.

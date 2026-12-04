# Golden vectors

SPDX-License-Identifier: CC-BY-4.0. Original vector bytes: CC0-1.0.

`tests/golden/minimal.rcpb` is canonical wire 1.0: recipe ID `golden.tea`, name
`Tea`, servings 1, revision 1, all other metadata defaults, empty ingredient/step
lists, no optional sections. Its `.hex` file contains every byte with spaces.

`exact-quantity.rcpb` adds ingredient ID `leaf`, name `Thé 🍵`, quantity exactly
12.5 g, optional false, empty notes/group/substitutions. This tests UTF-8 byte
lengths, signed-64 coefficient 125 and scale 1, record lists and their lengths.

`future-optional.rcpb` uses header minor 3 and adds optional section XTRA, schema
7, payload hex `00 ff 52 43 50 42 01 02`. It must round-trip even though that
section is opaque to a v1.0 reader. It does not imply a published v1.3 standard.

`SHA256SUMS` freezes all three files. `tools/generate_golden.py` constructs these
bytes independently using struct/zlib and SPEC.md field numbers, without importing
the reference codec. Tests compare known semantic content, exact canonical output,
text hex, hashes, CRC check vectors and an independent shallow envelope/record
reader. Tests never regenerate the fixtures.

For an intentional reviewed change, run `python tools/generate_golden.py --write`,
inspect the entire diff and update the specification and migration notes together.
These vectors are a starting conformance corpus, not proof of cross-language
interoperability or a comprehensive hostile-input corpus.

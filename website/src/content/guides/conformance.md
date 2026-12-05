---
title: "Conformance testing"
description: "Check another implementation against frozen bytes and independent readers."
group: "Developers"
order: 50
---

The specification is the contract. The Python library is a reference implementation,
and the TypeScript SDK supplies an independent implementation for interoperability
testing. Neither library's internal object representation defines the wire layout.

## Frozen vectors

| Vector | Purpose |
| --- | --- |
| [minimal.rcpb](/downloads/golden/minimal.rcpb) | Required sections, defaults, CRCs and canonical order |
| [exact-quantity.rcpb](/downloads/golden/exact-quantity.rcpb) | UTF-8 text, nested records and exactly 12.5 g |
| [future-optional.rcpb](/downloads/golden/future-optional.rcpb) | Higher minor version and preserved opaque section |

The source repository includes corresponding hex files and `SHA256SUMS` under
`tests/golden/`. A separate standard-library generator constructs the vectors
without importing the Python codec. Tests never rewrite them.

## Interoperability checks

1. Decode each frozen vector and compare its semantic fields.
2. Reproduce canonical vectors byte for byte.
3. Write a new file with Python and read it with TypeScript.
4. Write another with TypeScript and read it with Python.
5. Change supported data and verify opaque optional data survives the round trip.
6. Exercise quantities and u64 values beyond JavaScript Number's exact range.

Test malformed lengths, invalid UTF-8, duplicate fields/sections, unsupported
required semantics, reserved bits, wrong scalar widths and corrupted checksums.
Repair outer checksums when constructing deep malformed fixtures so the test
actually reaches the intended parser layer.

Include reference cycles, shared DAGs, excessive nesting, oversized assets and
calculation budgets. For nutrition, test missing versus explicit zero, density
requirements, final-only rounding and per-serving division of unrounded totals.

## Run the repository checks

```bash
npm test
npm run check
npm run test:browser
npm run build
python -m pytest
```

Install development dependencies first and use Python 3.12 or newer for Python
interoperability. Browser checks require the configured Playwright browsers.
See the root README for environment setup and test commands.

Read the [conformance requirements](/docs/specification/#9-hex-and-conformance-vectors).
Do not call an implementation conforming merely because it reads one sample file.

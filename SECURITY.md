# Security

SPDX-License-Identifier: CC-BY-4.0

The current candidates are Python 1.0.0rc1 and TypeScript 1.0.0-rc.1 / wire 1.0. No stable security
support or response-time guarantee has been established yet. Private reporting is enabled on GitHub:
[Report a vulnerability privately](https://github.com/daqua22/rcpb/security/advisories/new).
Do not post exploit details, personal recipe data, credentials or sensitive images
in public issues.

The parser treats all content as untrusted. It checks sizes before allocation,
validates CRCs, enforces list, graph and calculation budgets, rejects unsupported required
semantics, and never follows URIs, imports code, unpickles objects, decodes images,
or contacts remote services. Limits are explicit and configurable. The default
profile is in SPEC.md; a trusted caller raising it assumes additional resource use.

CRCs detect accidental corruption, not intentional tampering. The format does
not define authentication, encryption, compression, or signatures. Recipe text,
URIs, embedded assets and extension data must be escaped or sandboxed by consuming
applications. Accepted image signatures do not validate a complete image: image
libraries must independently enforce dimensions, decompression and memory limits.
Nutrition, allergen, storage and food-safety records are author declarations;
"verified" fields record claimed provenance, not a safety guarantee.

Tests include deterministic byte mutations and structurally valid hostile records.
These checks are not a security audit or sustained coverage-guided fuzz campaign.
See docs/RELEASE.md for the remaining stability gate.

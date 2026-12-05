---
title: "Security and privacy"
description: "Treat recipe bytes as untrusted input and keep local files local."
group: "Specification"
order: 70
---

RCPB data never needs executable code or a remote service to be read. Both SDKs
validate structure and resource use; applications must also handle rendered text,
links and decoded media safely.

## Parser boundaries

Check lengths and counts before allocating, slicing, iterating or recursing.
Validate all CRCs, scalar widths, UTF-8, reserved fields, required sections and
cross-references. A checksum detects corruption; it does not authenticate the
author or prevent deliberate tampering.

The default profile bounds files to 64 MiB, section payloads to 32 MiB, embedded
depth to eight levels and the recipe tree to 256 nodes. Additional limits cover
text, record depth, lists, images and aggregate bytes. Nutrition also has rational
bit, operation and report-expansion budgets.

Pass an explicit `Partial<Limits>` to TypeScript entry points when an application
needs a different profile. Python exposes the immutable `Limits` configuration.
Raising a limit accepts more resource use. A limit failure does not prove the file
is globally malformed.

## Browser boundaries

- Check upload size before calling `File.arrayBuffer()`.
- Render recipe strings as escaped text, never HTML.
- Treat source and reference URIs as inert text; never fetch them automatically.
- Allow only deliberate http/https link navigation.
- Bound image dimensions and decoding separately from compressed byte size.
- Keep private file contents out of URLs, console dumps, analytics and error reports.

The official viewer and editor process imported recipes locally. They do not
upload recipe contents or require an account. The public website, documentation
and example downloads are ordinary static network resources.

## Reporting an issue

Follow the repository's [SECURITY.md](https://github.com/daqua22/rcpb/blob/main/SECURITY.md).
GitHub private vulnerability reporting is enabled. Use
[the private reporting form](https://github.com/daqua22/rcpb/security/advisories/new).
Do not attach private recipes, credentials or sensitive images to a public issue.

The candidate has regression and malformed-input tests. This does not constitute
an external security audit or sustained coverage-guided fuzzing. See the
[normative security requirements](/docs/specification/#6-validation-limits-errors-and-canonical-writing).

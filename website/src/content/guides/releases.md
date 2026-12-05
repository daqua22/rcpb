---
title: "Release status"
description: "Track the wire candidate, package versions and stability requirements."
group: "Project"
order: 10
---

RCPB is a release candidate. The current versions are:

| Component | Version |
| --- | --- |
| Binary wire format | `1.0` |
| Defined section schemas | `1` |
| Python reference package | `1.0.0rc1` |
| TypeScript package candidate | `1.0.0-rc.1` |

The different package suffixes follow Python and npm version conventions. They do
not indicate different binary formats. The TypeScript tarball is prepared for
source/download use and has not been published to npm.

## Before stable v1.0

The release gate includes independent interoperability, external specification
and security review, sustained fuzzing, hosted CI across the supported platforms,
registry/vector review, completed private reporting contacts and founder approval.

A successful build or demonstration is evidence for its tested scope. It is not
an external audit, automatic certification or proof that every future reader is
compatible. The format and reference tools remain usable for candidate evaluation.

Source history and CI are public in the
[GitHub repository](https://github.com/daqua22/rcpb) and its
[Actions runs](https://github.com/daqua22/rcpb/actions). The
[release checklist](https://github.com/daqua22/rcpb/blob/main/docs/RELEASE.md)
records the remaining stability requirements.

## Future work

Compression, signatures, encryption, multilingual parallel text, automatic
allergen propagation, regulated nutrition labels, external nutrient databases and
import/export adapters are outside the mandatory v1 core. Additional Swift,
Java and Rust/C++ implementations can use the same specification and vectors.

There was no v0.1 implementation in the starting repository. No v0.1 migration
converter is claimed; any future converter needs actual source-format evidence
and a documented loss report.

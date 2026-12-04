# Release gate

SPDX-License-Identifier: CC-BY-4.0

Current candidate: Python package **1.0.0rc1**, wire **1.0**, section schemas **1**.
The package candidate label does not change the wire header. Changes breaking
candidate bytes must update all documented vectors before stable freeze; after
stable freeze, incompatible bytes require a new major.

Before an official stable release:

- Obtain external specification/security review and resolve confirmed issues.
- Verify an independent implementation using only SPEC.md and golden files.
- Run sustained coverage-guided fuzzing with structured record mutation and retain reproducers.
- Observe hosted CI on Python 3.12–3.15 and the configured operating systems.
- Review and freeze field/section/unit registries and checksum/golden vectors.
- Confirm the recorded founder, copyright-holder and repository details, and fill private-contact placeholders.
- Review project-name availability and official branding without restricting the format.
- Review nutrition source attribution, license boundaries, and any new contributions.
- Build and inspect wheel/sdist, record hashes, and obtain founder release approval.

Only the founder or an explicitly delegated release maintainer may tag/publish an
official release. Local tests and build artifacts do not constitute publication,
hosted CI execution, an independent security audit, or interoperability proof.
No signing key, cloud account, or API key is required for local format use.

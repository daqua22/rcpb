# Website and TypeScript implementation

Copyright 2026 Daniil Kozar. SPDX-License-Identifier: CC-BY-4.0

Kind: software; an open-format developer portal with local recipe tools.
Visual direction: the user's requested neutral charcoal palette with a muted green accent,
Instrument Sans and DM Mono, sharp controls, a centred hero with real recipe UI.
The user requested a minimal, neutral open-source style; decorative scenes and scroll effects are omitted in favor of actual recipe UI.
Voice: technical and direct; the category, exact quantities, offline processing and
release-candidate status lead. No adoption or performance figures are invented.

The existing Python package stays in place. `packages/rcpb-ts` implements the wire
format independently using browser-standard byte arrays, DataView, UTF-8 and BigInt.
It does not import or execute Python. Python is used only in bidirectional tests.
The normative specification remains the root `SPEC.md`; build-time documentation
and downloads read that file directly. No second canonical specification is created.

All u64 values are BigInt. Decimal values are exact strings backed by integer
coefficient/scale operations; calculations use bounded rational BigInt arithmetic.
Unknown optional sections, record fields and embedded-wrapper fields are retained.
Edits disclose that opaque semantics may become stale. Operations that would drop
uninterpreted record data are rejected or require explicit acknowledgement.

Astro produces static pages. The viewer/editor runs the SDK in a browser worker,
with size limits and a timeout. Recipe bytes stay on the user's device. There are
no accounts, APIs, telemetry, third-party fonts or remote recipe/image requests.
User text is rendered with DOM text nodes, and stored URIs remain inert.
Browser media previews apply a separate pixel budget; image bytes are retained
when a preview is unavailable. Replaced blob URLs are revoked.

The homepage is presentation-led; documentation and editing use content-driven
heights rather than viewport-height sections, as required for usable reference
tables and accessible forms. Design checks apply to the homepage; functional
Playwright tests exercise the actual viewer/editor as requested in the brief.

Discovery: the initial local Git repository contained no website. The existing
Vercel deployment has six source files under `src/`, created outside this repo.
The Vercel source API returns bounded/truncated HTML/CSS, so these are not assumed
to be a complete recoverable checkout. The project and original deployment are
preserved. Only the existing `rcpb` project in the requested team is targeted.
No DNS or other Vercel projects are changed, and no production promotion is part
of this preview candidate.

Registry publication remains separate: the TypeScript package name is proposed,
not claimed as registered or published on npm. Explicit permission and namespace
ownership verification are required before npm publication.

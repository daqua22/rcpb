# Contributing

SPDX-License-Identifier: CC-BY-4.0

Use Python 3.12+, install `python -m pip install -e '.[dev]'`, and run `pytest`,
`ruff check .`, `ruff format --check .`, `mypy`, and `python -m build`.
Keep the core dependency-free. Add behavior tests that assert externally visible
semantics and malformed-input handling. Never fetch data during parsing or tests.

Propose format changes with a SPEC.md update, explicit compatibility behavior,
resource limits, golden vectors, and migration impact. A minor version cannot
reinterpret existing fields or units. Reserve private X-prefixed FourCCs for
experiments. Follow docs/REGISTRY.md for public registrations.

Do not regenerate golden files just to make a failing test pass. Inspect byte
differences and obtain maintainer review of intended format changes. The separate
generator is `python tools/generate_golden.py --write`; tests never invoke it.
Regenerate recipe examples intentionally with `rcpb examples --output-dir examples
--force`. Include provenance for real nutrition and clearly label synthetic
arithmetic test fixtures as synthetic; never pass them off as food analyses.

Contributions are accepted under the license applying to the destination file:
Apache-2.0 for code; CC-BY-4.0 for documentation; CC0-1.0 for original fixture data
and recipe formulations. By submitting you confirm you may make that grant. No
copyright assignment or change to founder release authority is implied. Discuss
third-party material and attribution before submitting it. Follow
CODE_OF_CONDUCT.md and report security concerns through SECURITY.md.

## TypeScript and website development

Use Node.js 24, then `npm ci`, `npm run check`, `npm test`, and `npm run build`.
Python interoperability tests require the reference package installed in the
selected Python environment (`RCPB_PYTHON` can select an interpreter). Run
`npx playwright install --with-deps chromium firefox webkit` once, then
`npm run test:browser`. The original Python matrix remains a separate gate.
See docs/WEB_DEVELOPMENT.md. Do not upload user recipes or screenshots containing
private data to CI artifacts. Do not publish the npm package as part of a PR.

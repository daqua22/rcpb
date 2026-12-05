---
title: "Contributing"
description: "Make reviewable changes with tests, provenance and explicit compatibility behavior."
group: "Project"
order: 30
---

Development takes place in [daqua22/rcpb](https://github.com/daqua22/rcpb). Read
[CONTRIBUTING.md](https://github.com/daqua22/rcpb/blob/main/CONTRIBUTING.md) and the
[code of conduct](https://github.com/daqua22/rcpb/blob/main/CODE_OF_CONDUCT.md)
before submitting a change.

## Local setup

Use Python 3.12 or newer and the Node version declared in the root `package.json`:

```bash
python -m pip install -e '.[dev]'
npm ci
npm run build:sdk
```

The Python implementation remains under `src/rcpb/`, the browser SDK under
`packages/rcpb-ts/`, and the static website under `website/`. Root `SPEC.md` is the
only canonical specification; website documentation derives normative details
from it rather than maintaining another byte-layout document.

## Validate your change

```bash
python -m pytest
npm test
npm run check
npm run test:browser
npm run build
```

Run the relevant Python lint/type checks listed in the root README as well.
Browser checks need the configured Playwright browser installation.

Keep changes scoped and include behavior tests for confirmed changes. Preserve
existing tests and validation rules. Do not regenerate a golden file to conceal
a failure. Intentional byte changes need a reviewed compatibility decision,
specification update and vector review.

Use private `X`-prefixed FourCCs for experiments. Public registrations need a
precise schema, limits, examples, license and compatibility rationale. Supply real
provenance for nutrition; clearly identify synthetic arithmetic test inputs.

Code, documentation and fixture data have different licenses. Contributions use
the license applying to their destination; see [licensing](/docs/licensing/).
Do not include credentials, local personal files, build outputs or private recipe
contents in an issue or pull request. Follow [security reporting](/docs/security/)
for vulnerabilities.

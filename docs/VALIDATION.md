# Executed validation — 2026-12-04

SPDX-License-Identifier: CC-BY-4.0

Candidate: package **1.0.0rc1**, wire **1.0**, all defined section schemas **1**.
Workspace: the local RCPB source repository.
The repository initially contained only `.git`, with no commits or v0.1 files.
Validation was performed locally on macOS / ARM64.

## Automated checks

| Check | Executed result |
|---|---|
| CPython 3.12.16, `python -m pytest -q` | **190 passed** |
| CPython 3.15.2, `python -m pytest -q` | **190 passed** |
| Strict `mypy` on both runtimes | **Pass**, 14 source modules |
| `ruff check .` | **Pass** |
| `ruff format --check .` | **Pass**, 35 Python files |
| `python -m pip check` in the primary development environment | **Pass** |
| All six checked-in `.rcpb` examples | Decode, validate, round-trip and match deterministic generation |
| Three frozen golden vectors | Exact canonical bytes, SHA-256, hex and independent shallow decoding match |

The 190 tests include more than their count suggests: mutation loops exercise
**2,000 deterministic random/structured cases**, and every shorter prefix of the
318-byte minimal golden file is rejected. These are regression checks, not a
coverage-guided fuzzing campaign or proof of absence of vulnerabilities.

Tested cases include byte layout and CRCs; header/section/record corruption;
UTF-8; unknown fields/sections/schema versions; required-section flag retention;
decimal boundaries and invalid floats; conversion and density; missing nutrition;
exact half-even rounding independent of Decimal context; named portions; scaling;
embedded definitions and globally resolved DAGs; cycles; image/aggregate/depth
limits; rational growth, operation and report-expansion budgets; atomic writer
failure behavior; CLI exit codes and terminal control escaping.

## Distribution and clean installation

`python -m build` succeeded, producing a source distribution and a pure Python
wheel. The wheel was installed with **no dependencies** into a fresh Python 3.12
environment, `.venv-wheel`, separate from both editable development environments.

An isolated `python -I` invocation from `/tmp` confirmed imports came from that
wheel's `site-packages`, then created a recipe, encoded native binary bytes and
decoded an equal recipe. The installed console application ran from a temporary
directory outside the repository and successfully executed:

- `examples` to create all six files.
- `info`, `validate`, and `inspect` on generated files.
- `nutrition --require-complete` on the complete milk example (exit 0).
- `scale --factor 2 --output scaled.rcpb`, followed by validation.
- `nutrition --require-complete` on the partial latte example (expected exit 5).

Wheel contents were inspected for `py.typed`, all license texts and NOTICE,
Python requirement `>=3.12`, Apache-2.0 metadata, and zero runtime dependencies.
The source distribution was inspected for SPEC.md, examples, golden files, CI,
and the independent fixture generator. Build artifacts are under `dist/` and are
ignored by Git; source files and binary fixtures are intended for version control.

## Scope and remaining evidence

GitHub Actions configures Python 3.12, 3.13, 3.14, and 3.15 on Linux, plus Python
3.12 on Windows and macOS. This report records local checks before the first
GitHub push. Subsequent hosted results are available in
[GitHub Actions](https://github.com/daqua22/rcpb/actions).
Python 3.13/3.14 and native Windows/Linux execution remain configured rather than
locally demonstrated. No independent cross-language implementation, external
security audit, versioned release, registry submission or project-name clearance is
claimed. See RELEASE.md for the complete stable-release gate.

Known limitations: unknown optional fields inside known records are dropped;
unknown optional section bytes survive edits but may have stale semantics;
recipe/serving nutrition declarations and whole-batch production costs are cleared
on scaling; substitutions and variations are descriptive alternatives; allergen
propagation, regulated labels, image decoding, compression, signatures, encryption,
parallel multilingual data, import/export adapters and non-Python ports are not
implemented. Founder and copyright holder are now recorded as Daniil Kozar, with
project license application date 2026-12-04. Private reporting contacts remain to
be supplied.

## First hosted run and Windows correction

The [first hosted run](https://github.com/daqua22/rcpb/actions/runs/47442942022)
passed all Linux jobs (Python 3.12–3.15), macOS tests and quality/packaging checks.
Windows completed 189 tests successfully and failed the installed-console test:
it looked for `rcpb.exe` beside `python.exe`, while the global Windows installation
puts console entry points under `Scripts`. The test now obtains the scripts
directory from `sysconfig.get_path("scripts")`. The Windows matrix job remains
enabled; subsequent verification is recorded in GitHub Actions.

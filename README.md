# RCPB — Open Recipe Binary Format

An independent, offline recipe file format with a native binary layout, exact
quantities, structured nutrition, and optional embedded sub-recipes.

**Wire format: 1.0. Reference package: 1.0.0rc1. Status: release candidate.**
This repository implements the format; it has not been published to PyPI or
released as a stable standard. Python 3.12 or newer is required. The library has
no runtime dependencies, accounts, network requests, or API keys.

RCPB begins with `52 43 50 42` (`RCPB`), followed by a versioned 40-byte header
and length-delimited, checksummed FourCC sections. It is not JSON, XML, YAML,
SQLite, or ZIP under a new extension. Typed records encode text as UTF-8 and
quantities as signed integer coefficients with decimal scales. A file can carry
an entire recipe graph and images without depending on a proprietary server.

PDF preserves a document's presentation. JSON offers a general text data syntax.
RCPB defines recipe-specific fields, exact quantities, unit semantics, nutrition
provenance, compatibility rules, and binary conformance vectors. Existing recipe
formats and schema.org Recipe remain useful interchange targets; RCPB does not
claim universal adoption, official registration, or automatic compatibility with
them. The tradeoff is that `.rcpb` requires a compatible reader instead of a text
editor. The open format and any commercial application implementing it are
separate projects; no PrepIt dependency or application-specific account exists.

## Website and TypeScript

The official site source is in `website/` (Astro static pages), with local-file
[viewer](https://rcpb.kozar.dev/viewer/), [editor](https://rcpb.kozar.dev/editor/),
documentation and downloads. The browser-native SDK is in `packages/rcpb-ts/`.
It implements the specification independently, without invoking Python. Both
libraries have no runtime dependencies; the website has build dependencies.

The TypeScript candidate is **1.0.0-rc.1** and is not published to npm. Build a
local package archive with `npm run build`; see its [README](packages/rcpb-ts/README.md).
The website is a preview candidate until deployed and verified. Domain DNS is
managed separately. See [web development](docs/WEB_DEVELOPMENT.md) and
[architecture](docs/WEB_ARCHITECTURE.md) for the exact limits and scope.

```bash
# Node.js 24 and Python 3.12+ with this repository installed
npm ci
npm run build
npm run dev
```

Files imported by the browser tools stay in that tab. No account, upload,
analytics, browser storage, API key or external nutrition service is required.
Advanced records and embedded definitions remain in exports without a dedicated
form editor. Opaque optional data is retained, and destructive unsupported edits
are rejected. Nutrition coverage remains explicitly complete, partial or unknown.

## Install from this repository

```bash
git clone https://github.com/daqua22/rcpb.git
cd rcpb
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
rcpb --version
```

On Windows, activate with `.venv\Scripts\Activate.ps1`. For library-only use,
omit `[dev]`. There is no claim that `pip install rcpb` from a public registry
currently installs this project.

## Create, open, and edit a recipe

```python
from rcpb import Ingredient, Recipe, RCPBReader, RCPBWriter, Step

recipe = Recipe(name="Vanilla Latte", servings=1)
espresso = Ingredient(name="Espresso", quantity="36", unit="g")
recipe.add_ingredient(espresso)
recipe.steps.append(Step("Pour into a cup.", ingredient_ids=[espresso.id]))
RCPBWriter.write(recipe, "vanilla-latte.rcpb")

loaded = RCPBReader.read("vanilla-latte.rcpb")
print(loaded.name)
loaded.description = "A personal recipe."
loaded.revision += 1
RCPBWriter.write(loaded, "edited.rcpb")
```

`Decimal`, decimal strings, and integers are accepted. Floats, nonfinite values,
coefficient overflow, and results requiring more than nine fractional decimal
places are rejected. Files are validated before an atomic destination replacement.
The original recipe object is not mutated by scaling.

## Use the CLI

Six binary examples are checked into `examples/`. Generate another copy anywhere:

```bash
rcpb examples --output-dir ./my-recipes
rcpb info my-recipes/vanilla-latte.rcpb
rcpb validate my-recipes/latte-with-subrecipe.rcpb
rcpb inspect my-recipes/chocolate-chip-cookies.rcpb
rcpb nutrition my-recipes/milk-nutrition-allergens.rcpb
rcpb nutrition my-recipes/vanilla-latte.rcpb --portion large
rcpb scale my-recipes/vanilla-latte.rcpb --factor 2 --output doubled.rcpb
rcpb validate doubled.rcpb
```

Example generation refuses to replace existing files unless `--force` is given.
`scale --output` deliberately replaces that destination atomically. `python -m
rcpb` supports the same commands.

Exit codes: 0 success (including honestly partial nutrition), 1 I/O failure,
2 CLI usage error, 3 invalid recipe/format/calculation input, 4 unsupported required
semantics, 5 incomplete nutrition when `--require-complete` is specified, 6 resource
limit exceeded. Errors go to stderr without a traceback for expected failures.

## Nutrition and scaling

```python
from rcpb import RCPBReader, calculate_nutrition, scale_recipe, scale_to_servings

recipe = RCPBReader.read("examples/milk-nutrition-allergens.rcpb")
report = calculate_nutrition(recipe)
print(report.total["energy"].value, report.total["energy"].status)
print(report.per_serving["protein"])

doubled = scale_recipe(recipe, "2")
six_servings = scale_to_servings(recipe, "6")
```

Nutrient values retain their units, source, measurement method, and precision.
Calculation uses ingredient nutrient bases, including compatible embedded recipe
contributions. Changing ingredient quantities recalculates from those bases.
Stored recipe/serving totals are declarations and are never silently reused as
calculation inputs. Totals and per-serving values use exact rational arithmetic
until a single final half-even significant-digit rounding step.

Missing data is **not zero**. Results are `complete`, `partial` (a known subtotal
with missing ingredient paths), or `unavailable` (`value=None`). Label precision
caps reported precision. The engine never invents caffeine, estimates energy from
macros, looks up density, or converts mass to volume without a supplied density.
All listed ingredients, including optional ones, are included; substitutions and
variations are stored alternatives rather than automatic calculation changes.

The example label sources are the manufacturer's [Organic Valley gallon whole
milk label](https://www.organicvalley.coop/products/whole-milk) and the
[Domino/ASR manufacturer sell sheet](https://data.attribytes.com/products/sell_sheet/by_division_and_product/merchants-grocery-company/17405.pdf).
See [example provenance](examples/README.md) for exact selected fields and limits.
Other ingredient values remain missing. These are interoperability examples,
not regulated labels, food safety advice, or guaranteed nutrient analyses.

Scaling multiplies ingredients, servings, total yield, and declared batch size.
Physical portion sizes, times, temperatures, child definitions, ingredient nutrient
bases and unit-price bases stay constant. Declared whole-recipe/serving nutrition
and whole-batch costs are cleared for redeclaration. Root revision increments.
Unknown optional sections are retained verbatim; their meaning after edits may
be stale. Unknown optional fields inside known records are currently dropped.

## Implement a reader

Read [SPEC.md](SPEC.md), the normative byte-level specification. It defines every
field ID, scalar and list encoding, unit factor, CRC range, validation rule,
section schema and compatibility decision without requiring Python source.
Use the frozen files in [tests/golden](tests/golden) and [golden guide](docs/GOLDEN.md)
to check your implementation. A separate standard-library-only vector generator
does not import this library. A lightweight independent envelope/record reader in
the tests cross-checks the published bytes; this is **not** cross-language proof.

Swift, Java, Rust and C++ should read little-endian integers explicitly rather
than casting packed structs. TypeScript should use BigInt for u64/i64 and decimal
coefficients. Never use JavaScript Number for exact quantities or unbounded file
lengths. [Developer notes](docs/DEVELOPMENT.md) explain the package boundaries.

## Validation and security

```bash
pytest
ruff check .
ruff format --check .
mypy
python -m build
```

The test suite covers golden bytes, round trips, checksums, versions, unknown
sections/fields, malformed lengths, UTF-8, missing/duplicate sections, decimal
limits, conversion, nutrition, scaling, cycles, nesting, images, resource budgets,
deterministic mutation fuzzing, and CLI failure paths. GitHub Actions configures
Python 3.12–3.15 tests and Windows/macOS/Linux coverage. CI configuration is not
evidence that hosted jobs have run; see [VALIDATION.md](docs/VALIDATION.md).

Default limits bound file and aggregate bytes, sections, lists, text, records,
images, embedded depth, reference depth, calculation arithmetic, operations and
missing-path expansion. Override using `Limits` in the library
or the CLI's `--max-file-bytes`, `--max-image-bytes`, `--max-embed-depth` flags.
Checksums do not authenticate a file. Image decoding is outside the parser; a
consumer must separately constrain decoded pixel counts. See [SECURITY.md](SECURITY.md).

## Contribute and release

See [CONTRIBUTING.md](CONTRIBUTING.md), [GOVERNANCE.md](GOVERNANCE.md),
[registry](docs/REGISTRY.md), and [release checklist](docs/RELEASE.md).
The founder retains lead-maintainer and official-release authority. The official
repository is [daqua22/rcpb](https://github.com/daqua22/rcpb), maintained through the
`daqua22` account, by founder and lead maintainer Daniil Kozar. A private reporting
contact remains to be supplied. Publishing the source repository does
not designate a stable release or publish a package to a registry.

Before stable v1.0: independent reader interoperability, external design/security
review, sustained fuzzing, governance/contact completion, and registry/vector
freeze. Compression, encryption, signatures, parallel multilingual text, regulatory
nutrition labeling and automatic import/export mappings remain future work.

## Licensing

Copyright 2026 Daniil Kozar. Project licenses applied on **December 4, 2026**
(`2026-12-04`); the original fixture and recipe data is dedicated under CC0 by
Daniil Kozar on the same date. See the project application notices in each license file.

Software, tests, tooling and workflow code: [Apache License 2.0](LICENSE).
Specification and other project documentation: [CC BY 4.0](LICENSES/CC-BY-4.0.txt).
Original example recipe formulations, generated image swatches and golden/test
fixture data: [CC0 1.0](LICENSES/CC0-1.0.txt), to the extent applicable rights exist.
Third-party product names and label facts retain their attribution; no ownership
of manufacturer artwork or trademarks is claimed. No manufacturer artwork is
redistributed. [NOTICE](NOTICE) gives the scope and attribution.
The underlying format may be implemented freely, including commercially and in
closed-source software. Project-name/logo policy is separate: [TRADEMARKS.md](TRADEMARKS.md).

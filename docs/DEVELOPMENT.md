# Developer guide

SPDX-License-Identifier: CC-BY-4.0

`model.py` contains typed mutable dataclasses. `schema.py` is the explicit field
registry. `validation.py` handles shapes, semantics and graph checks. `codec.py`
owns envelope/record parsing and bounded I/O. `units.py` and `numbers.py` implement
exact arithmetic boundaries. `nutrition.py` reports provenance-aware calculated
coverage; `scaling.py` returns scaled copies. `cli.py` uses only the public library.
`examples.py` makes deterministic original examples with attributed label facts.

The wire contract is SPEC.md, not Python annotations or dataclass field order.
Fields may be omitted according to schema defaults; required fields must still
exist. No pickle, Python object identity, timestamps in local time, machine-word
sizes, binary float, or interpreter-specific encoding is serialized.

Use `dumps`/`loads` for memory and `RCPBWriter.write`/`RCPBReader.read` for paths.
`inspect_bytes` and `RCPBReader.inspect` fully validate before exposing offsets.
`validate_recipe` validates the model and graph; file byte/aggregate envelopes
are additionally checked during encoding or reading. `unresolved_references`
lists inert recipe IDs outside the embedded graph. `Recipe.add_ingredient`
appends a typed ingredient; editing uses normal dataclass attributes.
`Recipe.required_sections` records known optional FourCCs explicitly marked
required-to-understand; these flags and even required empty lists survive edits.

Example of a source-attributed nutrition basis:

```python
from rcpb import Nutrient, NutritionPanel

panel = NutritionPanel(
    scope="ingredient",
    target_id="milk",
    basis_quantity="240",
    basis_unit="ml",
    nutrients=[
        Nutrient(
            "energy",
            "150",
            "kcal",
            "https://www.organicvalley.coop/products/whole-milk; gallon label",
            "manufacturer",
            significant_digits=2,
        )
    ],
)
```

Attach it to a recipe whose ingredient ID is `milk`. For nested recipes, put child
objects in `Recipe.subrecipes`, declare the child's `total_yield`, and set an
ingredient's `recipe_id` to the child ID. The tree is globally indexed by recipe
ID, so sibling references are valid. Every resolved reference graph must be
acyclic, even a descriptive substitution reference. Unresolved references are
allowed, but make the recipe non-self-contained and contributions unavailable.

The implementation uses rational arithmetic for conversion and calculation. A
stored decimal has at most nine fractional places and signed-64 coefficient;
calculation output may use Decimal exponents outside that storage domain because
it is a report, not an automatically written nutrient declaration. Explicitly
round and validate any report values you choose to store in a panel.

`Limits` is immutable. The library validates its configuration and accepts it on
all reader/writer/calculation/scaling entry points. Aggregate file bytes count
each complete embedded file in addition to the root length (thus deliberately
count nested bytes more than once). This bounds recursive materialization cost.
Image budgets count each embedded asset once across the recipe tree.

For Swift/Rust/C++/Java, read byte slices and validate widths before arithmetic;
avoid unaligned native struct loads. For TypeScript, compare lengths as BigInt
before converting bounded lengths to Number. Represent decimal coefficients as
BigInt plus scale. UTF-8 decoding must reject malformed sequences. Each language
port should decode frozen vectors, reproduce canonical bytes, test both host
byte orders conceptually, and implement independent corruption tests.

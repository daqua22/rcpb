import random
import struct
from copy import deepcopy
from dataclasses import replace as replace_limits

import pytest

from rcpb import (
    Allergen,
    Checkpoint,
    Ingredient,
    LimitError,
    Limits,
    Measurement,
    Media,
    Nutrient,
    NutritionPanel,
    Professional,
    RCPBError,
    RCPBReader,
    Recipe,
    Reference,
    Step,
    Substitution,
    UnknownSection,
    ValidationError,
    Variation,
    VariationChange,
    calculate_nutrition,
    dumps,
    loads,
    scale_recipe,
    unresolved_references,
)
from rcpb.examples import example_recipes

from .wire_helpers import envelope, field, record, records, repair_outer, replace, sections


@pytest.mark.parametrize(
    "name,value",
    [("max_file_bytes", 0), ("max_items", -1), ("max_embed_depth", True), ("max_fields", 1.5)],
)
def test_invalid_limit_configuration(name, value):
    with pytest.raises(ValueError):
        Limits(**{name: value})


@pytest.mark.parametrize(
    "name,value",
    [
        ("max_file_bytes", 100),
        ("max_total_bytes", 100),
        ("max_section_bytes", 10),
        ("max_sections", 3),
        ("max_text_bytes", 2),
        ("max_fields", 1),
    ],
)
def test_reader_writer_limits(golden, name, value):
    limits = replace_limits(Limits(), **{name: value})
    with pytest.raises(LimitError):
        loads(golden, limits=limits)
    with pytest.raises(LimitError):
        dumps(Recipe("Tea", id="golden.tea"), limits=limits)


def test_bounded_file_read(tmp_path, golden):
    path = tmp_path / "large.rcpb"
    path.write_bytes(golden * 100)
    with pytest.raises(LimitError):
        RCPBReader.read(path, limits=Limits(max_file_bytes=100))


def test_huge_counts_and_lengths_are_rejected_before_allocations(golden):
    for payload in (
        record(field(1, 7, struct.pack("<I", 0xFFFFFFFF))),
        record(field(1, 7, struct.pack("<II", 1, 0xFFFFFFFF))),
    ):
        with pytest.raises(RCPBError):
            loads(replace(golden, "INGR", payload))
    with pytest.raises(ValidationError):
        loads(replace(golden, "STEP", record(field(1, 7, struct.pack("<I", 100)))))


def test_list_and_record_depth_limits():
    recipe = Recipe("List", ingredients=[Ingredient("A", 1, "g"), Ingredient("B", 1, "g")])
    data = dumps(recipe)
    with pytest.raises(LimitError):
        loads(data, limits=Limits(max_items=1))
    recipe.ingredients[0].substitutions = [Substitution("Other", Measurement(1, "g"))]
    data = dumps(recipe)
    with pytest.raises(LimitError, match="record nesting"):
        loads(data, limits=Limits(max_record_depth=1))
    with pytest.raises(LimitError):
        dumps(recipe, limits=Limits(max_record_depth=1))


def test_image_signature_and_budgets():
    recipe = example_recipes()["vanilla-latte"]
    data = dumps(recipe)
    with pytest.raises(LimitError, match="image"):
        loads(data, limits=Limits(max_image_bytes=8))
    with pytest.raises(LimitError, match="image"):
        dumps(recipe, limits=Limits(max_image_bytes=8))
    recipe.media.append(Media("other", "image/png", recipe.media[0].data))
    data = dumps(recipe)
    with pytest.raises(LimitError, match="aggregate image"):
        loads(data, limits=Limits(max_total_image_bytes=len(recipe.media[0].data)))
    for mime, payload in [
        ("image/svg+xml", b"<svg/>"),
        ("image/png", b"not png"),
        ("image/webp", b"RIFFxxxxNOPE"),
    ]:
        recipe.media = [Media("swatch", mime, payload)]
        with pytest.raises(ValidationError):
            dumps(recipe)


def _chain(length):
    root = Recipe("Root", id="root")
    current = root
    for number in range(length):
        child = Recipe("Child", id=f"child{number}")
        current.subrecipes = [child]
        current = child
    return root


def test_embedded_count_depth_and_aggregate_budgets():
    recipe = _chain(2)
    data = dumps(recipe)
    for limits in (
        Limits(max_embed_depth=1),
        Limits(max_recipes=2),
        Limits(max_total_bytes=len(data)),
    ):
        with pytest.raises(LimitError):
            loads(data, limits=limits)
        with pytest.raises(LimitError):
            dumps(recipe, limits=limits)
    recipe.subrecipes[0].id = recipe.id
    with pytest.raises(ValidationError, match="duplicate recipe"):
        dumps(recipe)


def test_cyclic_and_repeated_embedding():
    recipe = Recipe("Cycle", id="root")
    recipe.subrecipes.append(recipe)
    with pytest.raises(ValidationError, match="embedding"):
        dumps(recipe)
    child = Recipe("Child", id="child")
    recipe.subrecipes = [child, child]
    with pytest.raises(ValidationError):
        dumps(recipe)


def test_reference_cycles_are_rejected_in_files():
    child = Recipe(
        "Child",
        id="child",
        ingredients=[Ingredient("Parent", 1, "recipe", id="parent", recipe_id="root")],
    )
    root = Recipe(
        "Root",
        id="root",
        ingredients=[Ingredient("Child", 1, "recipe", id="child", recipe_id="child")],
    )
    root_data = dumps(root)
    child_data = dumps(child)  # unresolved references may be stored independently
    subr = record(field(1, 7, records(record(field(1, 8, child_data)))))
    data = envelope([*sections(root_data), ("SUBR", 1, 0, subr)])
    with pytest.raises(ValidationError, match="cyclic recipe reference"):
        loads(data)
    root.subrecipes = [child]
    with pytest.raises(ValidationError, match="cyclic recipe reference"):
        dumps(root)


@pytest.mark.parametrize("kind", ["ingredient", "substitution", "variation", "reference"])
def test_cycles_in_all_reference_locations(kind):
    recipe = Recipe("Cycle", id="root", ingredients=[Ingredient("A", 1, "g", id="a")])
    if kind == "ingredient":
        recipe.ingredients[0].recipe_id = "root"
    elif kind == "substitution":
        recipe.ingredients[0].substitutions = [Substitution("Self", recipe_id="root")]
    elif kind == "variation":
        recipe.variations = [
            Variation(
                "Self", changes=[VariationChange("a", Substitution("Self", recipe_id="root"))]
            )
        ]
    else:
        recipe.references = [Reference("self", "recipe", recipe_id="root")]
    with pytest.raises(ValidationError, match="cyclic recipe reference"):
        dumps(recipe)


def test_reference_depth_limit_and_shared_dag():
    root = Recipe("Root", id="root")
    children = [Recipe(f"Node {n}", id=f"n{n}") for n in range(5)]
    root.subrecipes = children
    root.references = [Reference("r", "recipe", recipe_id="n0")]
    for left, right in zip(children, children[1:], strict=False):
        left.references = [Reference("r", "recipe", recipe_id=right.id)]
    data = dumps(root)
    with pytest.raises(LimitError, match="reference depth"):
        loads(data, limits=Limits(max_reference_depth=2))
    root.references.append(Reference("sibling", "recipe", recipe_id="n4"))
    assert loads(dumps(root)) == root  # shared DAG is valid


def test_nested_nutrition_and_scale(nutritious):
    nutritious.total_yield = Measurement(200, "g")
    root = Recipe(
        "Root",
        id="root",
        servings=2,
        ingredients=[Ingredient("Child", 50, "g", id="child", recipe_id=nutritious.id)],
        subrecipes=[nutritious],
    )
    report = calculate_nutrition(loads(dumps(root)))
    assert report.total["energy"].value == 100 and report.total["energy"].status == "complete"
    assert report.per_serving["energy"].value == 50
    scaled = scale_recipe(root, 2)
    assert scaled.subrecipes[0] == nutritious
    assert calculate_nutrition(scaled).total["energy"].value == 200
    root.ingredients[0].unit = "recipe"
    root.ingredients[0].quantity = "0.5"
    assert calculate_nutrition(root).total["energy"].value == 200
    nutritious.total_yield = None
    root.ingredients[0].unit = "g"
    assert calculate_nutrition(root).total["energy"].status == "unavailable"


def test_nested_partial_and_ingredient_override(nutritious):
    nutritious.total_yield = Measurement(200, "g")
    nutritious.nutrition.pop()
    root = Recipe(
        "Root",
        id="root",
        ingredients=[Ingredient("Child", 200, "g", id="child", recipe_id=nutritious.id)],
        subrecipes=[nutritious],
    )
    result = calculate_nutrition(root).total["energy"]
    assert result.value == 200 and result.status == "partial"
    assert "root/child/synthetic/b" in result.missing[0]
    root.nutrition = [
        NutritionPanel(
            "ingredient",
            200,
            "g",
            [Nutrient("energy", 777, "kcal", "Synthetic override fixture", "estimated")],
            "child",
        )
    ]
    assert calculate_nutrition(root).total["energy"].value == 777


def test_unresolved_references_are_inert():
    recipe = Recipe(
        "Offline",
        id="root",
        ingredients=[Ingredient("External", 1, "recipe", recipe_id="external")],
        references=[
            Reference("source", "source", uri="file:///must-not-read"),
            Reference(
                "remote", "recipe", uri="https://invalid.example/never-fetch", recipe_id="other"
            ),
        ],
    )
    result = loads(dumps(recipe))
    assert unresolved_references(result) == ["external", "other"]
    assert calculate_nutrition(result).total["energy"].status == "unavailable"


@pytest.mark.parametrize(
    "change",
    [
        {"servings": 0},
        {"revision": 0},
        {"revision": 1 << 64},
        {"difficulty": "unknown"},
        {"created_at": "2026-02-30T00:00:00Z"},
        {"created_at": "2026-12-04"},
        {"created_at": "2026-12-04T00:00:00Z", "modified_at": "2026-12-03T00:00:00Z"},
        {"name": " "},
        {"id": "../danger"},
    ],
)
def test_metadata_semantics(change):
    with pytest.raises(RCPBError):
        dumps(_changed(Recipe("Bad"), change))


def _changed(recipe, changes):
    for key, value in changes.items():
        setattr(recipe, key, value)
    return recipe


def test_local_references_and_verification():
    recipe = Recipe(
        "Bad",
        ingredients=[Ingredient("A", 1, "g", id="a")],
        steps=[Step("Use missing", ingredient_ids=["missing"])],
    )
    with pytest.raises(ValidationError, match="dangling"):
        dumps(recipe)
    recipe.steps = [Step("Cold", temperature=Measurement(-274, "degC"))]
    with pytest.raises(RCPBError):
        dumps(recipe)
    recipe.steps = []
    recipe.allergens = [Allergen("Milk", verification="verified")]
    with pytest.raises(ValidationError):
        dumps(recipe)
    recipe.allergens = []
    recipe.professional = Professional(
        safety=[Checkpoint("Check", "Measure", verification="verified")]
    )
    with pytest.raises(ValidationError):
        dumps(recipe)


@pytest.mark.parametrize(
    "change",
    [
        {"quantity": 0},
        {"quantity": -1},
        {"unit": "degC"},
        {"density_g_per_ml": 0},
    ],
)
def test_invalid_ingredient_semantics(change):
    recipe = Recipe("Invalid", ingredients=[Ingredient("A", 1, "g", id="a")])
    for key, value in change.items():
        setattr(recipe.ingredients[0], key, value)
    with pytest.raises(RCPBError):
        dumps(recipe)


@pytest.mark.parametrize(
    "change",
    [
        {"value": -1},
        {"unit": "g"},
        {"source": " "},
        {"method": "guessed"},
        {"significant_digits": 0},
        {"significant_digits": 10},
        {"id": "Invalid ID"},
    ],
)
def test_invalid_nutrient_semantics(nutritious, change):
    for key, value in change.items():
        setattr(nutritious.nutrition[0].nutrients[0], key, value)
    with pytest.raises(RCPBError):
        dumps(nutritious)


def test_nested_asset_budgets_and_checksums(golden):
    child = example_recipes()["vanilla-latte"]
    root = Recipe("Root", id="root", subrecipes=[child, deepcopy(child)])
    root.subrecipes[1].id = "other"
    data = dumps(root)
    with pytest.raises(LimitError, match="aggregate image"):
        loads(data, limits=Limits(max_total_image_bytes=len(child.media[0].data)))
    damaged = bytearray(dumps(child))
    damaged[-1] ^= 1
    subr = record(field(1, 7, records(record(field(1, 8, bytes(damaged))))))
    with pytest.raises(ValidationError, match="checksum"):
        loads(envelope([*sections(golden), ("SUBR", 1, 0, subr)]))


def test_unknown_section_budgets(golden):
    recipe = loads(golden)
    recipe.unknown_sections = [UnknownSection("XTRA", b"x" * 100)]
    data = dumps(recipe)
    with pytest.raises(LimitError):
        loads(data, limits=Limits(max_section_bytes=99))


def test_deterministic_mutation_corpus(golden):
    rng = random.Random(0x52435042)
    cases = [rng.randbytes(rng.randrange(512)) for _ in range(500)]
    for base in (golden, dumps(example_recipes()["latte-with-subrecipe"])):
        for _ in range(300):
            data = bytearray(base)
            for _ in range(rng.randrange(1, 5)):
                data[rng.randrange(len(data))] ^= rng.randrange(1, 256)
            cases.append(bytes(data))
            cases.append(repair_outer(data))
    for data in cases:
        try:
            recipe = loads(data, limits=Limits(max_file_bytes=100_000, max_total_bytes=200_000))
        except RCPBError:
            continue
        assert loads(dumps(recipe)) == recipe


def test_structured_mutation_corpus(golden):
    rng = random.Random(101)
    for _ in range(300):
        number = rng.randrange(65536)
        kind = rng.randrange(256)
        payload = rng.randbytes(rng.randrange(32))
        malformed = record(
            field(1, 1, b"id"),
            field(2, 1, b"Tea"),
            field(number, kind, payload, rng.randrange(256)),
        )
        data = replace(golden, "META", malformed)
        try:
            recipe = loads(data)
        except RCPBError:
            continue
        assert loads(dumps(recipe)) == recipe


@pytest.mark.parametrize(
    "limits,fragment",
    [
        (Limits(max_calculation_bits=8), "rational bit"),
        (Limits(max_calculation_operations=1), "operation"),
    ],
)
def test_calculation_budgets_are_separate_from_file_validity(nutritious, limits, fragment):
    recipe = loads(dumps(nutritious), limits=limits)
    with pytest.raises(LimitError, match=fragment):
        calculate_nutrition(recipe, limits=limits)


def test_rational_denominator_growth_is_bounded():
    primes = [101, 103, 107, 109, 113, 127, 131, 137]
    recipe = Recipe("Synthetic fractions", id="root")
    for prime in primes:
        target = f"i{prime}"
        recipe.ingredients.append(Ingredient("Synthetic", 1, "g", id=target))
        recipe.nutrition.append(
            NutritionPanel(
                "ingredient",
                prime,
                "g",
                [
                    Nutrient(
                        "energy", 1, "kcal", "Synthetic rational arithmetic fixture", "estimated"
                    )
                ],
                target,
            )
        )
    recipe = loads(dumps(recipe))
    with pytest.raises(LimitError, match="rational bit"):
        calculate_nutrition(recipe, limits=Limits(max_calculation_bits=32))


def test_small_shared_graph_cannot_expand_report_without_bound():
    root = Recipe("Root", id="root")
    children = [Recipe("Child", id=f"n{number}") for number in range(14)]
    root.subrecipes = children
    for current, target in zip([root, *children[:-1]], children, strict=True):
        current.ingredients = [
            Ingredient("Child", 1, "recipe", id="a", recipe_id=target.id),
            Ingredient("Child again", 1, "recipe", id="b", recipe_id=target.id),
        ]
    children[-1].ingredients = [Ingredient("Unknown", 1, "g", id="unknown")]
    recipe = loads(dumps(root))
    with pytest.raises(LimitError, match="missing-path"):
        calculate_nutrition(recipe, nutrients=["energy"])

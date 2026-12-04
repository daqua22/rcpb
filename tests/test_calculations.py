from copy import deepcopy
from decimal import Decimal, Inexact, localcontext
from fractions import Fraction

import pytest

from rcpb import (
    ConversionError,
    Ingredient,
    Measurement,
    Nutrient,
    NutritionPanel,
    ProductionCost,
    Professional,
    RCPBError,
    Recipe,
    ServingSize,
    ValidationError,
    calculate_nutrition,
    convert_quantity,
    dumps,
    loads,
    scale_recipe,
    scale_to_servings,
)
from rcpb.examples import example_recipes
from rcpb.numbers import rounded


def test_macros_total_serving_and_amount_change(nutritious):
    report = calculate_nutrition(nutritious)
    expected = {"energy": 400, "protein": 20, "carbohydrate": 40, "fat": 16}
    for key, value in expected.items():
        assert report.total[key].value == value
        assert report.per_serving[key].value == value / 2
        assert report.total[key].status == "complete"
    nutritious.ingredients[0].quantity = 200
    assert calculate_nutrition(nutritious).total["energy"].value == 600


def test_missing_partial_unavailable_and_explicit_zero(nutritious):
    nutritious.nutrition.pop()
    partial = calculate_nutrition(nutritious).total["energy"]
    assert partial.value == 200 and partial.status == "partial"
    assert "synthetic/b" in partial.missing[0]
    nutritious.nutrition[0].nutrients[0].value = 0
    zero = calculate_nutrition(nutritious).total["energy"]
    assert zero.value == 0 and zero.status == "partial"
    nutritious.nutrition.clear()
    unavailable = calculate_nutrition(nutritious).total["energy"]
    assert unavailable.value is None and unavailable.status == "unavailable"
    assert calculate_nutrition(Recipe("Empty")).total["energy"].status == "unavailable"


def test_no_energy_inferred_from_macros(nutritious):
    for panel in nutritious.nutrition:
        panel.nutrients = [n for n in panel.nutrients if n.id != "energy"]
    report = calculate_nutrition(nutritious)
    assert report.total["energy"].value is None
    assert report.total["protein"].status == "complete"


def test_round_only_once_and_preserve_precision():
    recipe = Recipe(
        "Rounding",
        id="round",
        servings=7,
        ingredients=[Ingredient("Synthetic", 2, "g", id="a")],
        nutrition=[
            NutritionPanel(
                "ingredient",
                3,
                "g",
                [
                    Nutrient(
                        "energy",
                        1,
                        "kcal",
                        "Synthetic arithmetic fixture, not food data",
                        "estimated",
                        3,
                    )
                ],
                "a",
            )
        ],
    )
    report = calculate_nutrition(recipe)
    assert report.total["energy"].value == Decimal("0.667")
    assert report.per_serving["energy"].value == Decimal("0.0952")
    recipe.nutrition[0].nutrients[0].significant_digits = 1
    assert calculate_nutrition(recipe, significant_digits=9).total["energy"].value == Decimal("0.7")


@pytest.mark.parametrize(
    "value,digits,expected",
    [
        ("1.25", 2, "1.2"),
        ("1.35", 2, "1.4"),
        ("-1.25", 2, "-1.2"),
        ("9999", 3, "1.00E+4"),
        ("0.000009999", 3, "0.0000100"),
        ("0", 3, "0"),
        ("1.234567895", 9, "1.23456790"),
    ],
)
def test_exact_half_even_reporting(value, digits, expected):
    assert rounded(Fraction(value), digits).as_tuple() == Decimal(expected).as_tuple()


def test_context_independence(nutritious):
    nutritious.nutrition[0].basis_quantity = 3
    expected = calculate_nutrition(nutritious)
    with localcontext() as ctx:
        ctx.prec = 2
        ctx.traps[Inexact] = True
        assert calculate_nutrition(nutritious) == expected
        assert scale_recipe(nutritious, "1.25").ingredients[0].quantity == 125
        assert convert_quantity(1, "oz", "g") == Decimal("28.349523125")


def test_named_serving_sizes(nutritious):
    nutritious.serving_options = [ServingSize("large", "1.5")]
    report = calculate_nutrition(nutritious, portion="large")
    assert report.portion["energy"].value == 300
    assert report.portion_name == "large"
    with pytest.raises(ValidationError, match="portion"):
        calculate_nutrition(nutritious, portion="missing")


@pytest.mark.parametrize(
    "nutrient,unit,value,expected_unit,expected",
    [
        ("protein", "mg", 1000, "g", 1),
        ("sodium", "g", 1, "mg", 1000),
        ("vitamin_d", "mg", "0.0026", "ug", "2.6"),
        ("iron", "mg", 1, "g", "0.001"),
        ("caffeine", "g", "0.05", "mg", 50),
        ("vitamin_c", "mg", 90, "g", "0.09"),
        ("saturated_fat", "g", 5, "g", 5),
        ("trans_fat", "g", 0, "g", 0),
        ("added_sugar", "g", 1, "g", 1),
        ("fiber", "g", 1, "g", 1),
    ],
)
def test_nutrient_units(nutrient, unit, value, expected_unit, expected):
    recipe = Recipe(
        "Synthetic",
        ingredients=[Ingredient("Synthetic", 1, "g", id="a")],
        nutrition=[
            NutritionPanel(
                "ingredient",
                1,
                "g",
                [Nutrient(nutrient, value, unit, "Synthetic arithmetic test input", "estimated")],
                "a",
            )
        ],
    )
    result = calculate_nutrition(recipe, nutrients=[nutrient]).total[nutrient]
    assert result.unit == expected_unit and result.value == Decimal(str(expected))


def test_declared_recipe_serving_panels_are_not_silent_fallbacks(nutritious):
    nutritious.nutrition = [
        NutritionPanel(
            "recipe",
            1,
            "recipe",
            [Nutrient("energy", 999, "kcal", "Synthetic declaration", "estimated")],
        ),
        NutritionPanel(
            "serving",
            1,
            "serving",
            [Nutrient("energy", 888, "kcal", "Synthetic declaration", "estimated")],
        ),
    ]
    assert loads(dumps(nutritious)).nutrition == nutritious.nutrition
    assert calculate_nutrition(nutritious).total["energy"].status == "unavailable"
    nutritious.required_sections = {"NUTR"}
    scaled = scale_recipe(nutritious, 2)
    assert not scaled.nutrition
    assert loads(dumps(scaled)).required_sections == {"NUTR"}


def test_density_nutrition(nutritious):
    nutritious.ingredients[0].quantity = 50
    nutritious.ingredients[0].unit = "ml"
    result = calculate_nutrition(nutritious).total["energy"]
    assert result.value == 200 and result.status == "partial"
    nutritious.ingredients[0].density_g_per_ml = 2
    assert calculate_nutrition(nutritious).total["energy"].value == 400


@pytest.mark.parametrize(
    "amount,source,target,expected",
    [
        (1, "kg", "g", 1000),
        (1, "lb", "g", "453.59237"),
        (1, "oz", "g", "28.349523125"),
        (1, "cup_us", "ml", "236.5882365"),
        (1, "gal_us", "ml", "3785.411784"),
        (1, "tbsp_us", "tsp_us", 3),
        (1, "l", "ml", 1000),
        (1000, "ug", "mg", 1),
        (32, "degF", "degC", 0),
        (212, "degF", "degC", 100),
        (0, "degC", "K", "273.15"),
        (0, "K", "degF", "-459.67"),
        (1, "count", "count", 1),
    ],
)
def test_unit_conversion_boundaries(amount, source, target, expected):
    assert convert_quantity(amount, source, target) == Decimal(str(expected))


@pytest.mark.parametrize(
    "source,target",
    [("g", "ml"), ("count", "g"), ("serving", "count"), ("cup", "ml"), ("g", "degC")],
)
def test_no_implicit_conversion(source, target):
    with pytest.raises(ConversionError):
        convert_quantity(1, source, target)


def test_density_conversion_and_absolute_zero():
    assert convert_quantity(10, "ml", "g", density_g_per_ml="1.25") == Decimal("12.5")
    assert convert_quantity("12.5", "g", "ml", density_g_per_ml="1.25") == 10
    with pytest.raises(ConversionError):
        convert_quantity(-1, "K", "degC")
    with pytest.raises(ConversionError):
        convert_quantity(1, "ml", "g", density_g_per_ml=0)


def test_scaling_is_exact_and_does_not_mutate(nutritious):
    before = deepcopy(nutritious)
    nutritious.total_yield = Measurement(150, "g")
    nutritious.serving_size = Measurement(75, "g")
    nutritious.professional = Professional(
        batch_size=Measurement(150, "g"),
        production_costs=[ProductionCost("Synthetic", 1, "USD", "2026-12-04T00:00:00Z")],
    )
    nutritious.nutrition.append(NutritionPanel("recipe", 1, "recipe"))
    original = deepcopy(nutritious)
    result = scale_recipe(nutritious, "1.25")
    assert nutritious == original
    assert result.ingredients[0].quantity == 125 and result.ingredients[1].quantity == Decimal(
        "62.5"
    )
    assert result.servings == Decimal("2.5") and result.total_yield.quantity == Decimal("187.5")
    assert result.serving_size.quantity == 75
    assert result.professional.batch_size.quantity == Decimal("187.5")
    assert not result.professional.production_costs
    assert all(p.scope == "ingredient" for p in result.nutrition)
    assert result.revision == before.revision + 1
    assert calculate_nutrition(result).total["energy"].value == 500
    assert calculate_nutrition(result).per_serving["energy"].value == 200


def test_scaling_to_servings_can_use_exact_rational_ratio():
    recipe = Recipe("Three", servings=3, ingredients=[Ingredient("Synthetic", 3, "g")])
    result = scale_to_servings(recipe, 1)
    assert result.servings == 1 and result.ingredients[0].quantity == 1


@pytest.mark.parametrize("factor", [0, -1, "NaN", "0.0000000001", "9223372036854775807"])
def test_scaling_failures_are_atomic(nutritious, factor):
    before = deepcopy(nutritious)
    with pytest.raises(RCPBError):
        scale_recipe(nutritious, factor)
    assert nutritious == before


def test_no_silent_rounding_on_scaling():
    recipe = Recipe("Tiny", ingredients=[Ingredient("Synthetic", "0.000000001", "g")])
    with pytest.raises(ValidationError, match="scale"):
        scale_recipe(recipe, "0.1")
    recipe.revision = (1 << 64) - 1
    with pytest.raises(ValidationError):
        scale_recipe(recipe, 1)


def test_label_example_and_partial_nested():
    recipes = example_recipes()
    milk = calculate_nutrition(recipes["milk-nutrition-allergens"])
    assert milk.total["energy"].value == 150 and milk.total["energy"].status == "complete"
    assert all(value.status == "complete" for value in milk.total.values())
    nested = calculate_nutrition(recipes["latte-with-subrecipe"])
    assert nested.total["energy"].status == "partial"
    assert any("example.espresso" in value for value in nested.total["energy"].missing)

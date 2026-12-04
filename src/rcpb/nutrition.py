"""Offline, deterministic nutrition with explicit partial and unavailable values."""

from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal
from fractions import Fraction

from .errors import ConversionError, LimitError
from .limits import DEFAULT_LIMITS, Limits
from .model import Ingredient, Nutrient, NutritionPanel, Recipe
from .numbers import fraction, rounded
from .units import convert_fraction
from .validation import NUTRIENT_ID, recipe_index, require, validate_recipe

DEFAULT_NUTRIENTS = ("energy", "protein", "carbohydrate", "fat")
MILLIGRAM = frozenset(("sodium", "cholesterol", "caffeine"))
MICROGRAM = frozenset(
    (
        "vitamin_a",
        "vitamin_b7",
        "vitamin_b9",
        "vitamin_b12",
        "vitamin_d",
        "vitamin_k",
        "selenium",
        "iodine",
    )
)


def output_unit(nutrient_id: str) -> str:
    if nutrient_id == "energy":
        return "kcal"
    if nutrient_id in MILLIGRAM:
        return "mg"
    if nutrient_id in MICROGRAM:
        return "ug"
    return "g"


@dataclass(frozen=True)
class NutrientResult:
    value: Decimal | None
    unit: str
    status: str
    missing: tuple[str, ...]
    significant_digits: int


@dataclass(frozen=True)
class NutritionReport:
    total: dict[str, NutrientResult]
    per_serving: dict[str, NutrientResult]
    portion: dict[str, NutrientResult]
    portion_name: str | None = None


@dataclass(frozen=True)
class _Raw:
    total: Fraction
    known: int
    missing: tuple[str, ...]
    digits: int = 9


@dataclass
class _CalculationBudget:
    limits: Limits
    panels: dict[tuple[str, str], NutritionPanel]
    facts: dict[tuple[str, str, str], Nutrient]
    operations: int = 0
    paths: int = 0

    def step(self) -> None:
        self.operations += 1
        if self.operations > self.limits.max_calculation_operations:
            raise LimitError("nutrition operation budget exceeded")

    def missing(self, count: int = 1) -> None:
        self.paths += count
        if self.paths > self.limits.max_nutrition_paths:
            raise LimitError("nutrition missing-path budget exceeded")

    def bound(self, value: Fraction) -> Fraction:
        if (
            max(value.numerator.bit_length(), value.denominator.bit_length())
            > self.limits.max_calculation_bits
        ):
            raise LimitError("nutrition rational bit budget exceeded")
        return value


def _child_ratio(ingredient: Ingredient, child: Recipe) -> Fraction:
    amount = fraction(ingredient.quantity)
    if ingredient.unit == "recipe":
        return amount
    if child.total_yield is None:
        raise ConversionError("embedded recipe has no declared total yield")
    converted = convert_fraction(
        amount, ingredient.unit, child.total_yield.unit, ingredient.density_g_per_ml
    )
    return converted / fraction(child.total_yield.quantity)


def _total(
    current: Recipe,
    nutrient_id: str,
    index: dict[str, Recipe],
    cache: dict[tuple[str, str], _Raw],
    budget: _CalculationBudget,
) -> _Raw:
    key = current.id, nutrient_id
    if key in cache:
        return cache[key]
    total = Fraction(0)
    known = 0
    missing: list[str] = []
    digits = 9
    for ingredient in current.ingredients:
        budget.step()
        path = f"{current.id}/{ingredient.id}"
        panel = budget.panels.get((current.id, ingredient.id))
        nutrient = budget.facts.get((current.id, ingredient.id, nutrient_id))
        if nutrient is not None and panel is not None:
            try:
                amount = convert_fraction(
                    fraction(ingredient.quantity),
                    ingredient.unit,
                    panel.basis_unit,
                    ingredient.density_g_per_ml,
                )
                contribution = fraction(nutrient.value) * amount / fraction(panel.basis_quantity)
                if nutrient_id != "energy":
                    contribution = convert_fraction(
                        contribution, nutrient.unit, output_unit(nutrient_id)
                    )
            except ConversionError as exc:
                budget.missing()
                missing.append(f"{path}: {exc}")
                continue
            total = budget.bound(total + budget.bound(contribution))
            known += 1
            digits = min(digits, nutrient.significant_digits)
        elif ingredient.recipe_id in index:
            child = index[ingredient.recipe_id]
            try:
                ratio = _child_ratio(ingredient, child)
            except ConversionError as exc:
                budget.missing()
                missing.append(f"{path}: {exc}")
                continue
            raw = _total(child, nutrient_id, index, cache, budget)
            total = budget.bound(total + budget.bound(raw.total * ratio))
            known += int(raw.known > 0)
            if raw.known:
                digits = min(digits, raw.digits)
            budget.missing(len(raw.missing))
            missing.extend(f"{path}/{item}" for item in raw.missing)
        else:
            budget.missing()
            missing.append(f"{path}: missing {nutrient_id}")
    if not current.ingredients:
        budget.missing()
        missing.append(f"{current.id}: no ingredients")
    result = _Raw(total, known, tuple(missing), digits)
    cache[key] = result
    return result


def _result(
    raw: _Raw, unit: str, precision: int, multiplier: Fraction, budget: _CalculationBudget
) -> NutrientResult:
    status = "unavailable" if not raw.known else "partial" if raw.missing else "complete"
    digits = min(precision, raw.digits)
    return NutrientResult(
        rounded(budget.bound(raw.total * multiplier), digits) if raw.known else None,
        unit,
        status,
        raw.missing,
        digits,
    )


def calculate_nutrition(
    recipe: Recipe,
    *,
    nutrients: Sequence[str] | None = None,
    significant_digits: int = 3,
    portion: str | None = None,
    limits: Limits = DEFAULT_LIMITS,
) -> NutritionReport:
    """Recalculate from ingredient bases; stored recipe/serving declarations are not inputs."""
    validate_recipe(recipe, limits)
    require(
        type(significant_digits) is int and 1 <= significant_digits <= 9,
        "significant_digits must be 1..9",
    )
    index = recipe_index(recipe, limits)
    if nutrients is None:
        ids = list(DEFAULT_NUTRIENTS)
        ids.extend(
            sorted(
                {n.id for r in index.values() for p in r.nutrition for n in p.nutrients} - set(ids)
            )
        )
    else:
        ids = list(nutrients)
    require(len(ids) == len(set(ids)), "duplicate requested nutrient")
    require(
        all(isinstance(value, str) and NUTRIENT_ID.fullmatch(value) for value in ids),
        "invalid requested nutrient ID",
    )
    if len(ids) > limits.max_items:
        raise LimitError("too many requested nutrients")
    portion_factor = Fraction(1)
    if portion is not None:
        options = [option for option in recipe.serving_options if option.name == portion]
        require(len(options) == 1, "portion name must match exactly one serving option")
        portion_factor = fraction(options[0].servings)
    total: dict[str, NutrientResult] = {}
    per_serving: dict[str, NutrientResult] = {}
    portions: dict[str, NutrientResult] = {}
    cache: dict[tuple[str, str], _Raw] = {}
    panels = {
        (r.id, p.target_id): p
        for r in index.values()
        for p in r.nutrition
        if p.scope == "ingredient"
    }
    facts = {
        (recipe_id, target_id, n.id): n
        for (recipe_id, target_id), p in panels.items()
        for n in p.nutrients
    }
    budget = _CalculationBudget(limits, panels, facts)
    for nutrient_id in ids:
        raw = _total(recipe, nutrient_id, index, cache, budget)
        unit = output_unit(nutrient_id)
        total[nutrient_id] = _result(raw, unit, significant_digits, Fraction(1), budget)
        per_serving[nutrient_id] = _result(
            raw, unit, significant_digits, 1 / fraction(recipe.servings), budget
        )
        if portion is not None:
            portions[nutrient_id] = _result(
                raw, unit, significant_digits, portion_factor / fraction(recipe.servings), budget
            )
    return NutritionReport(total, per_serving, portions, portion)

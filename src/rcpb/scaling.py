from copy import deepcopy
from fractions import Fraction

from .limits import DEFAULT_LIMITS, Limits
from .model import Recipe
from .numbers import DecimalInput, exact_decimal, fraction
from .validation import require, validate_recipe


def _scale(recipe: Recipe, factor: Fraction, limits: Limits) -> Recipe:
    validate_recipe(recipe, limits)
    require(factor > 0, "scale factor must be positive")
    result = deepcopy(recipe)
    result.servings = exact_decimal(fraction(result.servings) * factor)
    for ingredient in result.ingredients:
        ingredient.quantity = exact_decimal(fraction(ingredient.quantity) * factor)
    if result.total_yield is not None:
        result.total_yield.quantity = exact_decimal(fraction(result.total_yield.quantity) * factor)
    if result.professional is not None:
        if result.professional.batch_size is not None:
            result.professional.batch_size.quantity = exact_decimal(
                fraction(result.professional.batch_size.quantity) * factor
            )
        result.professional.production_costs = []
    result.nutrition = [panel for panel in result.nutrition if panel.scope == "ingredient"]
    result.revision += 1
    validate_recipe(result, limits)
    return result


def scale_recipe(
    recipe: Recipe, factor: DecimalInput, *, limits: Limits = DEFAULT_LIMITS
) -> Recipe:
    """Return a scaled copy, preserving ingredient nutrient bases and child recipes."""
    return _scale(recipe, fraction(factor), limits)


def scale_to_servings(
    recipe: Recipe, servings: DecimalInput, *, limits: Limits = DEFAULT_LIMITS
) -> Recipe:
    validate_recipe(recipe, limits)
    return _scale(recipe, fraction(servings) / fraction(recipe.servings), limits)

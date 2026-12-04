from pathlib import Path

import pytest

from rcpb import Ingredient, Nutrient, NutritionPanel, Recipe


@pytest.fixture
def golden():
    return (Path(__file__).parent / "golden" / "minimal.rcpb").read_bytes()


@pytest.fixture
def nutritious():
    """Synthetic arithmetic inputs, not asserted food composition data."""
    return Recipe(
        "Synthetic arithmetic fixture",
        id="synthetic",
        servings=2,
        ingredients=[
            Ingredient("Synthetic A", 100, "g", id="a"),
            Ingredient("Synthetic B", 50, "g", id="b"),
        ],
        nutrition=[
            NutritionPanel(
                "ingredient",
                100,
                "g",
                [
                    Nutrient(
                        "energy", 200, "kcal", "Synthetic test input; not food data", "estimated"
                    ),
                    Nutrient("protein", 10, "g", "Synthetic test input", "estimated"),
                    Nutrient("carbohydrate", 20, "g", "Synthetic test input", "estimated"),
                    Nutrient("fat", 8, "g", "Synthetic test input", "estimated"),
                ],
                "a",
            ),
            NutritionPanel(
                "ingredient",
                100,
                "g",
                [
                    Nutrient("energy", 400, "kcal", "Synthetic test input", "estimated"),
                    Nutrient("protein", 20, "g", "Synthetic test input", "estimated"),
                    Nutrient("carbohydrate", 40, "g", "Synthetic test input", "estimated"),
                    Nutrient("fat", 16, "g", "Synthetic test input", "estimated"),
                ],
                "b",
            ),
        ],
    )

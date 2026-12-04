"""Original CC0 recipe examples; label data is attributed, not invented."""

import struct
import zlib
from copy import deepcopy
from pathlib import Path

from .codec import RCPBWriter
from .model import (
    Allergen,
    Checkpoint,
    Equipment,
    Extension,
    Ingredient,
    IngredientCost,
    Measurement,
    Media,
    Nutrient,
    NutritionPanel,
    ProductionCost,
    Professional,
    Recipe,
    Reference,
    ServingSize,
    Setting,
    Step,
    Substitution,
    SupplierReference,
    Variation,
    VariationChange,
)

MILK_SOURCE = "https://www.organicvalley.coop/products/whole-milk (Gallon UPC 093966007428; accessed 2026-12-04)"
SUGAR_SOURCE = "https://data.attribytes.com/products/sell_sheet/by_division_and_product/merchants-grocery-company/17405.pdf (Domino/ASR item 400368; accessed 2026-12-04)"
EXAMPLE_DATE = "2026-12-04T00:00:00Z"


def _png() -> bytes:
    # Original 1x1 RGB swatch, not a photograph of the recipe.
    def chunk(code: bytes, payload: bytes) -> bytes:
        return (
            struct.pack(">I", len(payload))
            + code
            + payload
            + struct.pack(">I", zlib.crc32(code + payload))
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(b"\x00\xc1\x8b\x56"))
        + chunk(b"IEND", b"")
    )


def milk_panel(target: str) -> NutritionPanel:
    # Gallon label; other package sizes on the source page have different values.
    facts = [
        ("energy", "150", "kcal", 2),
        ("protein", "8", "g", 1),
        ("carbohydrate", "12", "g", 2),
        ("fat", "8", "g", 1),
        ("saturated_fat", "5", "g", 1),
        ("trans_fat", "0", "g", 1),
        ("sugar", "11", "g", 2),
        ("added_sugar", "0", "g", 1),
        ("fiber", "0", "g", 1),
        ("sodium", "120", "mg", 2),
        ("cholesterol", "30", "mg", 1),
        ("vitamin_d", "2.6", "ug", 2),
        ("calcium", "280", "mg", 2),
        ("iron", "0.1", "mg", 1),
        ("potassium", "350", "mg", 2),
        ("vitamin_a", "70", "ug", 1),
    ]
    return NutritionPanel(
        "ingredient",
        240,
        "ml",
        [
            Nutrient(key, value, unit, MILK_SOURCE, "manufacturer", digits)
            for key, value, unit, digits in facts
        ],
        target,
    )


def sugar_panel(target: str) -> NutritionPanel:
    facts = [
        ("energy", 30, "kcal"),
        ("carbohydrate", 8, "g"),
        ("sugar", 8, "g"),
        ("fat", 0, "g"),
        ("protein", 0, "g"),
        ("sodium", 0, "mg"),
    ]
    return NutritionPanel(
        "ingredient",
        8,
        "g",
        [
            Nutrient(key, value, unit, SUGAR_SOURCE, "manufacturer", 1 if value in (0, 8) else 2)
            for key, value, unit in facts
        ],
        target,
    )


def example_recipes() -> dict[str, Recipe]:
    espresso = Recipe(
        "Espresso",
        id="example.espresso",
        created_at=EXAMPLE_DATE,
        description="A sample 36 g espresso yield; no nutrition value is inferred from dry coffee.",
        ingredients=[
            Ingredient("Ground coffee", 18, "g", id="coffee"),
            Ingredient("Water for extraction", 60, "ml", id="water"),
        ],
        steps=[
            Step(
                "Extract espresso to the target beverage mass.",
                id="extract",
                ingredient_ids=["coffee", "water"],
                duration_seconds=30,
                equipment_ids=["machine"],
            )
        ],
        total_yield=Measurement(36, "g"),
        equipment=[
            Equipment(
                "Espresso machine", id="machine", settings=[Setting("Target yield", "36", "g")]
            )
        ],
    )
    syrup = Recipe(
        "Vanilla Syrup",
        id="example.vanilla-syrup",
        servings=25,
        created_at=EXAMPLE_DATE,
        description="Illustrative formulation. Adjust water after cooling to the declared 500 g target yield.",
        ingredients=[
            Ingredient("Domino granulated sugar", 250, "g", id="sugar"),
            Ingredient("Water", 245, "g", id="water"),
            Ingredient("Vanilla extract", 5, "g", id="vanilla"),
        ],
        steps=[
            Step(
                "Dissolve the sugar in warm water. Cool, add vanilla, and adjust water to the target mass.",
                id="mix",
                ingredient_ids=["sugar", "water", "vanilla"],
            )
        ],
        serving_size=Measurement(20, "g"),
        total_yield=Measurement(500, "g"),
        nutrition=[sugar_panel("sugar")],
    )
    latte = Recipe(
        "Vanilla Latte",
        id="example.vanilla-latte",
        created_at=EXAMPLE_DATE,
        category="Beverage",
        tags=["coffee", "vanilla"],
        prep_seconds=120,
        difficulty="easy",
        ingredients=[
            Ingredient("Espresso", 36, "g", id="espresso"),
            Ingredient(
                "Organic Valley whole milk (gallon label)",
                180,
                "ml",
                id="milk",
                substitutions=[
                    Substitution(
                        "Oat beverage",
                        Measurement(180, "ml"),
                        "Supply its own nutrition and allergen information.",
                    )
                ],
            ),
            Ingredient("Vanilla syrup", 20, "g", id="syrup"),
        ],
        steps=[
            Step(
                "Combine espresso and syrup. Steam the milk, then pour and serve.",
                id="assemble",
                ingredient_ids=["espresso", "milk", "syrup"],
                equipment_ids=["pitcher"],
                image_ids=["swatch"],
            )
        ],
        nutrition=[milk_panel("milk")],
        allergens=[Allergen("Milk", ingredient_ids=["milk"])],
        equipment=[
            Equipment("Milk pitcher", id="pitcher", specification="Suitable for steaming milk")
        ],
        media=[
            Media(
                "swatch", "image/png", _png(), "Original 1x1 test swatch; not a recipe photograph"
            )
        ],
        serving_options=[ServingSize("small", 1), ServingSize("large", "1.5")],
        variations=[
            Variation(
                "Oat beverage variation",
                id="oat",
                notes="Nutrition must be replaced before recalculation.",
                changes=[
                    VariationChange("milk", Substitution("Oat beverage", Measurement(180, "ml")))
                ],
            )
        ],
        references=[
            Reference(
                "milk-source", "source", "Manufacturer nutrition label", MILK_SOURCE.split(" (")[0]
            )
        ],
        extensions=[
            Extension(
                "https://example.org/rcpb/example",
                1,
                "text/plain",
                b"Original interoperability example",
            )
        ],
    )
    nested = deepcopy(latte)
    nested.id = "example.latte-with-subrecipe"
    nested.ingredients[0].recipe_id = espresso.id
    nested.ingredients[2].recipe_id = syrup.id
    nested.subrecipes = [deepcopy(espresso), deepcopy(syrup)]
    cookies = Recipe(
        "Chocolate Chip Cookies",
        id="example.cookies",
        servings=24,
        created_at=EXAMPLE_DATE,
        ingredients=[
            Ingredient("Flour", 250, "g", id="flour"),
            Ingredient("Butter", 4, "oz", id="butter"),
            Ingredient("Domino granulated sugar", 150, "g", id="sugar"),
            Ingredient("Egg", 1, "count", id="egg"),
            Ingredient("Chocolate chips", 1, "cup_us", id="chips"),
            Ingredient("Salt", "0.5", "tsp_us", id="salt"),
        ],
        steps=[
            Step(
                "Cream butter and sugar, mix in egg, then fold in flour, salt and chocolate chips.",
                id="mix",
                ingredient_ids=["butter", "sugar", "egg", "flour", "salt", "chips"],
            ),
            Step(
                "Portion into 24 cookies and bake until done, following your kitchen's validated procedure.",
                id="bake",
                duration_seconds=720,
                temperature=Measurement(350, "degF"),
                equipment_ids=["oven"],
            ),
        ],
        total_yield=Measurement(24, "count"),
        equipment=[Equipment("Oven", id="oven")],
        nutrition=[sugar_panel("sugar")],
        allergens=[
            Allergen("Wheat", ingredient_ids=["flour"]),
            Allergen("Milk", ingredient_ids=["butter"]),
            Allergen("Egg", ingredient_ids=["egg"]),
        ],
        professional=Professional(
            batch_size=Measurement(24, "count"),
            waste_percent=0,
            storage="Follow your kitchen's validated storage procedure.",
            safety=[
                Checkpoint(
                    "Baking",
                    "Record the kitchen's validated bake procedure and verification results.",
                )
            ],
            ingredient_costs=[
                IngredientCost(
                    "sugar",
                    "2.50",
                    "USD",
                    Measurement(1, "kg"),
                    EXAMPLE_DATE,
                    "[SUPPLIER]",
                    "Illustrative cost, not a market quotation",
                )
            ],
            production_costs=[ProductionCost("Illustrative labor", 5, "USD", EXAMPLE_DATE)],
            production_notes="Prices are demonstration inputs. No shelf-life or safety certification is claimed.",
            suppliers=[SupplierReference("sugar", "[SUPPLIER]", "[PRODUCT REFERENCE]")],
        ),
    )
    milk = Recipe(
        "Whole Milk Portion",
        id="example.milk-nutrition-allergens",
        created_at=EXAMPLE_DATE,
        description="One manufacturer-labeled portion, demonstrating complete stored nutrient coverage.",
        ingredients=[
            Ingredient("Organic Valley whole milk (gallon UPC 093966007428)", 240, "ml", id="milk")
        ],
        steps=[Step("Measure one portion.", id="portion", ingredient_ids=["milk"])],
        serving_size=Measurement(240, "ml"),
        total_yield=Measurement(240, "ml"),
        nutrition=[milk_panel("milk")],
        allergens=[Allergen("Milk", ingredient_ids=["milk"])],
    )
    return {
        "vanilla-latte": latte,
        "espresso": espresso,
        "vanilla-syrup": syrup,
        "chocolate-chip-cookies": cookies,
        "latte-with-subrecipe": nested,
        "milk-nutrition-allergens": milk,
    }


def write_examples(directory: str | Path, *, overwrite: bool = False) -> list[Path]:
    destination = Path(directory)
    recipes = example_recipes()
    paths = [destination / f"{name}.rcpb" for name in recipes]
    if not overwrite:
        for path in paths:
            if path.exists():
                raise FileExistsError(f"{path} exists; use --force to replace example files")
    destination.mkdir(parents=True, exist_ok=True)
    for path, recipe in zip(paths, recipes.values(), strict=True):
        RCPBWriter.write(recipe, path)
    return paths

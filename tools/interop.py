"""Test-only Python bridge. File content is always genuine RCPB, never JSON.

Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
Original synthetic interoperability fixture data: CC0-1.0.
"""

import json
import sys
from pathlib import Path

from rcpb import (
    Equipment,
    Ingredient,
    Measurement,
    Nutrient,
    NutritionPanel,
    RCPBReader,
    RCPBWriter,
    Recipe,
    Reference,
    Setting,
    Step,
    UnknownSection,
    calculate_nutrition,
)
from rcpb.examples import example_recipes


def main() -> None:
    operation, filename = sys.argv[1:3]
    if operation == "write":
        recipe = Recipe(
            "\ufeffThé 🍵\x00 café",
            id="cross.python",
            servings="7",
            author="Synthetic interoperability fixture",
            description="Typed binary fields; no remote resources.",
            prep_seconds=9_007_199_254_740_993,
            cook_seconds=(1 << 64) - 1,
            revision=(1 << 64) - 2,
            created_at="0001-01-01T00:00:00Z",
            modified_at="2026-12-04T00:00:00Z",
            ingredients=[
                Ingredient("Large exact amount", "9223372036.854775807", "g", id="a"),
                Ingredient("Small exact amount", "0.000000001", "g", id="b"),
            ],
            steps=[
                Step(
                    "Mix\x00gently",
                    id="mix",
                    ingredient_ids=["a", "b"],
                    duration_seconds=9_007_199_254_740_993,
                    temperature=Measurement("-273.15", "degC"),
                    equipment_ids=["machine"],
                    image_ids=["swatch"],
                )
            ],
            equipment=[
                Equipment("Machine", id="machine", settings=[Setting("Pressure", "9", "bar")])
            ],
            media=example_recipes()["vanilla-latte"].media,
            references=[Reference("inert", "source", uri="javascript:must-not-execute")],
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
                            "Synthetic arithmetic fixture; not food data",
                            "estimated",
                        )
                    ],
                    "a",
                )
            ],
            unknown_sections=[UnknownSection("XTRA", b"\x00\xfffuture-data", 7)],
            format_minor=3,
        )
        RCPBWriter.write(recipe, filename)
    elif operation == "read":
        recipe = RCPBReader.read(filename)
        print(
            json.dumps(
                {
                    "name": recipe.name,
                    "id": recipe.id,
                    "servings": str(recipe.servings),
                    "revision": str(recipe.revision),
                    "prep_seconds": str(recipe.prep_seconds),
                    "cook_seconds": str(recipe.cook_seconds),
                    "quantities": [str(i.quantity) for i in recipe.ingredients],
                    "steps": [s.description for s in recipe.steps],
                    "unknown": [
                        {"code": s.code, "version": s.version, "payload": s.payload.hex()}
                        for s in recipe.unknown_sections
                    ],
                    "minor": recipe.format_minor,
                },
                ensure_ascii=True,
            )
        )
    elif operation == "nutrition":
        report = calculate_nutrition(RCPBReader.read(filename))
        print(
            json.dumps(
                {
                    key: {
                        "value": str(value.value) if value.value is not None else None,
                        "unit": value.unit,
                        "status": value.status,
                        "significantDigits": value.significant_digits,
                        "missing": len(value.missing),
                    }
                    for key, value in report.total.items()
                }
            )
        )
    elif operation == "roundtrip":
        RCPBWriter.write(RCPBReader.read(filename), Path(sys.argv[3]))
    else:
        raise ValueError("Unknown interoperability operation")


if __name__ == "__main__":
    main()

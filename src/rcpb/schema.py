"""Explicit v1 field registry shared by shape validation and the binary codec."""

from dataclasses import dataclass
from typing import Any

from . import model as m
from .numbers import DecimalInput

T, U, D, B, R, TS, RS, X = range(1, 9)


@dataclass(frozen=True)
class Field:
    id: int
    name: str
    kind: int
    required: bool = False
    child: type[Any] | None = None


def f(
    number: int, name: str, kind: int, required: bool = False, child: type[Any] | None = None
) -> Field:
    return Field(number, name, kind, required, child)


@dataclass
class Items:
    items: list[Any]


@dataclass
class Embedded:
    data: bytes


@dataclass
class YieldData:
    servings: DecimalInput
    serving_size: m.Measurement | None = None
    total_yield: m.Measurement | None = None
    serving_options: list[m.ServingSize] | None = None


SCHEMAS: dict[type[Any], tuple[Field, ...]] = {
    m.Measurement: (f(1, "quantity", D, True), f(2, "unit", T, True)),
    m.Substitution: (
        f(1, "name", T, True),
        f(2, "amount", R, child=m.Measurement),
        f(3, "notes", T),
        f(4, "recipe_id", T),
    ),
    m.Ingredient: (
        f(1, "id", T, True),
        f(2, "name", T, True),
        f(3, "quantity", D, True),
        f(4, "unit", T, True),
        f(5, "notes", T),
        f(6, "group", T),
        f(7, "optional", B),
        f(8, "substitutions", RS, child=m.Substitution),
        f(9, "recipe_id", T),
        f(10, "density_g_per_ml", D),
    ),
    m.Step: (
        f(1, "id", T, True),
        f(2, "description", T, True),
        f(3, "ingredient_ids", TS),
        f(4, "duration_seconds", U),
        f(5, "temperature", R, child=m.Measurement),
        f(6, "equipment_ids", TS),
        f(7, "notes", T),
        f(8, "image_ids", TS),
    ),
    m.ServingSize: (
        f(1, "name", T, True),
        f(2, "servings", D, True),
        f(3, "amount", R, child=m.Measurement),
    ),
    m.Metadata: (
        f(1, "id", T, True),
        f(2, "name", T, True),
        f(3, "description", T),
        f(4, "author", T),
        f(5, "created_at", T),
        f(6, "modified_at", T),
        f(7, "category", T),
        f(8, "tags", TS),
        f(9, "cuisine", T),
        f(10, "prep_seconds", U),
        f(11, "cook_seconds", U),
        f(12, "difficulty", T),
        f(13, "source", T),
        f(14, "attribution", T),
        f(15, "revision", U),
    ),
    YieldData: (
        f(1, "servings", D, True),
        f(2, "serving_size", R, child=m.Measurement),
        f(3, "total_yield", R, child=m.Measurement),
        f(4, "serving_options", RS, child=m.ServingSize),
    ),
    m.NutritionPanel: (
        f(1, "scope", T, True),
        f(2, "basis_quantity", D, True),
        f(3, "basis_unit", T, True),
        f(4, "nutrients", RS, child=m.Nutrient),
        f(5, "target_id", T),
    ),
    m.Nutrient: (
        f(1, "id", T, True),
        f(2, "value", D, True),
        f(3, "unit", T, True),
        f(4, "source", T, True),
        f(5, "method", T, True),
        f(6, "significant_digits", U),
    ),
    m.Allergen: (
        f(1, "name", T, True),
        f(2, "status", T),
        f(3, "verification", T),
        f(4, "source", T),
        f(5, "ingredient_ids", TS),
    ),
    m.Media: (
        f(1, "id", T, True),
        f(2, "mime_type", T, True),
        f(3, "data", X, True),
        f(4, "caption", T),
    ),
    m.Setting: (f(1, "key", T, True), f(2, "value", T, True), f(3, "unit", T)),
    m.Equipment: (
        f(1, "id", T, True),
        f(2, "name", T, True),
        f(3, "specification", T),
        f(4, "settings", RS, child=m.Setting),
    ),
    m.Reference: (
        f(1, "id", T, True),
        f(2, "kind", T, True),
        f(3, "title", T),
        f(4, "uri", T),
        f(5, "recipe_id", T),
        f(6, "attribution", T),
    ),
    m.VariationChange: (
        f(1, "ingredient_id", T, True),
        f(2, "substitution", R, True, m.Substitution),
    ),
    m.Variation: (
        f(1, "id", T, True),
        f(2, "name", T, True),
        f(3, "notes", T),
        f(4, "changes", RS, child=m.VariationChange),
    ),
    Embedded: (f(1, "data", X, True),),
    m.Checkpoint: (
        f(1, "name", T, True),
        f(2, "instruction", T, True),
        f(3, "verification", T),
        f(4, "source", T),
    ),
    m.IngredientCost: (
        f(1, "ingredient_id", T, True),
        f(2, "price", D, True),
        f(3, "currency", T, True),
        f(4, "basis", R, True, m.Measurement),
        f(5, "effective_at", T, True),
        f(6, "supplier", T),
        f(7, "source", T),
    ),
    m.ProductionCost: (
        f(1, "name", T, True),
        f(2, "amount", D, True),
        f(3, "currency", T, True),
        f(4, "effective_at", T, True),
    ),
    m.SupplierReference: (
        f(1, "ingredient_id", T, True),
        f(2, "supplier", T, True),
        f(3, "reference", T),
    ),
    m.Professional: (
        f(1, "batch_size", R, child=m.Measurement),
        f(2, "waste_percent", D),
        f(3, "yield_percent", D),
        f(4, "storage", T),
        f(5, "shelf_life_seconds", U),
        f(6, "safety", RS, child=m.Checkpoint),
        f(7, "ingredient_costs", RS, child=m.IngredientCost),
        f(8, "production_costs", RS, child=m.ProductionCost),
        f(9, "production_notes", T),
        f(10, "suppliers", RS, child=m.SupplierReference),
    ),
    m.Extension: (
        f(1, "namespace", T, True),
        f(2, "version", U, True),
        f(3, "media_type", T, True),
        f(4, "data", X, True),
    ),
}

# Canonical section order. None denotes a direct record instead of a list wrapper.
SECTIONS: dict[str, tuple[str, type[Any]]] = {
    "META": ("", m.Metadata),
    "INGR": ("ingredients", m.Ingredient),
    "STEP": ("steps", m.Step),
    "YILD": ("", YieldData),
    "NUTR": ("nutrition", m.NutritionPanel),
    "ALLR": ("allergens", m.Allergen),
    "MEDI": ("media", m.Media),
    "EQPT": ("equipment", m.Equipment),
    "REFS": ("references", m.Reference),
    "VARI": ("variations", m.Variation),
    "SUBR": ("subrecipes", Embedded),
    "PROF": ("professional", m.Professional),
    "EXTN": ("extensions", m.Extension),
}
REQUIRED = frozenset(("META", "INGR", "STEP", "YILD"))


def list_schema(child: type[Any]) -> tuple[Field, ...]:
    return (f(1, "items", RS, True, child),)

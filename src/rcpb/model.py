"""Application-independent recipe objects. Decimal inputs never accept floats."""

from __future__ import annotations

from dataclasses import dataclass, field
from uuid import uuid4

from .numbers import DecimalInput, decimal_value


def new_id() -> str:
    return str(uuid4())


@dataclass
class Measurement:
    quantity: DecimalInput
    unit: str

    def __post_init__(self) -> None:
        self.quantity = decimal_value(self.quantity)


@dataclass
class Substitution:
    name: str
    amount: Measurement | None = None
    notes: str = ""
    recipe_id: str | None = None


@dataclass
class Ingredient:
    name: str
    quantity: DecimalInput
    unit: str
    id: str = field(default_factory=new_id)
    notes: str = ""
    group: str = ""
    optional: bool = False
    substitutions: list[Substitution] = field(default_factory=list)
    recipe_id: str | None = None
    density_g_per_ml: DecimalInput | None = None

    def __post_init__(self) -> None:
        self.quantity = decimal_value(self.quantity)
        if self.density_g_per_ml is not None:
            self.density_g_per_ml = decimal_value(self.density_g_per_ml)


@dataclass
class Step:
    description: str
    id: str = field(default_factory=new_id)
    ingredient_ids: list[str] = field(default_factory=list)
    duration_seconds: int | None = None
    temperature: Measurement | None = None
    equipment_ids: list[str] = field(default_factory=list)
    notes: str = ""
    image_ids: list[str] = field(default_factory=list)


@dataclass
class ServingSize:
    name: str
    servings: DecimalInput
    amount: Measurement | None = None

    def __post_init__(self) -> None:
        self.servings = decimal_value(self.servings)


@dataclass
class Nutrient:
    id: str
    value: DecimalInput
    unit: str
    source: str
    method: str
    significant_digits: int = 3

    def __post_init__(self) -> None:
        self.value = decimal_value(self.value)


@dataclass
class NutritionPanel:
    scope: str
    basis_quantity: DecimalInput
    basis_unit: str
    nutrients: list[Nutrient] = field(default_factory=list)
    target_id: str = ""

    def __post_init__(self) -> None:
        self.basis_quantity = decimal_value(self.basis_quantity)


@dataclass
class Allergen:
    name: str
    status: str = "contains"
    verification: str = "declared"
    source: str = ""
    ingredient_ids: list[str] = field(default_factory=list)


@dataclass
class Media:
    id: str
    mime_type: str
    data: bytes
    caption: str = ""


@dataclass
class Setting:
    key: str
    value: str
    unit: str = ""


@dataclass
class Equipment:
    name: str
    id: str = field(default_factory=new_id)
    specification: str = ""
    settings: list[Setting] = field(default_factory=list)


@dataclass
class Reference:
    id: str
    kind: str
    title: str = ""
    uri: str = ""
    recipe_id: str | None = None
    attribution: str = ""


@dataclass
class VariationChange:
    ingredient_id: str
    substitution: Substitution


@dataclass
class Variation:
    name: str
    id: str = field(default_factory=new_id)
    notes: str = ""
    changes: list[VariationChange] = field(default_factory=list)


@dataclass
class Checkpoint:
    name: str
    instruction: str
    verification: str = "declared"
    source: str = ""


@dataclass
class IngredientCost:
    ingredient_id: str
    price: DecimalInput
    currency: str
    basis: Measurement
    effective_at: str
    supplier: str = ""
    source: str = ""

    def __post_init__(self) -> None:
        self.price = decimal_value(self.price)


@dataclass
class ProductionCost:
    name: str
    amount: DecimalInput
    currency: str
    effective_at: str

    def __post_init__(self) -> None:
        self.amount = decimal_value(self.amount)


@dataclass
class SupplierReference:
    ingredient_id: str
    supplier: str
    reference: str = ""


@dataclass
class Professional:
    batch_size: Measurement | None = None
    waste_percent: DecimalInput | None = None
    yield_percent: DecimalInput | None = None
    storage: str = ""
    shelf_life_seconds: int | None = None
    safety: list[Checkpoint] = field(default_factory=list)
    ingredient_costs: list[IngredientCost] = field(default_factory=list)
    production_costs: list[ProductionCost] = field(default_factory=list)
    production_notes: str = ""
    suppliers: list[SupplierReference] = field(default_factory=list)

    def __post_init__(self) -> None:
        for name in ("waste_percent", "yield_percent"):
            value = getattr(self, name)
            if value is not None:
                setattr(self, name, decimal_value(value))


@dataclass
class Extension:
    namespace: str
    version: int
    media_type: str
    data: bytes


@dataclass(frozen=True)
class UnknownSection:
    code: str
    payload: bytes
    version: int = 1
    required: bool = False


@dataclass
class Metadata:
    name: str
    id: str = field(default_factory=new_id)
    description: str = ""
    author: str = ""
    created_at: str | None = None
    modified_at: str | None = None
    category: str = ""
    tags: list[str] = field(default_factory=list)
    cuisine: str = ""
    prep_seconds: int | None = None
    cook_seconds: int | None = None
    difficulty: str = ""
    source: str = ""
    attribution: str = ""
    revision: int = 1


@dataclass
class Recipe(Metadata):
    servings: DecimalInput = 1
    ingredients: list[Ingredient] = field(default_factory=list)
    steps: list[Step] = field(default_factory=list)
    serving_size: Measurement | None = None
    total_yield: Measurement | None = None
    serving_options: list[ServingSize] = field(default_factory=list)
    nutrition: list[NutritionPanel] = field(default_factory=list)
    allergens: list[Allergen] = field(default_factory=list)
    media: list[Media] = field(default_factory=list)
    equipment: list[Equipment] = field(default_factory=list)
    references: list[Reference] = field(default_factory=list)
    variations: list[Variation] = field(default_factory=list)
    subrecipes: list[Recipe] = field(default_factory=list)
    professional: Professional | None = None
    extensions: list[Extension] = field(default_factory=list)
    unknown_sections: list[UnknownSection] = field(default_factory=list)
    required_sections: set[str] = field(default_factory=set)
    format_minor: int = 0

    def __post_init__(self) -> None:
        self.servings = decimal_value(self.servings)

    def add_ingredient(self, ingredient: Ingredient) -> None:
        self.ingredients.append(ingredient)

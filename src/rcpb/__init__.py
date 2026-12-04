"""RCPB wire 1.0 reference library. Software release: 1.0.0rc1."""

from .codec import FileInfo, RCPBReader, RCPBWriter, SectionInfo, dumps, inspect_bytes, loads
from .errors import CompatibilityError, ConversionError, LimitError, RCPBError, ValidationError
from .limits import Limits
from .model import (
    Allergen,
    Checkpoint,
    Equipment,
    Extension,
    Ingredient,
    IngredientCost,
    Measurement,
    Media,
    Metadata,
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
    UnknownSection,
    Variation,
    VariationChange,
)
from .nutrition import NutrientResult, NutritionReport, calculate_nutrition
from .scaling import scale_recipe, scale_to_servings
from .units import convert_quantity
from .validation import unresolved_references, validate_recipe

__version__ = "1.0.0rc1"
FORMAT_VERSION = (1, 0)

__all__ = [
    "FORMAT_VERSION",
    "Allergen",
    "Checkpoint",
    "CompatibilityError",
    "ConversionError",
    "Equipment",
    "Extension",
    "FileInfo",
    "Ingredient",
    "IngredientCost",
    "LimitError",
    "Limits",
    "Measurement",
    "Media",
    "Metadata",
    "Nutrient",
    "NutrientResult",
    "NutritionPanel",
    "NutritionReport",
    "ProductionCost",
    "Professional",
    "RCPBError",
    "RCPBReader",
    "RCPBWriter",
    "Recipe",
    "Reference",
    "SectionInfo",
    "ServingSize",
    "Setting",
    "Step",
    "Substitution",
    "SupplierReference",
    "UnknownSection",
    "ValidationError",
    "Variation",
    "VariationChange",
    "calculate_nutrition",
    "convert_quantity",
    "dumps",
    "inspect_bytes",
    "loads",
    "scale_recipe",
    "scale_to_servings",
    "unresolved_references",
    "validate_recipe",
]

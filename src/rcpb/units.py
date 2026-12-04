"""Closed v1 unit registry; all internal conversions are rational."""

from decimal import Decimal
from fractions import Fraction

from .errors import ConversionError, ValidationError
from .numbers import DecimalInput, fraction, round_to_exponent

UNITS: dict[str, tuple[str, Fraction]] = {
    "ug": ("mass", Fraction(1, 1_000_000)),
    "mg": ("mass", Fraction(1, 1000)),
    "g": ("mass", Fraction(1)),
    "kg": ("mass", Fraction(1000)),
    "oz": ("mass", Fraction("28.349523125")),
    "lb": ("mass", Fraction("453.59237")),
    "ml": ("volume", Fraction(1)),
    "l": ("volume", Fraction(1000)),
    "tsp_us": ("volume", Fraction("4.92892159375")),
    "tbsp_us": ("volume", Fraction("14.78676478125")),
    "fl_oz_us": ("volume", Fraction("29.5735295625")),
    "cup_us": ("volume", Fraction("236.5882365")),
    "pt_us": ("volume", Fraction("473.176473")),
    "qt_us": ("volume", Fraction("946.352946")),
    "gal_us": ("volume", Fraction("3785.411784")),
    "count": ("count", Fraction(1)),
    "serving": ("serving", Fraction(1)),
    "batch": ("batch", Fraction(1)),
    "recipe": ("recipe", Fraction(1)),
    "degC": ("temperature", Fraction(1)),
    "degF": ("temperature", Fraction(1)),
    "K": ("temperature", Fraction(1)),
}


def dimension(unit: str) -> str:
    try:
        return UNITS[unit][0]
    except (KeyError, TypeError) as exc:
        raise ConversionError(f"unknown unit: {unit!r}") from exc


def convert_fraction(
    amount: Fraction, source: str, target: str, density: DecimalInput | None = None
) -> Fraction:
    left, right = dimension(source), dimension(target)
    if left == right == "temperature":
        celsius = amount
        if source == "degF":
            celsius = (amount - 32) * Fraction(5, 9)
        elif source == "K":
            celsius = amount - Fraction("273.15")
        if celsius < Fraction("-273.15"):
            raise ConversionError("temperature is below absolute zero")
        if target == "degF":
            return celsius * Fraction(9, 5) + 32
        if target == "K":
            return celsius + Fraction("273.15")
        return celsius
    if left == right:
        return amount * UNITS[source][1] / UNITS[target][1]
    if {left, right} == {"mass", "volume"} and density is not None:
        known_density = fraction(density)
        if known_density <= 0:
            raise ConversionError("density must be positive")
        base = amount * UNITS[source][1]
        base = base / known_density if left == "mass" else base * known_density
        return base / UNITS[target][1]
    raise ConversionError(
        f"cannot convert {source} to {target} without an explicit compatible basis"
    )


def convert_quantity(
    amount: DecimalInput,
    source: str,
    target: str,
    *,
    density_g_per_ml: DecimalInput | None = None,
    decimal_places: int = 9,
) -> Decimal:
    """Convert with explicit half-even output rounding (default nine places)."""
    if type(decimal_places) is not int or not 0 <= decimal_places <= 9:
        raise ValidationError("decimal_places must be 0..9")
    result = convert_fraction(fraction(amount), source, target, density_g_per_ml)
    return round_to_exponent(result, -decimal_places)

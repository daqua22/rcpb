"""Context-independent exact inputs and rational arithmetic boundaries."""

from decimal import Decimal
from fractions import Fraction

from .errors import ValidationError

type DecimalInput = Decimal | str | int
I64_MIN = -(1 << 63)
I64_MAX = (1 << 63) - 1
U64_MAX = (1 << 64) - 1


def decimal_parts(value: DecimalInput) -> tuple[int, int]:
    if isinstance(value, bool) or not isinstance(value, (Decimal, str, int)):
        raise ValidationError(
            "decimal values require Decimal, string, or integer; floats are forbidden"
        )
    if isinstance(value, str) and len(value) > 256:
        raise ValidationError("decimal input is too long")
    try:
        number = Decimal(value)
    except (ValueError, ArithmeticError) as exc:
        raise ValidationError("invalid decimal") from exc
    if not number.is_finite():
        raise ValidationError("decimal must be finite")
    sign, digits, exponent = number.as_tuple()
    assert isinstance(exponent, int)
    if not any(digits):
        return 0, 0
    while exponent < 0 and digits[-1] == 0:
        digits = digits[:-1]
        exponent += 1
    if exponent < -9 or len(digits) + max(exponent, 0) > 19:
        raise ValidationError("decimal exceeds signed-64 coefficient / scale-9 representation")
    coefficient = int("".join(map(str, digits))) * (-1 if sign else 1)
    if exponent > 0:
        coefficient *= 10**exponent
    if not I64_MIN <= coefficient <= I64_MAX:
        raise ValidationError("decimal coefficient overflow")
    return coefficient, max(-exponent, 0)


def decimal_value(value: DecimalInput) -> Decimal:
    coefficient, scale = decimal_parts(value)
    return Decimal((int(coefficient < 0), tuple(map(int, str(abs(coefficient)))), -scale))


def fraction(value: DecimalInput) -> Fraction:
    return Fraction(decimal_value(value))


def exact_decimal(value: Fraction) -> Decimal:
    """Convert an exact result to the wire domain, or fail instead of rounding."""
    denominator = value.denominator
    twos = fives = 0
    while denominator % 2 == 0 and twos <= 9:
        twos += 1
        denominator //= 2
    while denominator % 5 == 0 and fives <= 9:
        fives += 1
        denominator //= 5
    scale = max(twos, fives)
    if denominator != 1 or scale > 9:
        raise ValidationError("exact result cannot be represented at scale <=9")
    coefficient = value.numerator * 2 ** (scale - twos) * 5 ** (scale - fives)
    return decimal_value(
        Decimal((int(coefficient < 0), tuple(map(int, str(abs(coefficient)))), -scale))
    )


def round_to_exponent(value: Fraction, exponent: int) -> Decimal:
    """Exact half-even rounding using integers, independent of Decimal context."""
    numerator, denominator = abs(value.numerator), value.denominator
    if exponent < 0:
        numerator *= 10 ** (-exponent)
    else:
        denominator *= 10**exponent
    coefficient, remainder = divmod(numerator, denominator)
    if remainder * 2 > denominator or (remainder * 2 == denominator and coefficient % 2):
        coefficient += 1
    return Decimal(
        (int(value < 0 and coefficient != 0), tuple(map(int, str(coefficient))), exponent)
    )


def rounded(value: Fraction, significant_digits: int) -> Decimal:
    if type(significant_digits) is not int or not 1 <= significant_digits <= 9:
        raise ValidationError("significant digits must be 1..9")
    if not value:
        return Decimal(0)
    numerator, denominator = abs(value.numerator), value.denominator
    adjusted = Decimal(numerator).adjusted() - Decimal(denominator).adjusted()
    below_power = (
        (numerator < denominator * 10**adjusted)
        if adjusted >= 0
        else (numerator * 10 ** (-adjusted) < denominator)
    )
    if below_power:
        adjusted -= 1
    result = round_to_exponent(value, adjusted - significant_digits + 1)
    sign, digits, exponent = result.as_tuple()
    assert isinstance(exponent, int)
    if len(digits) > significant_digits:
        return Decimal((sign, digits[:-1], exponent + 1))
    return result

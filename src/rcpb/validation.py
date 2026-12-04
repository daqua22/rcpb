"""Shape, semantics, references, and resource validation, independent of I/O."""

import re
from datetime import datetime
from typing import Any

from . import model as m
from .errors import CompatibilityError, LimitError, ValidationError
from .limits import DEFAULT_LIMITS, Limits
from .numbers import U64_MAX, decimal_parts, fraction
from .schema import (
    RS,
    SCHEMAS,
    SECTIONS,
    TS,
    B,
    D,
    Field,
    Items,
    R,
    T,
    U,
    X,
    YieldData,
    list_schema,
)
from .units import convert_fraction, dimension

IDENTIFIER = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,127}\Z", re.ASCII)
NUTRIENT_ID = re.compile(r"[a-z][a-z0-9_.-]{0,63}\Z", re.ASCII)
FOURCC = re.compile(r"[A-Z0-9]{4}\Z", re.ASCII)
DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\Z", re.ASCII)


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValidationError(message)


def shape(obj: Any, schema: tuple[Field, ...], limits: Limits, depth: int = 0) -> None:
    if depth > limits.max_record_depth:
        raise LimitError("record nesting depth exceeded")
    for field in schema:
        value = getattr(obj, field.name)
        if value is None:
            require(not field.required, f"missing field {field.name}")
            continue
        if field.kind == T:
            require(isinstance(value, str), f"{field.name} must be text")
            try:
                length = len(value.encode("utf-8"))
            except UnicodeEncodeError as exc:
                raise ValidationError("text contains invalid Unicode") from exc
            if length > limits.max_text_bytes:
                raise LimitError("text length exceeded")
        elif field.kind == U:
            require(type(value) is int and 0 <= value <= U64_MAX, f"{field.name} must be u64")
        elif field.kind == D:
            decimal_parts(value)
        elif field.kind == B:
            require(type(value) is bool, f"{field.name} must be bool")
        elif field.kind == X:
            require(isinstance(value, bytes), f"{field.name} must be bytes")
            if len(value) > limits.max_section_bytes:
                raise LimitError("byte field length exceeded")
        elif field.kind == R:
            assert field.child is not None
            require(isinstance(value, field.child), f"wrong record type for {field.name}")
            shape(value, SCHEMAS[field.child], limits, depth + 1)
        elif field.kind in (TS, RS):
            require(isinstance(value, list), f"{field.name} must be list")
            if len(value) > limits.max_items:
                raise LimitError("list item count exceeded")
            for item in value:
                if field.kind == TS:
                    shape(Items(item), (Field(1, "items", T),), limits, depth)
                else:
                    assert field.child is not None
                    require(
                        isinstance(item, field.child), f"wrong list record type for {field.name}"
                    )
                    shape(item, SCHEMAS[field.child], limits, depth + 1)


def _id(value: str) -> None:
    require(isinstance(value, str), "identifier must be text")
    require(bool(IDENTIFIER.fullmatch(value)), f"invalid identifier: {value!r}")


def _name(value: str) -> None:
    require(bool(value.strip()), "name or required text must not be empty")


def _date(value: str | None) -> None:
    if value is not None:
        require(bool(DATE.fullmatch(value)), "date must be UTC YYYY-MM-DDTHH:MM:SSZ")
        try:
            datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ")
        except ValueError as exc:
            raise ValidationError("invalid calendar date") from exc


def _unique(items: list[Any], key: str = "id") -> set[str]:
    values = [getattr(item, key) for item in items]
    require(len(set(values)) == len(values), f"duplicate {key}")
    if key == "id":
        for value in values:
            _id(value)
    return set(values)


def _measurement(value: m.Measurement | None, *, temperature: bool = False) -> None:
    if value is None:
        return
    kind = dimension(value.unit)
    if temperature:
        require(kind == "temperature", "step temperature must use temperature units")
        convert_fraction(fraction(value.quantity), value.unit, "K")
    else:
        require(kind != "temperature", "quantity cannot use temperature units")
        require(fraction(value.quantity) > 0, "quantity must be positive")


def _substitution(value: m.Substitution) -> None:
    _name(value.name)
    _measurement(value.amount)
    if value.recipe_id is not None:
        _id(value.recipe_id)


def reference_ids(recipe: m.Recipe) -> list[str]:
    result = [i.recipe_id for i in recipe.ingredients if i.recipe_id is not None]
    result.extend(
        s.recipe_id for i in recipe.ingredients for s in i.substitutions if s.recipe_id is not None
    )
    result.extend(
        c.substitution.recipe_id
        for v in recipe.variations
        for c in v.changes
        if c.substitution.recipe_id is not None
    )
    result.extend(r.recipe_id for r in recipe.references if r.recipe_id is not None)
    return result


def recipe_index(recipe: m.Recipe, limits: Limits = DEFAULT_LIMITS) -> dict[str, m.Recipe]:
    result: dict[str, m.Recipe] = {}
    objects: set[int] = set()
    stack = [(recipe, 0)]
    while stack:
        current, depth = stack.pop()
        require(isinstance(current, m.Recipe), "embedded value must be Recipe")
        if depth > limits.max_embed_depth:
            raise LimitError("embedded recipe depth exceeded")
        if len(result) >= limits.max_recipes:
            raise LimitError("recipe count exceeded")
        require(id(current) not in objects, "cyclic or repeated embedding")
        objects.add(id(current))
        _id(current.id)
        require(current.id not in result, "duplicate recipe ID in embedding tree")
        result[current.id] = current
        require(isinstance(current.subrecipes, list), "subrecipes must be list")
        if len(current.subrecipes) > limits.max_items:
            raise LimitError("list item count exceeded")
        stack.extend((child, depth + 1) for child in current.subrecipes)
    return result


def unresolved_references(recipe: m.Recipe, limits: Limits = DEFAULT_LIMITS) -> list[str]:
    index = recipe_index(recipe, limits)
    return sorted(
        {target for item in index.values() for target in reference_ids(item) if target not in index}
    )


def _acyclic(index: dict[str, m.Recipe], limits: Limits) -> None:
    edges = {key: set(reference_ids(value)) & index.keys() for key, value in index.items()}
    active: set[str] = set()
    heights: dict[str, int] = {}
    for start in index:
        stack = [(start, False)]
        while stack:
            node, exiting = stack.pop()
            if exiting:
                active.remove(node)
                heights[node] = max((1 + heights[child] for child in edges[node]), default=0)
                if heights[node] > limits.max_reference_depth:
                    raise LimitError("recipe reference depth exceeded")
            elif node not in heights:
                require(node not in active, "cyclic recipe reference")
                active.add(node)
                stack.append((node, True))
                stack.extend((child, False) for child in edges[node])


def validate_recipe(recipe: m.Recipe, limits: Limits = DEFAULT_LIMITS) -> None:
    index = recipe_index(recipe, limits)
    total_images = 0
    for current in index.values():
        require(isinstance(current.required_sections, set), "required_sections must be a set")
        require(
            all(
                isinstance(code, str)
                and code in SECTIONS
                and code not in ("META", "INGR", "STEP", "YILD")
                for code in current.required_sections
            ),
            "required_sections must name supported optional sections",
        )
        require(
            "PROF" not in current.required_sections or current.professional is not None,
            "required PROF needs professional data",
        )
        shape(current, SCHEMAS[m.Metadata], limits)
        shape(current, SCHEMAS[YieldData], limits)
        for code, (attr, cls) in SECTIONS.items():
            if code in ("META", "YILD", "SUBR"):
                continue
            value = getattr(current, attr)
            if code == "PROF":
                if value is not None:
                    require(isinstance(value, m.Professional), "professional must be Professional")
                    shape(value, SCHEMAS[cls], limits)
            else:
                shape(Items(value), list_schema(cls), limits)
        _name(current.name)
        require(
            type(current.format_minor) is int and 0 <= current.format_minor <= 255,
            "invalid minor version",
        )
        require(current.revision >= 1, "revision must be >=1")
        _date(current.created_at)
        _date(current.modified_at)
        if current.created_at and current.modified_at:
            require(current.modified_at >= current.created_at, "modification predates creation")
        require(current.difficulty in ("", "easy", "medium", "hard"), "invalid difficulty")
        require(fraction(current.servings) > 0, "servings must be positive")
        _measurement(current.serving_size)
        _measurement(current.total_yield)
        for option in current.serving_options:
            _name(option.name)
            require(fraction(option.servings) > 0, "serving option must be positive")
            _measurement(option.amount)
        ingredients = _unique(current.ingredients)
        equipment = _unique(current.equipment)
        images = _unique(current.media)
        _unique(current.steps)
        _unique(current.references)
        _unique(current.variations)
        for ingredient in current.ingredients:
            _name(ingredient.name)
            _measurement(m.Measurement(ingredient.quantity, ingredient.unit))
            if ingredient.density_g_per_ml is not None:
                require(fraction(ingredient.density_g_per_ml) > 0, "density must be positive")
            if ingredient.recipe_id is not None:
                _id(ingredient.recipe_id)
            for substitution in ingredient.substitutions:
                _substitution(substitution)
        for step in current.steps:
            _name(step.description)
            require(set(step.ingredient_ids) <= ingredients, "dangling step ingredient reference")
            require(set(step.equipment_ids) <= equipment, "dangling step equipment reference")
            require(set(step.image_ids) <= images, "dangling step image reference")
            _measurement(step.temperature, temperature=True)
        for item in current.equipment:
            _name(item.name)
            for setting in item.settings:
                _name(setting.key)
                _name(setting.value)
        require(
            len({(p.scope, p.target_id) for p in current.nutrition}) == len(current.nutrition),
            "duplicate nutrition panel",
        )
        for panel in current.nutrition:
            require(fraction(panel.basis_quantity) > 0, "nutrition basis must be positive")
            require(panel.scope in ("ingredient", "recipe", "serving"), "invalid nutrition scope")
            if panel.scope == "ingredient":
                require(panel.target_id in ingredients, "dangling nutrition ingredient reference")
                require(
                    dimension(panel.basis_unit) != "temperature", "invalid nutrition basis unit"
                )
            else:
                require(
                    not panel.target_id
                    and fraction(panel.basis_quantity) == 1
                    and panel.basis_unit == panel.scope,
                    "invalid declared nutrition basis",
                )
            nutrient_ids = [n.id for n in panel.nutrients]
            require(len(set(nutrient_ids)) == len(nutrient_ids), "duplicate nutrient ID")
            for nutrient in panel.nutrients:
                require(bool(NUTRIENT_ID.fullmatch(nutrient.id)), "invalid nutrient ID")
                require(fraction(nutrient.value) >= 0, "nutrient cannot be negative")
                require(
                    nutrient.unit == "kcal"
                    if nutrient.id == "energy"
                    else nutrient.unit in ("g", "mg", "ug"),
                    "invalid nutrient unit",
                )
                _name(nutrient.source)
                require(
                    nutrient.method in ("measured", "manufacturer", "estimated"),
                    "invalid nutrient method",
                )
                require(1 <= nutrient.significant_digits <= 9, "invalid nutrient precision")
        for allergen in current.allergens:
            _name(allergen.name)
            require(
                allergen.status in ("contains", "may_contain", "free_from"),
                "invalid allergen status",
            )
            require(
                allergen.verification in ("declared", "verified"), "invalid allergen verification"
            )
            if allergen.verification == "verified":
                _name(allergen.source)
            require(
                set(allergen.ingredient_ids) <= ingredients,
                "dangling allergen ingredient reference",
            )
        for media in current.media:
            if len(media.data) > limits.max_image_bytes:
                raise LimitError("embedded image exceeds size limit")
            total_images += len(media.data)
            if total_images > limits.max_total_image_bytes:
                raise LimitError("aggregate image limit exceeded")
            valid = (
                (media.mime_type == "image/png" and media.data.startswith(b"\x89PNG\r\n\x1a\n"))
                or (media.mime_type == "image/jpeg" and media.data.startswith(b"\xff\xd8\xff"))
                or (
                    media.mime_type == "image/webp"
                    and media.data.startswith(b"RIFF")
                    and media.data[8:12] == b"WEBP"
                )
            )
            require(valid, "unsupported image type or invalid image signature")
        for reference in current.references:
            require(reference.kind in ("recipe", "source"), "invalid reference kind")
            require(
                reference.kind != "recipe" or reference.recipe_id is not None,
                "recipe reference needs recipe_id",
            )
            if reference.recipe_id is not None:
                _id(reference.recipe_id)
        for variation in current.variations:
            _name(variation.name)
            targets = [c.ingredient_id for c in variation.changes]
            require(len(set(targets)) == len(targets), "duplicate variation target")
            require(set(targets) <= ingredients, "dangling variation target")
            for change in variation.changes:
                _substitution(change.substitution)
        professional = current.professional
        if professional is not None:
            _measurement(professional.batch_size)
            for value in (professional.waste_percent, professional.yield_percent):
                if value is not None:
                    require(0 <= fraction(value) <= 100, "percentage must be 0..100")
            for checkpoint in professional.safety:
                _name(checkpoint.name)
                _name(checkpoint.instruction)
                require(
                    checkpoint.verification in ("declared", "verified"),
                    "invalid checkpoint verification",
                )
                if checkpoint.verification == "verified":
                    _name(checkpoint.source)
            for cost in professional.ingredient_costs:
                require(cost.ingredient_id in ingredients, "dangling cost ingredient reference")
                require(fraction(cost.price) >= 0, "price must be nonnegative")
                _measurement(cost.basis)
                require(
                    bool(re.fullmatch(r"[A-Z]{3}", cost.currency, re.ASCII)),
                    "currency must be three uppercase letters",
                )
                _date(cost.effective_at)
            for production in professional.production_costs:
                _name(production.name)
                require(fraction(production.amount) >= 0, "cost must be nonnegative")
                require(
                    bool(re.fullmatch(r"[A-Z]{3}", production.currency, re.ASCII)),
                    "currency must be three uppercase letters",
                )
                _date(production.effective_at)
            for supplier in professional.suppliers:
                require(
                    supplier.ingredient_id in ingredients, "dangling supplier ingredient reference"
                )
                _name(supplier.supplier)
        _unique(current.extensions, "namespace")
        for extension in current.extensions:
            _name(extension.namespace)
            require(
                bool(re.fullmatch(r"[!-~]+", extension.namespace, re.ASCII))
                and (":" in extension.namespace or "." in extension.namespace),
                "namespace must be visible ASCII and contain '.' or ':'",
            )
            require(extension.version >= 1, "extension version must be >=1")
            _name(extension.media_type)
        require(isinstance(current.unknown_sections, list), "unknown_sections must be list")
        codes: set[str] = set()
        if len(current.unknown_sections) > limits.max_sections:
            raise LimitError("unknown section count exceeded")
        for unknown in current.unknown_sections:
            require(isinstance(unknown, m.UnknownSection), "unknown section has wrong type")
            require(isinstance(unknown.code, str), "FourCC must be text")
            require(bool(FOURCC.fullmatch(unknown.code)), "invalid FourCC")
            require(unknown.code not in codes, "duplicate unknown section")
            codes.add(unknown.code)
            require(
                type(unknown.version) is int and 0 <= unknown.version <= 65535,
                "invalid section version",
            )
            require(type(unknown.required) is bool, "required must be bool")
            if unknown.required:
                raise CompatibilityError("cannot write unknown required section")
            require(
                unknown.code not in ("META", "INGR", "STEP", "YILD"),
                "unknown section cannot replace a core section",
            )
            require(
                unknown.code not in SECTIONS or unknown.version != 1,
                "unknown section collides with known schema",
            )
            require(isinstance(unknown.payload, bytes), "unknown payload must be bytes")
            if len(unknown.payload) > limits.max_section_bytes:
                raise LimitError("unknown section exceeds size limit")
    _acyclic(index, limits)

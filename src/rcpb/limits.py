from dataclasses import dataclass, fields


@dataclass(frozen=True)
class Limits:
    max_file_bytes: int = 64 * 1024 * 1024
    max_total_bytes: int = 128 * 1024 * 1024
    max_section_bytes: int = 32 * 1024 * 1024
    max_sections: int = 64
    max_text_bytes: int = 1024 * 1024
    max_fields: int = 128
    max_items: int = 10_000
    max_record_depth: int = 16
    max_embed_depth: int = 8
    max_reference_depth: int = 32
    max_recipes: int = 256
    max_image_bytes: int = 8 * 1024 * 1024
    max_total_image_bytes: int = 32 * 1024 * 1024
    max_calculation_bits: int = 4096
    max_calculation_operations: int = 1_000_000
    max_nutrition_paths: int = 10_000

    def __post_init__(self) -> None:
        for field in fields(self):
            value = getattr(self, field.name)
            if type(value) is not int or value <= 0:
                raise ValueError(f"{field.name} must be a positive integer")


DEFAULT_LIMITS = Limits()

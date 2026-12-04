"""Offline rcpb command-line interface. See README for exit codes."""

import argparse
import sys
from collections.abc import Sequence
from typing import TextIO

from . import __version__
from .codec import RCPBReader, RCPBWriter
from .errors import CompatibilityError, LimitError, RCPBError
from .examples import write_examples
from .limits import Limits
from .nutrition import calculate_nutrition
from .scaling import scale_recipe
from .validation import unresolved_references


def _emit(message: object, *, file: TextIO | None = None) -> None:
    """Keep untrusted text from emitting terminal control sequences."""
    safe = "".join(
        f"\\x{ord(char):02x}"
        if (ord(char) < 32 and char not in "\n\t") or 127 <= ord(char) <= 159
        else char
        for char in str(message)
    )
    print(safe, file=file)


def _positive(value: str) -> int:
    try:
        result = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("must be a positive integer") from exc
    if result <= 0:
        raise argparse.ArgumentTypeError("must be a positive integer")
    return result


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="rcpb", description="Read, validate, and edit offline RCPB recipe files."
    )
    parser.add_argument("--version", action="version", version=f"rcpb {__version__} (wire 1.0)")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, help_text in [
        ("info", "Show recipe metadata"),
        ("validate", "Validate a file and its embedded recipes"),
        ("inspect", "Show section offsets and checksums"),
        ("nutrition", "Recalculate nutrition from known ingredient data"),
        ("scale", "Write a scaled copy"),
    ]:
        command = commands.add_parser(name, help=help_text)
        command.add_argument("file")
        command.add_argument("--max-file-bytes", type=_positive, default=Limits().max_file_bytes)
        command.add_argument("--max-image-bytes", type=_positive, default=Limits().max_image_bytes)
        command.add_argument("--max-embed-depth", type=_positive, default=Limits().max_embed_depth)
        if name == "nutrition":
            command.add_argument("--portion", help="A named serving option")
            command.add_argument(
                "--require-complete",
                action="store_true",
                help="Exit 5 when any calculated nutrient is incomplete",
            )
        if name == "scale":
            command.add_argument("--factor", required=True)
            command.add_argument("--output", required=True)
    example = commands.add_parser("examples", help="Create the six original binary examples")
    example.add_argument("--output-dir", default="rcpb-examples")
    example.add_argument("--force", action="store_true", help="Replace existing example files")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    try:
        if args.command == "examples":
            for path in write_examples(args.output_dir, overwrite=args.force):
                _emit(path)
            return 0
        limits = Limits(
            max_file_bytes=args.max_file_bytes,
            max_image_bytes=args.max_image_bytes,
            max_embed_depth=args.max_embed_depth,
        )
        if args.command == "inspect":
            info = RCPBReader.inspect(args.file, limits=limits)
            _emit(f"RCPB {info.major}.{info.minor}; {info.file_length} bytes; checksums valid")
            _emit("FourCC schema required offset payload_bytes CRC32")
            for section in info.sections:
                _emit(
                    f"{section.code:4} {section.version:6} {str(section.required):8} {section.offset:6} {section.payload_length:13} {section.checksum:08x}"
                )
            return 0
        recipe = RCPBReader.read(args.file, limits=limits)
        unresolved = unresolved_references(recipe, limits)
        if args.command == "info":
            _emit(
                f"{recipe.name}\nID: {recipe.id}\nFormat: 1.{recipe.format_minor}\nRevision: {recipe.revision}\nServings: {recipe.servings}"
            )
            _emit(
                f"Ingredients: {len(recipe.ingredients)}; steps: {len(recipe.steps)}; embedded recipes: {len(recipe.subrecipes)}"
            )
            _emit(f"Author: {recipe.author or '(unspecified)'}")
            _emit(f"Self-contained: {'no' if unresolved else 'yes'}")
            if unresolved:
                _emit("Unresolved recipe IDs: " + ", ".join(unresolved))
            if recipe.unknown_sections:
                _emit(
                    "Preserved opaque sections: "
                    + ", ".join(s.code for s in recipe.unknown_sections)
                )
        elif args.command == "validate":
            _emit(f"Valid RCPB 1.{recipe.format_minor}: {recipe.name}")
            if unresolved:
                _emit("Unresolved optional recipe references: " + ", ".join(unresolved))
        elif args.command == "scale":
            scaled = scale_recipe(recipe, args.factor, limits=limits)
            RCPBWriter.write(scaled, args.output, limits=limits)
            _emit(f"Wrote {args.output}; {scaled.servings} servings; revision {scaled.revision}")
            _emit(
                "Declared recipe/serving nutrition and whole-batch production costs were cleared for redeclaration."
            )
            if scaled.unknown_sections:
                _emit("Opaque sections were preserved; their semantics after scaling are unknown.")
        elif args.command == "nutrition":
            report = calculate_nutrition(recipe, portion=args.portion, limits=limits)
            _emit(
                f"{recipe.name}: calculated from ingredient data (stored total/serving declarations are excluded)"
            )
            for nutrient_id, total in report.total.items():
                serving = report.per_serving[nutrient_id]
                total_text = "unavailable" if total.value is None else f"{total.value} {total.unit}"
                serving_text = (
                    "unavailable" if serving.value is None else f"{serving.value} {serving.unit}"
                )
                _emit(
                    f"{nutrient_id}: total {total_text}; per serving {serving_text}; {total.status}"
                )
                if total.status == "partial":
                    _emit("  Numeric values are known subtotals only.")
                if args.portion:
                    part = report.portion[nutrient_id]
                    _emit(
                        f"  {args.portion}: {part.value if part.value is not None else 'unavailable'} {part.unit}; {part.status}"
                    )
                for missing in total.missing:
                    _emit(f"  Missing: {missing}")
            if args.require_complete and any(
                value.status != "complete" for value in report.total.values()
            ):
                return 5
        return 0
    except CompatibilityError as exc:
        _emit(f"rcpb: compatibility error: {exc}", file=sys.stderr)
        return 4
    except LimitError as exc:
        _emit(f"rcpb: resource limit: {exc}", file=sys.stderr)
        return 6
    except RCPBError as exc:
        _emit(f"rcpb: invalid recipe: {exc}", file=sys.stderr)
        return 3
    except OSError as exc:
        _emit(f"rcpb: I/O error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

import os
import subprocess
import sys
import sysconfig
from pathlib import Path

import pytest

from rcpb import RCPBReader, RCPBWriter, Recipe
from rcpb.examples import write_examples


def run(*args):
    return subprocess.run(
        [sys.executable, "-m", "rcpb", *map(str, args)], capture_output=True, text=True, check=False
    )


@pytest.mark.parametrize(
    "command,fragment",
    [
        ("info", "Self-contained: yes"),
        ("validate", "Valid RCPB 1.0"),
        ("inspect", "META"),
        ("nutrition", "complete"),
    ],
)
def test_read_commands(command, fragment):
    path = Path(__file__).parents[1] / "examples" / "milk-nutrition-allergens.rcpb"
    result = run(command, path)
    assert result.returncode == 0, result.stderr
    assert fragment in result.stdout and not result.stderr


def test_cli_scaling_and_example_creation(tmp_path):
    destination = tmp_path / "recipes"
    result = run("examples", "--output-dir", destination)
    assert result.returncode == 0, result.stderr
    assert len(list(destination.glob("*.rcpb"))) == 6
    output = tmp_path / "scaled.rcpb"
    result = run("scale", destination / "vanilla-latte.rcpb", "--factor", 2, "--output", output)
    assert result.returncode == 0, result.stderr
    assert RCPBReader.read(output).servings == 2
    assert run("validate", output).returncode == 0
    assert run("examples", "--output-dir", destination).returncode == 1
    assert run("examples", "--output-dir", destination, "--force").returncode == 0


def test_missing_nutrition_exit_code_and_named_portion():
    path = Path(__file__).parents[1] / "examples" / "vanilla-latte.rcpb"
    result = run("nutrition", path, "--require-complete", "--portion", "large")
    assert result.returncode == 5
    assert (
        "known subtotals" in result.stdout
        and "Missing:" in result.stdout
        and "large:" in result.stdout
    )


def test_cli_error_codes(tmp_path, golden):
    path = tmp_path / "input.rcpb"
    assert run("info", path).returncode == 1
    path.write_bytes(b"bad")
    result = run("validate", path)
    assert result.returncode == 3 and "Traceback" not in result.stderr
    path.write_bytes(golden)
    assert run("validate", path, "--max-file-bytes", 40).returncode == 6
    assert run("validate", path, "--max-file-bytes", 0).returncode == 2
    assert run("scale", path, "--factor", "NaN", "--output", tmp_path / "none").returncode == 3
    from .wire_helpers import envelope, sections

    path.write_bytes(envelope(sections(golden), major=99))
    result = run("validate", path)
    assert result.returncode == 4 and "compatibility" in result.stderr
    assert "Traceback" not in result.stderr


def test_example_preflight_does_not_partially_overwrite(tmp_path):
    existing = tmp_path / "espresso.rcpb"
    existing.write_bytes(b"user content")
    with pytest.raises(FileExistsError):
        write_examples(tmp_path)
    assert existing.read_bytes() == b"user content"
    assert list(tmp_path.iterdir()) == [existing]


def test_installed_console_entrypoint():
    binary = Path(sysconfig.get_path("scripts")) / ("rcpb.exe" if os.name == "nt" else "rcpb")
    result = subprocess.run([str(binary), "--version"], capture_output=True, text=True, check=False)
    assert result.returncode == 0 and "1.0.0rc1" in result.stdout


def test_recipe_text_cannot_emit_terminal_control_sequences(tmp_path):
    path = tmp_path / "control.rcpb"
    RCPBWriter.write(Recipe("Tea\x1b[31m", author="Name\x9b0m"), path)
    result = run("info", path)
    assert result.returncode == 0
    assert "\x1b" not in result.stdout and "\x9b" not in result.stdout
    assert "\\x1b" in result.stdout and "\\x9b" in result.stdout

"""Render a USD invoice from a JSON file. Monetary inputs are integer cents."""

import argparse
import json
from pathlib import Path
from string import Template

HERE = Path(__file__).resolve().parent


def money(cents):
    return f"${cents // 100:,}.{cents % 100:02d}"


def render(data):
    defaults = json.loads((HERE / "grove.json").read_text(encoding="utf-8"))["defaults"]
    invoice = {**defaults, **data}
    lines = []
    subtotal = 0
    for item in invoice["items"]:
        qty, unit = item["quantity"], item["unit_cents"]
        if type(qty) is not int or qty < 1 or type(unit) is not int or unit < 0:
            raise ValueError(
                "expected positive integer quantity and nonnegative unit cents"
            )
        subtotal += qty * unit
        lines.append(
            f"{item['label']}  ·  {qty} × {money(unit)}  =  {money(qty * unit)}"
        )
    if not lines:
        raise ValueError("at least one item is required")
    deposit = invoice["deposit_cents"]
    if type(deposit) is not int or not 0 <= deposit <= subtotal:
        raise ValueError("deposit must be integer cents between zero and the subtotal")
    layout = Template((HERE / "layout.txt").read_text(encoding="utf-8"))
    return layout.substitute(
        invoice,
        items="\n".join(lines),
        subtotal=money(subtotal),
        deposit=money(deposit),
        balance=money(subtotal - deposit),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    args = parser.parse_args()
    try:
        print(render(json.loads(args.input.read_text(encoding="utf-8"))), end="")
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"invoice: {error}\n")

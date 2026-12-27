import json
from pathlib import Path
import unittest

from invoice import render


class InvoiceTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads(
            Path(__file__).with_name("example.json").read_text(encoding="utf-8")
        )

    def test_deposit(self):
        text = render(self.data)
        self.assertIn("Subtotal     $255.00", text)
        self.assertIn("Balance due  $205.00", text)

    def test_defaults_and_cents(self):
        del self.data["deposit_cents"]
        self.data["items"] = [{"label": "Stamp", "quantity": 3, "unit_cents": 7}]
        self.assertIn("Balance due  $0.21", render(self.data))

    def test_invalid_amounts(self):
        for change in (
            {"deposit_cents": 25501},
            {"items": []},
            {"items": [{"label": "A", "unit_cents": 1.5, "quantity": 1}]},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                render({**self.data, **change})


if __name__ == "__main__":
    unittest.main()

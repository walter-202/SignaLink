"""Regression tests on the exact model delivered to the browser."""
import json
from pathlib import Path
import unittest
from unittest.mock import patch

from intent_fixture import fixture
from train_context import build_policy, decide, evaluate_both, train
from train_intent import digest

LAB = Path(__file__).resolve().parents[2] / "apps/web/src/features/model-lab"


class ContextTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.old = json.loads((LAB / "training-intent-r2.json").read_text(encoding="utf8"))
        cls.model = json.loads((LAB / "training-intent-r3.json").read_text(encoding="utf8"))
        cls.report, cls.cases = evaluate_both(cls.old, cls.model, fixture(2))

    def test_release_and_report_match(self):
        self.assertEqual(self.model["threshold"], self.old["threshold"])
        self.assertEqual(self.model["parent"], digest(self.old))
        self.assertEqual(self.report, json.loads((LAB / "training-context-report.json").read_text(encoding="utf8")))
        self.assertEqual(len(self.cases), 168)
        for name, group in self.report["groups"].items():
            if name.startswith("reserve"):
                self.assertEqual(group["overlap"], 0)
            for rev in ["r2", "r3"]:
                counts = group[rev]
                self.assertEqual(counts["correct"]+counts["errors"]+counts["refused"], counts["total"])

    def test_holdout_does_not_change_weights_or_policy(self):
        rows = fixture(2)
        for row in rows:
            if row["split"] == "test":
                row["text"] = "INÉDITO " + row["text"]
        self.assertEqual(build_policy(rows), self.model["policy"])
        self.assertEqual(train(self.old, rows)["weights"], train(self.old, fixture(2))["weights"])

    def test_context_is_not_persistent(self):
        for topic, expected in (("@TURNO","bookingDocument"), ("@REQUISITOS","requirementsDocument")):
            self.assertEqual(decide(self.model, "Documento", topic)["label"], expected)
            self.assertEqual(decide(self.model, "Costo", topic)["action"], "reset")
            self.assertEqual(decide(self.model, "Precio", topic)["label"], "cost")
            self.assertEqual(decide(self.model, "Documento", topic)["action"], "retain")
        self.assertEqual(decide(self.model, "Ayuda", "@INICIO")["action"], "direct")

    def test_invalid_and_ambiguous_inputs_abstain_before_inference(self):
        with patch("train_context.predict") as network:
            for text in ["NO", "SÍ", "COSTO TURNO", "O", "NO TURNO", "", "1234", "AYUDA "*12,
                         "CÉDULA PASAPORTE", "OTRA AYUDA", "HOLA POR FAVOR", "¿QUÉ?", "CAMBIAR"]:
                self.assertIsNone(decide(self.model,text,"@TURNO")["label"])
            self.assertIsNone(decide(self.model,"Documento","@INICIO")["label"])
            self.assertIsNone(decide(self.model,"Precio","@INVALIDO")["label"])
            network.assert_not_called()

    def test_confidence_cannot_override_contradiction_or_small_gap(self):
        for result in [("cost", .94, .90), ("cost", .96, .1), ("help", .999, .998)]:
            with patch("train_context.predict", return_value=result):
                self.assertEqual(decide(self.model,"Costo","@TURNO")["action"], "clarify")

    def test_rejects_unsupported_parent(self):
        with self.assertRaises(ValueError):
            train(dict(self.old, synthetic=False), fixture(2))


if __name__ == "__main__":
    unittest.main()

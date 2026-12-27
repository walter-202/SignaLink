import unittest
import numpy as np
from train_intent import accept, evaluate, fit, initialize, predict, run, unpack, validate
from intent_fixture import fixture


class IntentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base, cls.candidate, cls.report = run()

    def test_no_leaks(self):
        for field, value in (("participant", "test-0-0"), ("conversation", "test-0-0-0"),
                             ("synthetic", False), ("reviewed", False), ("turn", 1)):
            data = fixture(1)
            data[0][field] = value
            with self.assertRaises(ValueError):
                validate(data)
        data = fixture(2)
        next(r for r in data if r["split"] == "test")["text"] = data[0]["text"]
        with self.assertRaises(ValueError):
            validate(data)

    def test_warm_start_maps_names(self):
        vocab, labels, weights = initialize(fixture(2), self.base)
        previous = unpack(self.base)
        ids = [labels.index(s) for s in self.base["labels"]]
        np.testing.assert_array_equal(weights[0][[vocab.index(w) for w in self.base["vocab"]]], previous[0])
        np.testing.assert_array_equal(weights[1], previous[1])
        np.testing.assert_array_equal(weights[2][:, ids], previous[2])
        np.testing.assert_array_equal(weights[3][ids], previous[3])
        with self.assertRaises(ValueError):
            initialize(fixture(1), self.candidate)

    def test_test_data_does_not_affect_training(self):
        data = fixture(1)
        for row in data:
            if row["split"] == "test":
                row["text"] = "AUSENTE"
        trained = fit(data, 1)
        self.assertEqual(trained["weights"], self.base["weights"])

    def test_rejection_context_and_counts(self):
        m = self.candidate
        for text in ("NO", "NO QUIERO TURNO", "TURNO O AYUDA", "PALABRA NUEVA", "HOLA "*13, ""):
            self.assertIsNone(predict(m, text, "@INICIO"))
        self.assertIsNone(accept(("help", .99, .01), .9))
        self.assertIsNone(accept(("help", .5, .4), .9))
        for context, label in (("@TURNO","bookingDocument"), ("@REQUISITOS","requirementsDocument")):
            self.assertEqual(accept(predict(m, "DOCUMENTO", context), m["threshold"]), label)
        self.assertEqual(self.report["overall"]["conversations"], 36)
        self.assertEqual(self.report["memory"]["retained"], 48)
        self.assertEqual(self.report["before"]["refused"] > self.report["after"]["refused"],
                         "rejection" in self.report["regressions"])
        self.assertNotIn("participant", str(self.report))

    def test_conversation_needs_both_turns(self):
        rows = fixture(2)
        held = [r for r in rows if r["split"] == "test"]
        for row in held:
            if row["turn"] == 1:
                row["text"] = "DESCONOCIDO"
        self.assertEqual(evaluate(self.candidate, rows)["complete"], 0)


if __name__ == "__main__":
    unittest.main()

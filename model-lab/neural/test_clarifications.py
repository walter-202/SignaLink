"""The UI export and trainer must agree on eligibility, partition and revision."""
import unittest
from unittest.mock import patch
from train_clarifications import LAB, read, run, selected
from train_intent import digest


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.base = read(LAB / "training-intent-r3.json")
        library = read(LAB / "training-clarifications.json")
        self.plan = dict(schema="signalink.clarifications/v1", parent=digest(self.base), synthetic=True,
                         catalog=library["version"], approved=[dict(id=r["id"], label=r["label"])
                         for r in library["cases"] if r["label"]])

    def test_matches_panel(self):
        candidate, report = run(self.plan)
        self.assertEqual(report, read(LAB / "training-clarifications-report.json"))
        self.assertEqual(report["previous"]["lost"], 0)
        self.assertFalse(report["regression"])
        self.assertFalse(report["deploy"])
        self.assertTrue(candidate["labOnly"])
        self.assertEqual(report["approved"], 6)
        self.assertGreater(report["novel"]["candidate"]["correct"], report["novel"]["r3"]["correct"])
        self.assertEqual(report["ambiguous"]["candidate"]["clarified"], 6)

    def test_invalid_payload(self):
        for change in ({"approved":[]},{"synthetic":1},{"parent":"old"},{"catalog":"old"},
                       {"schema":"other"},{"text":"raw"},{"approved":None}):
            with self.assertRaises(ValueError):
                selected({**self.plan, **change}, self.base)

    def test_invalid_review(self):
        first = self.plan["approved"][0]
        for batch in ([first, first], [dict(first, text="raw")], [dict(first, label="cost")],
                      [dict(id="c3", label=None)], [dict(id="reserveSwitch", label="help")],
                      [dict(id="c1", label="bookingDocument")], [self.plan["approved"][-1]]):
            with self.assertRaises(ValueError):
                selected(dict(self.plan, approved=batch), self.base)

    def test_holdout_collision_before_fit(self):
        with patch("train_clarifications.PROBES", [("@INICIO", "Necesito apoyo gracias", "help")]), \
             patch("train_clarifications.fit") as fit, self.assertRaises(ValueError):
            try:
                run(self.plan)
            finally:
                fit.assert_not_called()

    def test_partial_batch_cannot_add_unreviewed_anchors(self):
        candidate, report = run(dict(self.plan, approved=self.plan["approved"][:1]))
        self.assertEqual(report["approved"], 1)
        self.assertEqual(set(candidate["vocab"]) - set(self.base["vocab"]), {"APOYO"})
        self.assertEqual(set(candidate["labels"]), set(self.base["labels"]))


if __name__ == "__main__":
    unittest.main()

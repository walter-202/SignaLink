import tempfile
import unittest
from pathlib import Path
import torch
from benchmark_distill import fixture
from distill import Calibration, export


class DistillationTests(unittest.TestCase):
    def test_calibration_cap_and_minority(self):
        x = torch.arange(604).reshape(-1,1)
        y = torch.tensor([0]*600+[1,2,2,2])
        cal = Calibration((x,y))
        self.assertEqual(len(set(cal.indices)),512)
        self.assertEqual(y[cal.indices[:3]].tolist(),[0,1,2])
        self.assertTrue({600,601,602,603}.issubset(cal.indices))
        for i in cal.indices:
            self.assertEqual(cal.get_next()["input"].item(), i)
        self.assertIsNone(cal.get_next())

    def test_permissions(self):
        with tempfile.TemporaryDirectory() as directory:
            dest = Path(directory)/"out"
            data = dict(schema="signalink-lsb-138/v2",version=1)
            for synthetic,allowed,opt_in in [(False,True,False),(False,False,True),(True,True,True)]:
                with self.assertRaisesRegex(ValueError,"permisos"):
                    export(dict(data,synthetic=synthetic,trainingAllowed=allowed),1,dest,
                           allow_authorized=opt_in)
            self.assertFalse(dest.exists())

    def test_isolation(self):
        data = fixture(126)
        data["samples"][0]["participant"] = next(s["participant"] for s in data["samples"] if s["split"]=="test")
        with tempfile.TemporaryDirectory() as directory, self.assertRaisesRegex(ValueError,"varios grupos"):
            export(data,1,Path(directory)/"out")

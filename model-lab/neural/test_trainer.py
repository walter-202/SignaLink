"""CPU unit tests. No web account, storage writes or real signers."""
import base64
import hashlib
import unittest
from unittest.mock import patch

from train_lsb import prepare, resample
import worker


def fixture():
    return [{"participant": f"P-{100+i}", "split": split, "sha256": f"{i:064x}",
             "gloss": "A" if i%2 else "B", "timeMs":[0, 20, 40, 50, 100],
             "features": [[(i%2)*2 + j/10]*138 for j in range(5)]}
            for i, split in enumerate(["train"]*32+["validation"]*2+["test"]*2)]


class Queue:
    def __init__(self):
        self.samples = fixture()
        self.job = dict(id="example", synthetic=True, version=1, revision=4, status="queued", epochs=2)
        self.calls = []

    def jobs(self, **filters):
        return [self.job] if all("eq."+str(self.job[k]).lower() == v for k,v in filters.items()) else []

    def rpc(self, name, **p):
        self.calls.append(name)
        if name == "studio_nn_claim":
            self.job["status"] = "running"
            return self.job.copy()
        if name == "studio_training_summary":
            return dict(version=1, synthetic=True, samples=self.samples)
        if name == "studio_sample_page":
            start = p["p_offset"]
            return self.samples[start:start+p["p_limit"]]
        if name == "studio_nn_finish":
            if p["p_error"]:
                self.job.update(status="failed")
            else:
                self.model = base64.b64decode(p["p_onnx_base64"])
                self.job.update(status="succeeded", model_sha256=hashlib.sha256(self.model).hexdigest())
            return
        raise AssertionError(name)


class Checks(unittest.TestCase):
    def test_clock_and_legacy(self):
        row = fixture()[0]
        x = resample(row)
        self.assertEqual(x.shape, (30,138))
        self.assertAlmostEqual(float(x[-1,0]), 0.4)
        self.assertGreater(x[15,0], resample({**row, "timeMs":None})[15,0])
        for change in ({"timeMs":[1,2,2,4,5]}, {"features":[[float("nan")]*138]*5},
                       {"features":[[1]*137]*5}, {"timeMs":None,"timing":True}):
            with self.assertRaises(ValueError):
                resample({**row, **change})

    def test_leakage_and_coverage(self):
        data = fixture()
        for change in ({"participant":" p-100 "},{"sha256":data[0]["sha256"]},
                       {"gloss":"C"},{"split":"train"}):
            with self.assertRaises(ValueError):
                prepare(data[:-1]+[{**data[-1], **change}])

    def test_simulation_is_opt_in(self):
        q = Queue()
        self.assertIsNone(worker.process(q, False))
        self.assertFalse(q.calls)
        metrics = worker.process(q, True)
        self.assertEqual(metrics["revision"],4)
        self.assertEqual(metrics["sha256"], q.job["model_sha256"])
        self.assertEqual(q.calls.count("studio_sample_page"),2)
        self.assertLessEqual(metrics["parity_max_abs"],0.001)
        self.assertFalse(metrics["training_allowed"])
        self.assertIsNone(worker.process(q, True))

    def test_failed_read_and_cancellation(self):
        q = Queue()
        q.samples[-1]["sha256"] = q.samples[0]["sha256"]
        with self.assertRaises(ValueError):
            worker.process(q, True)
        self.assertEqual(q.job["status"],"failed")
        self.assertFalse(hasattr(q,"model"))
        q = Queue()
        def cancel(*args, **kwargs):
            q.job["status"]="cancelled"
            return b"unused", {}
        original=q.rpc
        def reject_late(name, **p):
            if name=="studio_nn_finish" and q.job["status"]!="running":
                raise ValueError("Cancelled")
            return original(name, **p)
        with patch.object(worker,"train",cancel),patch.object(q,"rpc",reject_late):
            with self.assertRaises(ValueError):
                worker.process(q, True)
        self.assertFalse(hasattr(q,"model"))
        self.assertEqual(q.job["status"],"cancelled")


if __name__=="__main__":
    unittest.main()

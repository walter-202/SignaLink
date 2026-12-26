"""CPU unit tests. No web account, storage writes or real signers."""
import base64
import hashlib
import unittest
from unittest.mock import patch

import onnx
import torch

from train_lsb import TemporalNet, comparison, prepare, resample, restore_parent, train
import worker
from rehearsal import select_replay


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

    def test_reuse_with_shifted_labels(self):
        rows = fixture()
        payload, meta = train(rows, 2, version=1, synthetic=True)
        meta.update(revision=1)
        sets, *_ = prepare(rows)
        x = sets["train"][0]
        net = TemporalNet(x+10, 3)
        fresh = net.temporal[4].weight[0].clone()
        base, mapped = restore_parent((payload, meta), net, ["0", "A", "B"], 2, True)
        self.assertEqual(mapped.tolist(), [1, 2])
        self.assertTrue(torch.equal(fresh, net.temporal[4].weight[0]))
        self.assertTrue(torch.equal(base.mean, net.mean))
        torch.testing.assert_close(base(x), net(x)[:, mapped])
        # Check against the actual exported baseline, independently of our reader.
        import onnxruntime as ort
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        session = ort.InferenceSession(payload, opts, providers=["CPUExecutionProvider"])
        reference = session.run(None, {"input": x[:1].numpy()})[0]
        torch.testing.assert_close(torch.from_numpy(reference), base(x[:1]))
        for change in ({"sha256": "0"*64}, {"architecture":"other"}, {"synthetic":False},
                       {"dataset":2}, {"labels":["A","C"]}):
            with self.assertRaises(ValueError):
                restore_parent((payload, {**meta, **change}), net, ["0", "A", "B"], 2, True)
        invalid = onnx.load_from_string(payload)
        invalid.graph.initializer[0].dims[0] = 0
        other = invalid.SerializeToString()
        with self.assertRaises(ValueError):
            restore_parent((other, {**meta, "sha256":hashlib.sha256(other).hexdigest()}),
                           net, ["0", "A", "B"], 2, True)
        added = [{**rows[i], "sha256": f"{i+100:064x}", "gloss":"0"} for i in (0,32,34)]
        _, child = train(rows+added, 2, version=2, synthetic=True, parent=(payload, meta))
        self.assertEqual(child["parent_sha256"], meta["sha256"])
        self.assertEqual(child["comparison"]["new_classes"][0]["label"], "0")
        self.assertEqual(child["comparison"]["samples"], 2)

    def test_regression_despite_stable_accuracy(self):
        # A loses a hit while B gains one. New sign hits cannot cancel this warning.
        c = comparison(["A","B","C"], torch.tensor([0,1]), torch.tensor([0,0,1,1,2]),
                       torch.tensor([0,0,1,0,1]), torch.tensor([0,2,1,1,2]))
        self.assertEqual(c["before"]["accuracy"], c["after"]["accuracy"])
        self.assertEqual(c["regressions"], ["A"])
        self.assertTrue(c["regressed"])
        self.assertEqual(c["new_classes"], [{"label":"C","n":1,"correct":1}])
        stable = comparison(["A","B"], torch.tensor([0,1]), torch.arange(2),
                            torch.arange(2), torch.arange(2))
        self.assertFalse(stable["regressed"])
        self.assertEqual(stable["new_classes"], [])

    def test_replay_is_balanced_and_order_independent(self):
        old = fixture()
        old[2].update(participant=old[0]["participant"])
        old[4].update(region="LP")
        old[7].update(region="LP")
        # A new example of an existing sign also bypasses the historical cap.
        extra = [{**old[i], "sha256": f"{i+60:064x}"} for i in (0, 32, 34)]
        current = old + extra
        rows, meta = select_replay(old, current, 2)
        self.assertEqual((meta["available"], meta["retained"], meta["added"], meta["used"]),
                         (32, 4, 1, 5))
        self.assertEqual(len(rows), 11)
        self.assertTrue(all(r in rows for r in extra + old[-4:]))
        for label in ("A", "B"):
            picked = [r for r in rows if r in old[:32] and r["gloss"] == label]
            self.assertEqual(len({r["participant"] for r in picked}), 2)
            self.assertEqual({r.get("region", "BO") for r in picked}, {"LP", "BO"})
        reverse, other = select_replay(old[::-1], current[::-1], 2)
        self.assertEqual(meta, other)
        self.assertEqual(rows, reverse[::-1])
        self.assertEqual(select_replay(old, current, 64)[0], current)
        for limit in (0, True, 2.5, 65):
            with self.assertRaises(ValueError):
                select_replay(old, current, limit)
        for bad in (old, current[1:], current+[old[0]],
                    current+[{**old[-1], "participant":old[0]["participant"], "sha256":"f"*64}],
                    [{**old[0], "gloss":"C"}]+current[1:]):
            with self.assertRaises(ValueError):
                select_replay(old, bad, 1)

    def test_replay_keeps_test_and_reduces_optimizer_work(self):
        old = fixture()
        model, base = train(old, 1, version=1, synthetic=True)
        base.update(revision=1)
        current = old + [{**old[0], "sha256":"e"*64}]
        rows, replay = select_replay(old, current, 1)
        _, saved = train(rows, 2, version=2, synthetic=True, parent=(model,base), replay=replay)
        _, full = train(current, 2, version=2, synthetic=True, parent=(model,base))
        self.assertEqual(saved["train"], full["train"])
        self.assertEqual(saved["comparison"]["before"], full["comparison"]["before"])
        self.assertEqual(saved["resources"]["steps"], 2)
        self.assertEqual(full["resources"]["steps"], 4)
        self.assertEqual(saved["resources"]["train_tensor_bytes"], 3*30*138*4)
        self.assertNotIn("replay", full)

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

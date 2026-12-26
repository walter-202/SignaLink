"""Exercises for the validation-only acquisition signal and the worker's replay path."""
import base64
import hashlib
import unittest

import torch

from rehearsal import allocate, select_replay
from test_trainer import fixture, Queue
from train_lsb import train, validation_priorities
from worker import process


class ActiveTests(unittest.TestCase):
    def test_ties_confusions_and_order(self):
        scores = validation_priorities(["A","B"], torch.tensor([0,0,1]),
                                      torch.tensor([[0.,8.],[0.,8.],[0.,0.]]))
        a,b = sorted(scores["classes"], key=lambda r:r["label"])
        self.assertEqual((a["errors"],a["confused_with"]), (2,"B"))
        self.assertEqual(b["uncertainty"], 1.)
        self.assertEqual(scores["weights"], [a["priority"],b["priority"]])
        self.assertEqual(scores["classes"][0]["label"], "B")
        with self.assertRaises(ValueError):
            validation_priorities(["A","B"], torch.tensor([0,1]),torch.full((2,2),torch.nan))

    def test_budget_and_fallback(self):
        sizes = {"A":100,"B":100,"C":1}
        old = dict(labels=sorted(sizes))
        self.assertEqual(allocate(sizes, 8, old), ({"A":8,"B":8,"C":1}, False))
        parent = dict(old,active=dict(policy="validation/v1",weights=[1,0,0],total=3))
        for k in range(1,65):
            selected, adaptive = allocate(sizes, k, parent)
            self.assertTrue(adaptive)
            self.assertEqual(sum(selected.values()), 2*k+1)
            self.assertEqual(selected["C"],1)
            self.assertTrue(1 <= selected["B"] <= selected["A"] <= 64)
        self.assertGreater(allocate(sizes,8,parent)[0]["A"],8)
        for weights in ([1,0], [1,-1,0], [True,0,0], [1,0,float("nan")]):
            parent["active"]["weights"] = weights
            with self.assertRaises(ValueError):
                allocate(sizes,8,parent)

    def test_compact_report_keeps_all_weights(self):
        labels = [f"Z{i:03d}" for i in range(512)]
        active = validation_priorities(labels,torch.arange(512),torch.eye(512))
        self.assertTrue(active["truncated"])
        self.assertEqual(len(active["classes"]),20)
        self.assertEqual(len(active["weights"]),512)
        quotas,_ = allocate(dict.fromkeys(labels,3),2,dict(labels=labels,active=active))
        self.assertEqual(set(quotas.values()),{2})

    def test_test_set_never_drives_ranking(self):
        rows = fixture()
        changed = [{**r,"features":[[100]*138]*5} if r["split"]=="test" else r for r in rows]
        _, first = train(rows,2,version=1,synthetic=True)
        _, second = train(changed,2,version=1,synthetic=True)
        self.assertEqual(first["active"],second["active"])
        self.assertEqual(first["sha256"],second["sha256"])
        self.assertNotEqual(first["dataset_sha256"],second["dataset_sha256"])

    def test_worker_downloads_only_selected_rows(self):
        db = Queue()
        old = db.samples[:]
        model, base = train(old,2,version=1,synthetic=True)
        base.update(revision=1)
        db.job.update(parent_id="r1",replay_limit=2,version=2,revision=2)
        db.samples = old+[{**old[0],"sha256":"a"*64}]
        original_jobs,original_rpc = db.jobs,db.rpc
        fetched=[]
        def jobs(**filters):
            if filters.get("id")=="eq.r1":
                return [dict(id="r1",synthetic=True,version=1,revision=1,metrics=base,
                             model_sha256=hashlib.sha256(model).hexdigest())]
            return original_jobs(**filters)
        def rpc(name,**p):
            if name=="studio_training_summary":
                rows=old if p["p_version"]==1 else db.samples
                return dict(version=p["p_version"],synthetic=True,
                            samples=[{k:v for k,v in row.items() if k!="features"} for row in rows])
            if name=="studio_nn_download":
                return base64.b64encode(model).decode()
            if name=="studio_nn_selected_page":
                fetched.extend(p["p_hashes"])
                index = {row["sha256"]:row for row in db.samples}
                return [index[h] for h in p["p_hashes"]]
            self.assertNotEqual(name,"studio_sample_page")
            return original_rpc(name,**p)
        db.jobs,db.rpc=jobs,rpc
        report=process(db,True)
        selected,replay=select_replay(old,db.samples,2,base)
        self.assertEqual(fetched,[r["sha256"] for r in selected])
        self.assertEqual(report["replay"],replay)
        self.assertEqual((report["train"],replay["used"],len(fetched)),(33,5,9))
        self.assertEqual(replay["policy"],"adaptive/v1")

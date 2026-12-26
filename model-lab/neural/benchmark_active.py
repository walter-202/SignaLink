"""Paired synthetic benchmark. No live sessions, recordings or external models."""
from collections import Counter
import hashlib
import json
from pathlib import Path
from statistics import mean, median
import sys
import time

import numpy as np

from rehearsal import select_replay
from train_lsb import train

MODES = ("random_fixed", "priority_fixed", "random_adaptive", "priority_adaptive")
SEEDS = range(120, 126)
EPOCHS, REQUESTS, LIMIT = 12, 24, 8


def dataset(seed):
    """Two overlapping intents, four easy ones. Signers never cross partitions."""
    rng = np.random.default_rng(seed)
    base, candidates = [], []
    for intent in range(6):
        for part, count in (("train", 32), ("validation", 12), ("test", 30), ("pool", 12)):
            for i in range(count):
                split = "train" if part == "pool" else part
                key = f"{seed}-{intent}-{part}-{i}"
                frames = rng.normal(0, .38, size=(12, 138))
                frames += (i % 4 - 1.5) * .035
                if intent < 2:
                    frames[:, :14] += .46
                    frames[:, 14:24] += (.055 if intent else -.055)
                else:
                    frames[:, 20*intent:20*intent+14] += .48
                row = dict(sha256=hashlib.sha256(key.encode()).hexdigest(),
                           participant=f"{split}-{i}", split=split, region=f"R{i%4}",
                           intent=intent, features=frames.tolist(), timeMs=list(range(0,1200,100)))
                if part == "pool":
                    candidates.append(row)
                else:
                    base.append(dict(row, gloss=f"QA-{intent}"))
    rng.shuffle(candidates)
    return base, candidates


def choose(base, pool, active, prioritize):
    # In this fixture each training intent has one confirmed label and equal
    # support. Candidate labels are not consulted until the request is made.
    mapping = {r["intent"]:r["gloss"] for r in base if r["split"] == "train"}
    scores = {r["label"]:(r["priority"], r["errors"]/r["n"]) for r in active["classes"]}
    if prioritize:
        pool = sorted(pool, key=lambda r:scores[mapping[r["intent"]]], reverse=True)
    return pool[:REQUESTS]


def run(seed):
    base, pool = dataset(seed)
    blob, parent = train(base, EPOCHS, version=1, synthetic=True)
    parent["revision"] = 1
    rows = {}
    # Rotate the order to distribute setup cost.
    i = seed % len(MODES)
    for mode in MODES[i:]+MODES[:i]:
        start = time.perf_counter()
        requested = choose(base, pool, parent["active"], mode.startswith("priority"))
        # Simulated human review correctly identifies all proposed signs.
        added = [dict(r, gloss=f"QA-{r['intent']}") for r in requested]
        memory = parent if mode.endswith("adaptive") else None
        selected, replay = select_replay(base, base+added, LIMIT, memory)
        _, m = train(selected, EPOCHS, version=2, synthetic=True, parent=(blob,parent), replay=replay)
        elapsed = (time.perf_counter()-start)*1000
        scores = m["comparison"]["classes"]
        assert m["resources"]["steps"] == 36 and replay["used"] == 72
        rows[mode] = dict(accuracy=m["accuracy"], macro_f1=m["macro_f1"],
                          hits=sum(r["after"] for r in scores), total=m["test"],
                          hard_hits=sum(r["after"] for r in scores[:2]),
                          hard_requested=sum(r["intent"] < 2 for r in added),
                          held=Counter(r["gloss"] for r in selected
                                       if r["split"]=="train" and r not in added),
                          regressed=m["comparison"]["regressed"], regressions=m["comparison"]["regressions"],
                          elapsed_ms=round(elapsed, 3), steps=m["resources"]["steps"],
                          parity=m["parity_max_abs"])
    return dict(seed=seed, results=rows)


def benchmark():
    trials = [run(seed) for seed in SEEDS]
    summary = {}
    for mode in MODES:
        group = [trial["results"][mode] for trial in trials]
        summary[mode] = dict(
            accuracy=round(mean(r["accuracy"] for r in group),6),
            macro_f1=round(mean(r["macro_f1"] for r in group),6),
            hard_requested=sum(r["hard_requested"] for r in group),
            hard_hits=sum(r["hard_hits"] for r in group), hits=sum(r["hits"] for r in group),
            regressions=sum(r["regressed"] for r in group),
            median_ms=round(median(r["elapsed_ms"] for r in group),3))
    return dict(epochs=EPOCHS, requested=REQUESTS, retained=48, trials=trials, summary=summary)


if __name__ == "__main__":
    result = benchmark()
    Path(sys.argv[1]).write_text(json.dumps(result, indent=2, allow_nan=False)+"\n")
    print(json.dumps(result["summary"], indent=2))

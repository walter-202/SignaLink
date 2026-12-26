"""Linux CPU benchmark. Synthetic sequences only. Run in a fresh output directory."""
import argparse
import hashlib
import json
from pathlib import Path
from statistics import median
import subprocess
import sys
import time

import numpy as np

from rehearsal import select_replay
from train_lsb import train

MODES = ("scratch", "full", "memory")
EPOCHS, LIMIT = 12, 16


def manifest():
    old, new = [], []
    for label in range(10):
        for split, n in (("train", 220 if label < 8 else 40), ("validation", 10), ("test", 10)):
            for i in range(n):
                key = f"{label}/{split}/{i}"
                row = dict(sha256=hashlib.sha256(key.encode()).hexdigest(),
                           gloss=f"QA-{label}", participant=f"{split}-{i % 40}",
                           region=("LP", "SC", "CB", "OR")[i % 4], split=split)
                new.append(row)
                if label < 8 and (split != "train" or i < 200):
                    old.append(row)
    return old, new


def features(rows):
    # Generate only the requested sequences, as a stand-in for paginated reads.
    clock = np.linspace(0., 1., 12)[:, None]
    for row in rows:
        rng = np.random.default_rng(int(row["sha256"][:16], 16))
        label = int(row["gloss"][-1])
        x = rng.normal(0, 0.17, size=(12, 138))
        x += (int(row["participant"].split("-")[-1]) % 7 - 3) * 0.025
        x[:, label*13:label*13+13] += 0.5 + 0.25*np.sin(clock*np.pi + label)
        yield dict(row, features=x.tolist(), timeMs=list(range(0, 1200, 100)))


def trial(mode, folder):
    old, new = manifest()
    if mode == "base":
        blob, meta = train(features(old), EPOCHS, version=1, synthetic=True)
        meta["revision"] = 1
        (folder/"base.onnx").write_bytes(blob)
        (folder/"base.json").write_text(json.dumps(meta))
        return
    # Initialize the optimizer and ONNX runtime with the same small, disjoint
    # synthetic task in every process. No parameters survive train().
    warm = [{**r, "sha256": hashlib.sha256(("warm"+r["sha256"]).encode()).hexdigest()}
            for r in old if r["gloss"] in ("QA-0", "QA-1") and r["participant"].endswith("-0")]
    train(features(warm), 1, version=1, synthetic=True)
    start, cpu = time.perf_counter(), time.process_time()
    parent, replay = None, None
    if mode != "scratch":
        parent = ((folder/"base.onnx").read_bytes(), json.loads((folder/"base.json").read_text()))
    if mode == "memory":
        new, replay = select_replay(old, new, LIMIT)
    _, meta = train(features(new), EPOCHS, version=2, synthetic=True, parent=parent, replay=replay)
    wall_ms = 1000*(time.perf_counter()-start)
    cpu_ms = 1000*(time.process_time()-cpu)
    # ru_maxrss may include the launching process before exec. VmHWM covers
    # the current process image, including the runtime and its warm-up.
    peak = next(int(line.split()[1]) for line in Path("/proc/self/status").read_text().splitlines()
                if line.startswith("VmHWM:"))/1024
    print(json.dumps(dict(mode=mode, elapsed_ms=wall_ms, total_cpu_ms=cpu_ms, peak_rss_mib=peak,
                          loaded=len(new), used=meta.get("replay", {}).get("used", meta["train"]),
                          accuracy=meta["accuracy"], macro_f1=meta["macro_f1"],
                          f1_by_label=meta["f1_by_label"], comparison=meta.get("comparison"),
                          parity_max_abs=meta["parity_max_abs"], sha256=meta["sha256"],
                          **meta["resources"])))


def benchmark(folder, rounds):
    folder.mkdir(exist_ok=False)
    command = [sys.executable, str(Path(__file__).resolve()), str(folder), "--trial"]
    subprocess.run(command+["base"], check=True)
    records = []
    for i in range(rounds):
        offset = i % len(MODES)
        for mode in MODES[offset:]+MODES[:offset]:
            row = json.loads(subprocess.check_output(command+[mode], text=True))
            records.append(row)
            print(mode, round(row["elapsed_ms"]), "ms", row["accuracy"], flush=True)
    summary = {}
    for mode in MODES:
        group = [r for r in records if r["mode"] == mode]
        if len({r["sha256"] for r in group}) != 1:
            raise RuntimeError("Non-reproducible model")
        summary[mode] = {key: median(r[key] for r in group)
                         for key, value in group[0].items() if isinstance(value, (int, float))}
    report = dict(epochs=EPOCHS, limit=LIMIT, rounds=rounds, medians=summary, trials=records)
    (folder/"benchmark.json").write_text(json.dumps(report, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--rounds", type=int, choices=range(3, 13), default=3)
    parser.add_argument("--trial", choices=(*MODES, "base"), help=argparse.SUPPRESS)
    args = parser.parse_args()
    if sys.platform != "linux":
        parser.error("Linux required for peak RSS in KiB")
    if args.trial:
        trial(args.trial, args.output)
    else:
        benchmark(args.output, args.rounds)

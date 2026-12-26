"""Summarize benchmark_distill.py and the optional Linux Chromium resource probe."""
import argparse
import json
from statistics import mean, median
from pathlib import Path

NAMES = ("teacher", "control", "student", "int8", "control-int8")


def summarize(root, previous=None):
    trials = []
    for seed in range(126, 132):
        m = json.loads((root/str(seed)/"comparison.json").read_text(encoding="utf8"))
        if not (m["synthetic"] is True and m["epochs"] == 12 and
                m["counts"] == {"train":192, "validation":72, "test":180}):
            raise ValueError("Se requiere el ensayo sintético de referencia")
        trials.append(dict(seed=seed, results={name: {
            k: r[k] for k in ("hits", "bytes", "macro_f1", "regressions", "disagreements") if k in r
        } for name, r in m["models"].items()}))
    browser = json.loads((root/"browser.json").read_text(encoding="utf8"))
    if previous:
        first = json.loads(previous.read_text(encoding="utf8"))
        if first["chromium"] != browser["chromium"]:
            raise ValueError("Versiones de Chromium distintas")
        for r in browser["resources"]:
            r["round"] += 3
        browser["resources"] = first["resources"] + browser["resources"]
        browser["ui"] = first["ui"] + browser["ui"]
    summary = {}
    for name in NAMES:
        rows = [trial["results"][name] for trial in trials]
        perf = [r for r in browser["resources"] if r["name"] == name]
        if sorted(r["round"] for r in perf) != list(range(1, 7 if previous else 4)):
            raise ValueError("Ejecuta el ensayo con SIGNALINK_RESOURCES=1")
        hits = sum(r["hits"] for r in rows)
        summary[name] = dict(hits=hits, accuracy=hits/1080, macro_f1=mean(r["macro_f1"] for r in rows),
            alerts=sum(bool(r.get("regressions")) for r in rows), bytes=median(r["bytes"] for r in rows),
            **{k:round(median(r[k] for r in perf),3) for k in ("p50_us","p95_us","cpu_ms","rss_peak_kib")})
    return dict(synthetic=True, test_total=1080, browser_seed=126, chromium=browser["chromium"],
                summary=summary, trials=trials, probes=browser["resources"],
                panel=[dict(width=ui["width"], timings={r["name"]:{
                    k:round(r[k]*1000,3) for k in ("p50","p95")} for r in ui["results"]})
                       for ui in browser["ui"]], panel_unit="us")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path)
    parser.add_argument("--previous",type=Path)
    args = parser.parse_args()
    print(json.dumps(summarize(args.folder, args.previous),indent=2,allow_nan=False))

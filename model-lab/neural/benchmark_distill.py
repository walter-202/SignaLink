"""Reproduce the synthetic QA benchmark in a new private folder."""
import argparse
import json
from pathlib import Path
from benchmark_active import dataset
from distill import export, SCHEMA, prepare


def fixture(seed):
    rows, _ = dataset(seed)
    return dict(schema=SCHEMA, version=1, synthetic=True, trainingAllowed=False, samples=rows)


def benchmark(folder):
    folder.mkdir(parents=True,exist_ok=False)
    for seed in range(126,132):
        data = fixture(seed)
        output = folder/str(seed)
        summary = export(data,12,output)
        if seed == 126:
            x, y = prepare(data["samples"])[0]["test"]
            x.numpy().astype("<f4").tofile(folder/"test.f32")
            (folder/"truth.json").write_text(json.dumps(y.tolist()),encoding="utf8")
            (folder/"fixture.json").write_text(json.dumps(data,separators=(",",":")),encoding="utf8")
        print(seed,{name:r["hits"] for name,r in summary["models"].items()},flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path)
    benchmark(parser.parse_args().folder)

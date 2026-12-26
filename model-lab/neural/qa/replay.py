"""Replay only the synthetic neural QA fixture. Emits JSON or SQL to stdout.

Run fixture.sql in Supabase QA and save its result rows as result.json.
python replay.py expand result.json > fixture.json
Train this synthetic fixture with the QA-only option and 20 epochs.
python replay.py render ./neural-output --epochs 20 > /path/to/private/roundtrip.sql
Run that entire rendered transaction in QA. Never commit the rendered file.
"""

import argparse
import base64
import hashlib
import json
from collections import Counter
from pathlib import Path
import sys


def expand(path):
    response = json.loads(path.read_text(encoding="utf-8"))
    obj = response[0] if isinstance(response, list) else response
    if obj.get("lossless") is not True or len(obj["rows"]) != 30:
        raise ValueError("Malformed synthetic QA result")
    rows = obj["rows"]
    for row in rows:
        blocks = row.pop("blocks46")
        if len(blocks) != 5 or any(len(block) != 3 for block in blocks):
            raise ValueError("Expected 5 frames and three 46-value blocks")
        row["features"] = [[v for v in block for _ in range(46)] for block in blocks]
    if Counter(s["split"] for s in rows) != {"train": 18, "validation": 6, "test": 6}:
        raise ValueError("Unexpected group sizes")
    return json.dumps({
        "schema": "signalink-lsb-138/v2", "version": 1, "synthetic": True,
        "trainingAllowed": False, "extractor": "mediapipe-holistic-1.1.1/model-1",
        "sampling": "timestamps-ms-or-legacy-max100", "samples": rows,
    }, allow_nan=False, separators=(",", ":"))


def render(path, epochs):
    report = json.loads((path / "metrics.json").read_text(encoding="utf-8"))
    if sorted(report["labels"]) != ["QA-A", "QA-B", "QA-C"] or [
        report[k] for k in ("train", "validation", "test")
    ] != [18, 6, 6]:
        raise ValueError("Only the three-class QA fixture can be used")
    model = (path / "model.onnx").read_bytes()
    template = Path(__file__).with_name("roundtrip.sql").read_text(encoding="utf-8")
    if not model or not 1 <= epochs <= 30:
        raise ValueError("Check model and number of epochs")
    metrics = json.dumps(report, allow_nan=False, separators=(",", ":"))
    if "$$" in metrics or "\\" in metrics:
        raise ValueError("Metrics include unsupported SQL quoting")
    sql = (template.replace("__EPOCHS__", str(epochs))
           .replace("__MODEL_SHA256__", hashlib.sha256(model).hexdigest())
           .replace("__ONNX_BASE64__", base64.b64encode(model).decode("ascii"))
           .replace("__METRICS_JSON__", metrics.replace("'", "''")))
    if len(sql.encode("utf-8")) > 1_950_000:
        raise ValueError("Fixture exceeds connector query budget")
    return sql


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["expand", "render"])
    parser.add_argument("path", type=Path)
    parser.add_argument("--epochs", type=int, default=20)
    options = parser.parse_args()
    sys.stdout.write(expand(options.path) if options.action == "expand"
                     else render(options.path, options.epochs))


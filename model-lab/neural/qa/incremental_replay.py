"""Round trip for the two synthetic neural QA snapshots, with no committed writes.

Run incremental_fixture.sql in Supabase QA, save the JSON result as result.json.
python incremental_replay.py expand result.json ./input
Train input/v1.json (r1, 20 epochs) then input/v2.json (r2 from r1, 12 epochs)
with the synthetic QA flag. Keep each output in its own directory.
python incremental_replay.py render ./r1 ./r2 > /path/to/private/roundtrip.sql
Send that whole transaction to Supabase QA. Never commit the rendered SQL.
"""
import argparse
import base64
import hashlib
import json
from collections import Counter
from pathlib import Path
import sys


def expand(path, version):
    response = json.loads(path.read_text(encoding="utf-8"))
    if version not in (1, 2):
        raise ValueError('Unsupported fixture version')
    obj = response[0] if isinstance(response, list) else response
    if obj.get("lossless") is not True or obj.get("identical") is not True or len(obj["rows"]) != 40:
        raise ValueError("Malformed synthetic QA result")
    rows = obj["rows"][:30 if version == 1 else 40]
    for row in rows:
        blocks = row.pop("blocks46")
        if len(blocks) != 5 or any(len(block) != 3 for block in blocks):
            raise ValueError("Expected 5 frames and three 46-value blocks")
        row["features"] = [[v for v in block for _ in range(46)] for block in blocks]
    n = 2 + version
    if Counter(s["split"] for s in rows) != {"train": 6 * n, "validation": 2 * n, "test": 2 * n}:
        raise ValueError("Unexpected group sizes")
    return json.dumps({
        "schema": "signalink-lsb-138/v2", "version": version, "synthetic": True,
        "trainingAllowed": False, "extractor": "mediapipe-holistic-1.1.1/model-1",
        "sampling": "timestamps-ms-or-legacy-max100", "samples": rows,
    }, allow_nan=False, separators=(",", ":"))


def artifact(path, version):
    report = json.loads((path / "metrics.json").read_text(encoding="utf-8"))
    labels = ["QA-A", "QA-B", "QA-C", "QA-D"][:version + 2]
    if sorted(report["labels"]) != labels or [
        report[k] for k in ("train", "validation", "test")
    ] != [len(labels) * m for m in (6, 2, 2)]:
        raise ValueError("Only the matching synthetic fixture can be used")
    model = (path / "model.onnx").read_bytes()
    if report.get("synthetic") is not True or report.get("training_allowed") is not False:
        raise ValueError("Synthetic QA only")
    if report.get("dataset") != version or len(report["history"]) != (20 if version == 1 else 12):
        raise ValueError("Unexpected dataset or epochs")
    if not model or hashlib.sha256(model).hexdigest() != report.get("sha256"):
        raise ValueError("Missing or mismatched model")
    metrics = json.dumps(report, allow_nan=False, separators=(",", ":"))
    if "$$" in metrics or "\\" in metrics or "__" in metrics:
        raise ValueError("Metrics include unsupported SQL quoting or template tokens")
    return {
        "METRICS_JSON": metrics.replace("'", "''"),
        "SHA256": hashlib.sha256(model).hexdigest(),
        "ONNX_BASE64": base64.b64encode(model).decode("ascii"),
    }


def render(parent, child):
    prefix, marker, _ = Path(__file__).with_name("incremental_fixture.sql").read_text(
        encoding="utf-8"
    ).partition("-- Lossless compression")
    if not marker or "begin;" not in prefix or "rollback;" in prefix:
        raise ValueError("Missing fixture or transaction boundary")
    sql = prefix + Path(__file__).with_name("incremental_roundtrip.sql").read_text(encoding="utf-8")
    for version, (name, path) in enumerate((("PARENT", parent), ("CHILD", child)), 1):
        for key, value in artifact(path, version).items():
            sql = sql.replace(f"__{name}_{key}__", value)
    if len(sql.encode("utf-8")) > 1_950_000 or not sql.rstrip().endswith("rollback;"):
        raise ValueError("Invalid transaction or connector query budget exceeded")
    return sql


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    inputs = actions.add_parser("expand")
    inputs.add_argument("result", type=Path)
    inputs.add_argument("directory", type=Path)
    replay = actions.add_parser("render")
    replay.add_argument("parent", type=Path)
    replay.add_argument("child", type=Path)
    options = parser.parse_args()
    if options.action == "expand":
        options.directory.mkdir(parents=True, exist_ok=True)
        for version in (1, 2):
            target = options.directory / f"v{version}.json"
            target.write_text(expand(options.result, version), encoding="utf-8")
    else:
        sys.stdout.write(render(options.parent, options.child))

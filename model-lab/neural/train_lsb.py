"""Entrenamiento CPU de secuencias LSB aisladas. Ningún cambio al modelo en servicio."""
import copy
import hashlib
import io
import json
import re
import unicodedata
import time

import numpy as np
import onnx
import onnxruntime as ort
import torch
from torch import nn

SCHEMA = "signalink-lsb-138/v2"
SPLITS = ("train", "validation", "test")
SEED = 1543


def require(ok, message):
    if not ok:
        raise ValueError(message)


def normalize(value):
    require(isinstance(value, str) and value.strip(), "Identificador vacío")
    return unicodedata.normalize("NFC", value.strip()).upper()


def resample(row):
    raw = row["features"]
    require(isinstance(raw, list) and 5 <= len(raw) <= 100, "Longitud inválida")
    data = np.asarray(raw)
    require(data.shape == (len(raw), 138) and data.dtype.kind in "iuf"
            and np.isfinite(data).all() and np.abs(data).max() <= 1e6, "Vector inválido")
    if row.get("timeMs") is None:
        require(row.get("timing") is not True, "Reloj incompleto")
        clock = np.arange(len(raw))
    else:
        clock = np.asarray(row["timeMs"])
        require(clock.shape == (len(raw),) and clock.dtype.kind in "iu" and
                clock.min() >= 0 and clock.max() <= 17000 and
                np.all(clock[1:] > clock[:-1]), "Reloj inválido")
    target = np.linspace(clock[0], clock[-1], 30)
    hi = np.searchsorted(clock, target).clip(1, len(raw)-1)
    lo = hi-1
    mix = ((target-clock[lo]) / (clock[hi]-clock[lo]))[:, None]
    return (data[lo]*(1-mix) + data[hi]*mix).astype("float32")


def prepare(rows):
    owners, seen = {}, set()
    x, y, groups = [], [], []
    digest = hashlib.sha256()
    legacy = 0
    for row in rows:
        require(len(x) < 10000, "Demasiadas muestras")
        who, label = normalize(row["participant"]), normalize(row["gloss"])
        split, sha = row["split"], row["sha256"]
        require(split in SPLITS and len(label) <= 64, "Glosa o grupo inválido")
        require(owners.setdefault(who, split) == split, "Participante en varios grupos")
        require(re.fullmatch("[0-9a-f]{64}", sha) and sha not in seen, "Toma inválida o repetida")
        seen.add(sha)
        vector = resample(row)
        digest.update(json.dumps([sha, who, label, split], ensure_ascii=False).encode())
        digest.update(vector.astype("<f4").tobytes())
        legacy += row.get("timeMs") is None
        x.append(vector)
        y.append(label)
        groups.append(split)
    labels = sorted(set(y))
    require(2 <= len(labels) <= 512, "Se requieren de 2 a 512 glosas")
    ids = {label: i for i, label in enumerate(labels)}
    sets = {}
    for split in SPLITS:
        indexes = [i for i, name in enumerate(groups) if name == split]
        require({y[i] for i in indexes} == set(labels), "Cada glosa requiere los tres grupos")
        sets[split] = (torch.from_numpy(np.stack([x[i] for i in indexes])),
                       torch.tensor([ids[y[i]] for i in indexes], dtype=torch.long))
    return sets, labels, digest.hexdigest(), legacy


class TemporalNet(nn.Module):
    def __init__(self, train_x, classes):
        super().__init__()
        self.register_buffer("mean", train_x.mean((0, 1)))
        self.register_buffer("scale", train_x.std((0, 1), unbiased=False).clamp_min(0.001))
        self.project = nn.Linear(138, 16)
        self.temporal = nn.Sequential(nn.Conv1d(16, 16, 3, padding=1), nn.ReLU(),
                                      nn.AvgPool1d(5), nn.Flatten(), nn.Linear(96, classes))

    def forward(self, x):
        z = ((x-self.mean)/self.scale).clamp(-8, 8)
        return self.temporal(torch.relu(self.project(z)).transpose(1, 2))


def export_checked(net, examples, reference):
    out = io.BytesIO()
    torch.onnx.export(net, examples[:1], out, input_names=["input"], output_names=["logits"],
                      opset_version=17, dynamo=False)
    payload = out.getvalue()
    require(0 < len(payload) <= 4194304, "Tamaño ONNX inválido")
    onnx.checker.check_model(onnx.load_from_string(payload))
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = opts.inter_op_num_threads = 1
    runtime = ort.InferenceSession(payload, sess_options=opts, providers=["CPUExecutionProvider"])
    require(runtime.get_inputs()[0].shape == [1, 30, 138], "Contrato de entrada incompatible")
    worst = 0.0
    for x, expected in zip(examples.numpy(), reference.numpy()):
        result = runtime.run(["logits"], {"input": x[None]})[0]
        require(result.shape == (1, len(expected)) and np.isfinite(result).all(), "Salida inválida")
        worst = max(worst, float(np.max(np.abs(result[0]-expected))))
        require(worst <= 0.001 and result.argmax() == expected.argmax(), "Diferencia de inferencia")
    return payload, worst


ARCH = "temporal-conv-16/v1"


def restore_parent(parent, net, labels, version, synthetic):
    """Read data tensors only. Never execute a downloaded graph or deserialize pickle."""
    payload, meta = parent
    old = meta["labels"]
    require(meta["architecture"] == ARCH and meta["input"] == [1, 30, 138]
            and meta["opset"] == 17 and meta["synthetic"] is synthetic
            and 0 < meta["dataset"] < version and type(meta["revision"]) is int
            and meta["revision"] > 0, "Origen incompatible")
    require(isinstance(old, list) and 2 <= len(old) <= len(labels)
            and old == sorted(set(old)) and set(old) <= set(labels), "Glosas incompatibles")
    require(0 < len(payload) <= 4194304 and hashlib.sha256(payload).hexdigest() == meta["sha256"],
            "Hash ONNX incorrecto")
    graph = onnx.load_from_string(payload).graph
    base = TemporalNet(net.mean.view(1, 1, -1), len(old))
    state = base.state_dict()
    require(not graph.sparse_initializer and len(graph.initializer) == len(state),
            "Número de tensores incompatible")
    taken = set()
    for tensor in graph.initializer:
        # PyTorch exports the first Linear as a MatMul with transposed weights.
        transpose = re.fullmatch(r"onnx::MatMul_\d+", tensor.name) is not None
        name = "project.weight" if transpose else tensor.name
        require(name in state and name not in taken and not tensor.external_data
                and tensor.data_location == onnx.TensorProto.DEFAULT
                and tensor.data_type == onnx.TensorProto.FLOAT
                and len(tensor.raw_data) == state[name].numel()*4, "Tensor ONNX incompatible")
        value = torch.from_numpy(np.frombuffer(tensor.raw_data, dtype="<f4").copy())
        shape = tuple(reversed(tensor.dims)) if transpose else tuple(tensor.dims)
        require(shape == tuple(state[name].shape) and torch.isfinite(value).all()
                and (name != "scale" or value.min() >= 0.001), "Valores ONNX inválidos")
        state[name] = value.reshape(tuple(tensor.dims)).T if transpose else value.reshape(shape)
        taken.add(name)
    base.load_state_dict(state)
    # Keep the parent's normalizer. A new sorted gloss can shift every classifier row.
    indexes = [labels.index(label) for label in old]
    expanded = net.state_dict()
    for name, value in state.items():
        if name.startswith("temporal.4."):
            expanded[name][indexes] = value
        else:
            expanded[name] = value
    net.load_state_dict(expanded)
    return base.eval(), torch.tensor(indexes)


def comparison(labels, ref_ids, truth, before, after):
    """before is already mapped into the child's vocabulary, including shifted IDs."""
    known = torch.isin(truth, ref_ids)
    common = truth[known]
    previous, current = before[known], after[known]
    records, additions, losses = [], [], []
    for i, label in enumerate(labels):
        actual = truth == i
        n = int(actual.sum())
        hits = int((actual & (after == i)).sum())
        if i not in ref_ids:
            additions.append(dict(label=label, n=n, correct=hits))
            continue
        prior = int((actual & (before == i)).sum())
        records.append(dict(label=label, n=n, before=prior, after=hits))
        if hits < prior:
            losses.append(label)

    def evaluate(guess):
        f1 = [2*int(((common == i) & (guess == i)).sum()) /
              (int((common == i).sum()) + int((guess == i).sum())) for i in ref_ids.tolist()]
        return dict(accuracy=int((guess == common).sum())/len(common), macro_f1=sum(f1)/len(f1))

    a, b = evaluate(previous), evaluate(current)
    return dict(samples=len(common), before=a, after=b, classes=records, new_classes=additions,
                regressions=losses, regressed=bool(losses) or any(b[k]+1e-12 < a[k] for k in a))


def validation_priorities(labels, targets, logits):
    """Acquisition signal for the next cycle, independent of test predictions."""
    require(logits.shape == (len(targets), len(labels)) and torch.isfinite(logits).all(),
            "Validación inválida")
    top = logits.softmax(dim=1).topk(2, dim=1).values
    margins = (top[:, 0] - top[:, 1]).clamp(0, 1)
    guesses = logits.argmax(1)
    rows, weights = [], []
    for i, label in enumerate(labels):
        mask = targets == i
        n = int(mask.sum())
        require(n > 0, "Falta validación por glosa")
        misses = guesses[mask & (guesses != i)]
        errors = len(misses)
        confused = labels[int(torch.bincount(misses).argmax())] if errors else None
        doubt = 1 - float(margins[mask].mean())
        score = round(.65 * errors / n + .35 * doubt, 6)
        rows.append(dict(label=label, n=n, errors=errors, confused_with=confused,
                         uncertainty=round(doubt, 6), priority=score))
        weights.append(score)
    rows.sort(key=lambda row: (-row["priority"], -row["errors"], row["label"]))
    # Full vector follows the stable class order. Bound the human-readable diagnostics.
    shown = rows if len(rows) <= 64 else rows[:20]
    return dict(policy="validation/v1", weights=weights, classes=shown,
                total=len(rows), truncated=len(shown) < len(rows))


def train(rows, epochs, *, version, synthetic, pulse=lambda: None, parent=None, replay=None):
    require(type(epochs) is int and 1 <= epochs <= 30, "Épocas inválidas")
    torch.set_num_threads(2)
    torch.manual_seed(SEED)
    torch.use_deterministic_algorithms(True)
    splits, labels, data_hash, legacy = prepare(rows)
    train_x, train_y = splits["train"]
    val_x, val_y = splits["validation"]
    if replay is not None:
        require(parent and replay["used"] == len(train_y) and replay["available"] == parent[1]["train"],
                "Memoria inconsistente")
    net = TemporalNet(train_x, len(labels))
    if parent is None:
        optimizer = torch.optim.AdamW(net.parameters(), lr=0.005)
    else:
        base, ref_ids = restore_parent(parent, net, labels, version, synthetic)
        # Rehearse selected training examples, adapting shared layers more slowly.
        optimizer = torch.optim.AdamW([
            {"params": list(net.project.parameters()) + list(net.temporal[0].parameters()), "lr": 0.001},
            {"params": net.temporal[4].parameters(), "lr": 0.005},
        ])
    loss_fn = nn.CrossEntropyLoss()
    best, weights, history = float("inf"), None, []
    fit = cpu = steps = 0
    for epoch in range(1, epochs+1):
        pulse()
        start, cpu_start = time.perf_counter_ns(), time.process_time_ns()
        net.train()
        running = 0.
        for idx in torch.randperm(len(train_y)).split(32):
            optimizer.zero_grad(set_to_none=True)
            loss = loss_fn(net(train_x[idx]), train_y[idx])
            require(torch.isfinite(loss).item(), "Pérdida no finita")
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            optimizer.step()
            steps += 1
            running += loss.item()*len(idx)
        net.eval()
        with torch.no_grad():
            val_loss = loss_fn(net(val_x), val_y).item()
        history.append({"epoch": epoch, "train_loss": running/len(train_y), "val_loss": val_loss})
        if val_loss < best:
            best, best_epoch, weights = val_loss, epoch, copy.deepcopy(net.state_dict())
        fit += time.perf_counter_ns() - start
        cpu += time.process_time_ns() - cpu_start
    require(weights is not None, "Validación fallida")
    pulse()
    net.load_state_dict(weights)
    net.eval()
    with torch.no_grad():
        active = validation_priorities(labels, val_y, net(val_x))
    test_x, test_y = splits["test"]
    with torch.no_grad():
        logits = net(test_x)
        test_loss = loss_fn(logits, test_y).item()
        pred = logits.argmax(1)
    scores = []
    for i in range(len(labels)):
        actual, guessed = test_y == i, pred == i
        scores.append(2*int((actual & guessed).sum()) / (int(actual.sum()) + int(guessed.sum())))
    model, diff = export_checked(net, test_x, logits)
    report = {
        "active": active, "architecture": ARCH, "dataset": version, "synthetic": synthetic,
        "training_allowed": not synthetic, "input": [1, 30, 138], "opset": 17,
        "labels": labels, "seed": SEED, "best_epoch": best_epoch, "history": history,
        "validation_loss": best, "loss": test_loss, "parity_max_abs": diff,
        "accuracy": int((pred == test_y).sum())/len(test_y), "macro_f1": sum(scores)/len(scores),
        "f1_by_label": scores, "legacy_clock": legacy, "dataset_sha256": data_hash,
        "sha256": hashlib.sha256(model).hexdigest(), "bytes": len(model),
        "torch": str(torch.__version__), "onnxruntime": ort.__version__,
        **{name: len(pair[1]) for name, pair in splits.items()}
    }
    if parent is not None:
        with torch.no_grad():
            previous = ref_ids[base(test_x).argmax(1)]
        report.update(parent_revision=parent[1]["revision"], parent_sha256=parent[1]["sha256"],
                      comparison=comparison(labels, ref_ids, test_y, previous, pred))
    report["resources"] = dict(steps=steps, train_tensor_bytes=train_x.numel()*train_x.element_size(),
                               fit_ms=round(fit/1e6, 3), cpu_ms=round(cpu/1e6, 3))
    if replay is not None:
        # 'train' is the immutable snapshot count required by studio_nn_finish.
        report.update(train=replay["available"] + replay["added"], replay=replay)
    json.dumps(report, allow_nan=False)
    return model, report

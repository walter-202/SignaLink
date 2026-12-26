"""Entrenamiento CPU de secuencias LSB aisladas. Ningún cambio al modelo en servicio."""
import copy
import hashlib
import io
import json
import re
import unicodedata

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


def train(rows, epochs, *, version, synthetic, pulse=lambda: None):
    require(type(epochs) is int and 1 <= epochs <= 30, "Épocas inválidas")
    torch.set_num_threads(2)
    torch.manual_seed(SEED)
    torch.use_deterministic_algorithms(True)
    splits, labels, data_hash, legacy = prepare(rows)
    train_x, train_y = splits["train"]
    val_x, val_y = splits["validation"]
    net = TemporalNet(train_x, len(labels))
    optimizer = torch.optim.AdamW(net.parameters(), lr=0.005)
    loss_fn = nn.CrossEntropyLoss()
    best, weights, history = float("inf"), None, []
    for epoch in range(1, epochs+1):
        pulse()
        net.train()
        running = 0.
        for idx in torch.randperm(len(train_y)).split(32):
            optimizer.zero_grad(set_to_none=True)
            loss = loss_fn(net(train_x[idx]), train_y[idx])
            require(torch.isfinite(loss).item(), "Pérdida no finita")
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            optimizer.step()
            running += loss.item()*len(idx)
        net.eval()
        with torch.no_grad():
            val_loss = loss_fn(net(val_x), val_y).item()
        history.append({"epoch": epoch, "train_loss": running/len(train_y), "val_loss": val_loss})
        if val_loss < best:
            best, best_epoch, weights = val_loss, epoch, copy.deepcopy(net.state_dict())
    require(weights is not None, "Validación fallida")
    pulse()
    net.load_state_dict(weights)
    net.eval()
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
        "architecture": "temporal-conv-16/v1", "dataset": version, "synthetic": synthetic,
        "training_allowed": not synthetic, "input": [1, 30, 138], "opset": 17,
        "labels": labels, "seed": SEED, "best_epoch": best_epoch, "history": history,
        "validation_loss": best, "loss": test_loss, "parity_max_abs": diff,
        "accuracy": int((pred == test_y).sum())/len(test_y), "macro_f1": sum(scores)/len(scores),
        "f1_by_label": scores, "legacy_clock": legacy, "dataset_sha256": data_hash,
        "sha256": hashlib.sha256(model).hexdigest(), "bytes": len(model),
        "torch": str(torch.__version__), "onnxruntime": ort.__version__,
        **{name: len(pair[1]) for name, pair in splits.items()}
    }
    json.dumps(report, allow_nan=False)
    return model, report

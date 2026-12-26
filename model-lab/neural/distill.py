"""Train five local candidates from a reviewed export. Does not publish or update the queue."""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import tempfile

import numpy as np
import onnx
import onnxruntime as ort
from onnxruntime.quantization import CalibrationDataReader, QuantFormat, QuantType, quantize_static
import torch
from torch import nn
import torch.nn.functional as F

from train_lsb import SCHEMA, SEED, TemporalNet, export_checked, prepare, require

TEMPERATURE = 3.
ALPHA = .6


def create_net(x, classes, wide=False):
    model = TemporalNet(x, classes)
    if wide:
        model.project = nn.Linear(138, 64)
        model.temporal = nn.Sequential(nn.Conv1d(64, 64, 3, padding=1), nn.ReLU(),
                                       nn.Conv1d(64, 64, 3, padding=1), nn.ReLU(),
                                       nn.AvgPool1d(5), nn.Flatten(), nn.Linear(384, classes))
    return model


def fit(splits, classes, epochs, *, wide=False, teacher=None):
    # Re-seed weights and minibatch order independently for the two compact models.
    torch.manual_seed(SEED)
    order = torch.Generator().manual_seed(SEED)
    x, y = splits["train"]
    vx, vy = splits["validation"]
    net = create_net(x, classes, wide)
    opt = torch.optim.AdamW(net.parameters(), lr=.003)
    best, state, history = float("inf"), None, []
    soft = None
    if teacher is not None:
        teacher.eval()
        with torch.no_grad():
            soft = torch.cat([(teacher(batch)/TEMPERATURE).softmax(1) for batch in x.split(64)])
    for epoch in range(1, epochs+1):
        net.train()
        for ix in torch.randperm(len(y), generator=order).split(32):
            opt.zero_grad(set_to_none=True)
            z = net(x[ix])
            loss = F.cross_entropy(z, y[ix])
            if soft is not None:
                kl = F.kl_div(F.log_softmax(z/TEMPERATURE, dim=1), soft[ix], reduction="batchmean")
                loss = (1-ALPHA)*loss + ALPHA*TEMPERATURE**2*kl
            require(torch.isfinite(loss).item(), "Pérdida inválida")
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.)
            opt.step()
        net.eval()
        with torch.no_grad():
            val = F.cross_entropy(torch.cat([net(batch) for batch in vx.split(64)]), vy).item()
        history.append(val)
        if val < best:
            best, state, best_epoch = val, copy.deepcopy(net.state_dict()), epoch
    require(state is not None, "Validación fallida")
    net.load_state_dict(state)
    return net.eval(), dict(epoch=best_epoch, validation_loss=best, parameters=sum(p.numel() for p in net.parameters()))


class Calibration(CalibrationDataReader):
    def __init__(self, train):
        x, y = train
        # Class round robin, deterministic, at most 512 training sequences.
        bins = [(y == i).nonzero().flatten().tolist() for i in range(int(y.max())+1)]
        self.indices = []
        while len(self.indices) < min(512, len(y)):
            for group in bins:
                if group and len(self.indices) < 512:
                    self.indices.append(group.pop())
        self.iterator = ({"input": x[i:i+1].numpy()} for i in self.indices)

    def get_next(self):
        return next(self.iterator, None)


def quantize(payload, train):
    calibration = Calibration(train)
    with tempfile.TemporaryDirectory() as temp:
        source, dest = (Path(temp)/name for name in ("student.onnx", "student-int8.onnx"))
        source.write_bytes(payload)
        quantize_static(str(source), str(dest), calibration, quant_format=QuantFormat.QDQ,
                        activation_type=QuantType.QInt8, weight_type=QuantType.QInt8,
                        op_types_to_quantize=["MatMul","Conv","Gemm"], per_channel=True,
                        use_external_data_format=False)
        blob = dest.read_bytes()
    graph = onnx.load_from_string(blob)
    onnx.checker.check_model(graph)
    count = sum(t.data_type == onnx.TensorProto.INT8 and len(t.dims) >= 2
                for t in graph.graph.initializer)
    require(count >= 3, "Faltan matrices INT8")
    return blob, dict(calibration=len(calibration.indices), int8_matrices=count)


def evaluate(blob, test, labels):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = opts.inter_op_num_threads = 1
    session = ort.InferenceSession(blob, sess_options=opts, providers=["CPUExecutionProvider"])
    x, y = test
    output = np.concatenate([session.run(["logits"], {"input": sample[None]})[0] for sample in x.numpy()])
    require(output.shape == (len(y), len(labels)) and np.isfinite(output).all(), "Salida inválida")
    predicted, truth = output.argmax(1), y.numpy()
    scores, correct = [], []
    for i in range(len(labels)):
        actual, guess = truth == i, predicted == i
        n = int((actual & guess).sum())
        correct.append(n)
        scores.append(2*n/(int(actual.sum()) + int(guess.sum())))
    return dict(accuracy=sum(correct)/len(y), macro_f1=sum(scores)/len(scores),
                correct=correct, hits=sum(correct)), predicted


def export(data, epochs, out, *, allow_authorized=False):
    require(type(epochs) is int and 1 <= epochs <= 30, "Épocas inválidas")
    require(data["schema"] == SCHEMA and type(data["version"]) is int and data["version"] > 0,
            "Solo versiones v2")
    require((data["synthetic"] is True and data["trainingAllowed"] is False) or
            (allow_authorized and data["synthetic"] is False and data["trainingAllowed"] is True),
            "Verifica permisos de uso y modo")
    require(not out.exists(), "Usa un directorio nuevo")
    torch.set_num_threads(2)
    torch.use_deterministic_algorithms(True)
    samples = data["samples"]
    splits, labels, digest, legacy = prepare(samples)
    teacher, a = fit(splits, len(labels), epochs, wide=True)
    control, b = fit(splits, len(labels), epochs)
    student, c = fit(splits, len(labels), epochs, teacher=teacher)
    # No test samples participate in fitting, selecting an epoch or calibration.
    artifacts = {}
    for name, net, info in [("teacher",teacher,a), ("control",control,b), ("student",student,c)]:
        vx = splits["validation"][0]
        with torch.no_grad():
            ref = torch.cat([net(batch) for batch in vx.split(64)])
        blob, error = export_checked(net, vx, ref)
        artifacts[name] = blob, dict(**info, validation_parity=error)
    artifacts["int8"] = quantize(artifacts["student"][0], splits["train"])
    artifacts["control-int8"] = quantize(artifacts["control"][0], splits["train"])
    result, predictions = {}, {}
    for name, (blob, info) in artifacts.items():
        metrics, predictions[name] = evaluate(blob, splits["test"], labels)
        require(0 < len(blob) <= 4194304, "Modelo demasiado grande")
        result[name] = dict(**info, **metrics, file=name+".onnx", bytes=len(blob),
                            sha256=hashlib.sha256(blob).hexdigest())
    for name, origin in (("student","control"),("int8","student"),("control","teacher"),
                         ("control-int8","control")):
        result[name].update(reference=origin,
            disagreements=int((predictions[name]!=predictions[origin]).sum()),
            regressions=[label for i,label in enumerate(labels)
                         if result[name]["correct"][i] < result[origin]["correct"][i]])
    # Browser verification binds labels, signer partitions and source identities.
    identity = sorted([[row["sha256"], row["participant"], row["gloss"], row["split"]] for row in samples])
    signature = hashlib.sha256(json.dumps(identity, separators=(",",":"), ensure_ascii=False).encode()).hexdigest()
    report = dict(schema="signalink-distill/v1", version=data["version"], synthetic=data["synthetic"],
                  labels=labels, epochs=epochs, seed=SEED, alpha=ALPHA, temperature=TEMPERATURE,
                  input=[1,30,138], dataset_sha256=digest, source_sha256=signature, legacy_clock=legacy,
                  counts={k:len(v[1]) for k,v in splits.items()}, models=result,
                  torch=str(torch.__version__), runtime=ort.__version__)
    metadata = json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False)
    out.mkdir(mode=0o700, parents=True)
    for name, (blob, _) in artifacts.items():
        (out/result[name]["file"]).write_bytes(blob)
    (out/"comparison.json").write_text(metadata+"\n",encoding="utf8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--allow-authorized", action="store_true",
                        help="Solo para una exportación vigente con permiso de entrenamiento")
    args = parser.parse_args()
    export(json.loads(args.dataset.read_text(encoding="utf8")), args.epochs, args.out,
           allow_authorized=args.allow_authorized)

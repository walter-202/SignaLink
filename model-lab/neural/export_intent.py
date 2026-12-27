"""ONNX export of the raw recurrent logits. The caller owns input and rejection policy."""
import json
from pathlib import Path
import sys
import numpy as np
import onnx
import onnxruntime as ort
from onnx import helper as h, numpy_helper, TensorProto
from train_intent import STEPS, WIDTH, batch, forward, unpack, predict, accept, topic_switches
from intent_fixture import fixture, CHALLENGES


def export_checked(model, directory, routed=None):
    weights = unpack(model)
    tensors = [numpy_helper.from_array(x.astype("float32"), name)
               for x, name in zip(weights, ["emb", "rec", "head", "bias"])]
    tensors.append(numpy_helper.from_array(np.zeros((1, WIDTH), dtype="float32"), "h0"))
    nodes = []
    for i in range(STEPS):
        tensors.append(numpy_helper.from_array(np.asarray(i, dtype="int64"), f"p{i}"))
        nodes.extend([
            h.make_node("Gather", ["ids", f"p{i}"], [f"x{i}"], axis=1),
            h.make_node("Gather", ["emb", f"x{i}"], [f"v{i}"], axis=0),
            h.make_node("MatMul", [f"h{i}", "rec"], [f"s{i}"]),
            h.make_node("Add", [f"s{i}", f"v{i}"], [f"z{i}"]),
            h.make_node("Tanh", [f"z{i}"], [f"h{i+1}"]),
        ])
    nodes.extend([h.make_node("MatMul", [f"h{STEPS}", "head"], ["scores"]),
                  h.make_node("Add", ["scores", "bias"], ["logits"])])
    graph = h.make_graph(nodes, "intent-qa",
                         [h.make_tensor_value_info("ids", TensorProto.INT64, ["batch", STEPS])],
                         [h.make_tensor_value_info("logits", TensorProto.FLOAT, ["batch", len(model["labels"])])],
                         tensors)
    net = h.make_model(graph, opset_imports=[h.make_opsetid("", 17)], ir_version=9)
    onnx.checker.check_model(net)
    raw = net.SerializeToString()
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    session = ort.InferenceSession(raw, sess_options=opts, providers=["CPUExecutionProvider"])
    if routed is not None:
        x = np.asarray(routed, dtype="int64")
    else:
        x, _ = batch(fixture(model["revision"]), model["vocab"], model["labels"], "test")
    actual = session.run(None, {"ids": x.astype("int64")})[0]
    ref = forward(weights, x)[1]
    np.testing.assert_allclose(actual, ref, atol=1e-5, rtol=0)
    np.testing.assert_array_equal(actual.argmax(1), ref.argmax(1))
    if routed is not None:
        (directory / "r3.onnx").write_bytes(raw)
        print(len(x), "routed inputs,", len(raw), "bytes, max error", abs(actual-ref).max())
        return
    checks = [(r["context"], r["text"]) for r in fixture(2) if r["split"] == "test"]
    checks += [("@INICIO", s) for s in CHALLENGES["test"]]
    checks += [(ctx, text) for ctx, text, _ in topic_switches()]
    cases = []
    for context, text in checks:
        guess = predict(model, text, context)
        cases.append(dict(context=context, text=text, score=guess[1] if guess else None,
                          label=accept(guess, model["threshold"])))
    (directory / "parity.json").write_text(json.dumps(cases, ensure_ascii=False), encoding="utf8")
    (directory / "r2.onnx").write_bytes(raw)
    print(len(x), "turns,", len(raw), "bytes, max error", abs(actual-ref).max())


if __name__ == "__main__":
    out = Path(sys.argv[1])
    if sys.argv[2:] == ["--context"]:
        from train_context import route, trim_courtesy, decide
        from train_intent import tokens, encode
        model = json.loads((out/"r3.json").read_text(encoding="utf8"))
        cases = json.loads((out/"context-parity.json").read_text(encoding="utf8"))
        inputs = []
        for case in cases:
            text, ctx = case["text"], case["context"]
            decision = decide(model, text, ctx)
            if not all(case[key] == value for key, value in decision.items()):
                raise ValueError("Casos y modelo incompatibles")
            if decision["score"] is not None:
                topic = route(model["policy"], text, ctx)[0]
                inputs.append(encode(model["vocab"], tokens(trim_courtesy(text), topic)))
        export_checked(model, out, inputs)
    else:
        export_checked(json.loads((out/"r2.json").read_text(encoding="utf8")), out)

"""A small, local recurrent network for synthetic dialogue experiments."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
import numpy as np
from intent_fixture import fixture, CHALLENGES
from neural_checks import require, normalize
from rehearsal import select_replay

SCHEMA = "signalink.intent-rnn/v1"
STEPS, WIDTH = 12, 16
CONTEXTS = ("@INICIO", "@TURNO", "@REQUISITOS", "@AYUDA", "@OTRO")
SPLITS = ("train", "validation", "test")


def tokens(text, context):
    require(context in CONTEXTS, "Contexto inválido")
    words = re.sub(r"[¿?¡!.,;:]+", " ", normalize(text)).split()
    require(words and len(words) < STEPS and all(w.isalpha() for w in words), "Entrada inválida")
    return words + [context]


def validate(rows):
    owners, dialogues, sources, inputs = {}, {}, set(), {}
    labels = defaultdict(set)
    for row in rows:
        split = row["split"]
        person = normalize(row["participant"])
        conversation = normalize(row["conversation"])
        require(row["synthetic"] is True and row["reviewed"] is True, "Solo QA sintética revisada")
        require(split in SPLITS and owners.setdefault(person, split) == split, "Participante cruzado")
        owner, group, turns = dialogues.setdefault(conversation, (person, split, set()))
        require((person, split) == (owner, group) and row["turn"] not in turns, "Conversación cruzada")
        turns.add(row["turn"])
        require(row["sha256"] not in sources, "Ejemplo repetido")
        sources.add(row["sha256"])
        key = tuple(tokens(row["text"], row["context"]))
        require(inputs.setdefault(key, split) == split, "Secuencia compartida entre particiones")
        labels[split].add(row["gloss"])
    require(rows and all(d[2] == {0, 1} for d in dialogues.values()), "Conversación incompleta")
    require(labels["train"] == labels["validation"] == labels["test"], "Faltan clases por grupo")


def encode(vocab, words):
    ids = {w: i for i, w in enumerate(vocab)}
    return [0] * (STEPS - len(words)) + [ids[w] for w in words]


def initialize(rows, parent=None):
    training = [r for r in rows if r["split"] == "train"]
    vocab = ["#PAD"] + sorted({w for r in training for w in tokens(r["text"], r["context"])})
    labels = sorted({r["gloss"] for r in training})
    rng = np.random.default_rng(1543)
    weights = [rng.normal(0, .20, (len(vocab), WIDTH)), rng.normal(0, .20, (WIDTH, WIDTH)),
               rng.normal(0, .20, (WIDTH, len(labels))), np.zeros(len(labels))]
    weights[0][0] = 0
    if parent:
        require(parent["schema"] == SCHEMA and parent["synthetic"] is True and
                set(parent["vocab"]) <= set(vocab) and set(parent["labels"]) <= set(labels),
                "Revisión incompatible")
        emb, rec, head, bias = unpack(parent)
        weights[0][[vocab.index(w) for w in parent["vocab"]]] = emb
        weights[1][:] = rec
        ids = [labels.index(w) for w in parent["labels"]]
        weights[2][:, ids] = head
        weights[3][ids] = bias
    return vocab, labels, weights


def unpack(model):
    return [np.asarray(a, dtype=float) for a in model["weights"]]


def forward(weights, ids):
    emb, rec, head, bias = weights
    history = [np.zeros((len(ids), WIDTH))]
    for column in ids.T:
        history.append(np.tanh(emb[column] + history[-1] @ rec))
    logits = history[-1] @ head + bias
    probabilities = np.exp(logits - logits.max(1, keepdims=True))
    return history, logits, probabilities / probabilities.sum(1, keepdims=True)


def batch(rows, vocab, labels, split):
    subset = [r for r in rows if r["split"] == split]
    x = np.array([encode(vocab, tokens(r["text"], r["context"])) for r in subset])
    y = np.array([labels.index(r["gloss"]) for r in subset])
    return x, y


def fit(rows, version, parent=None):
    vocab, labels, weights = initialize(rows, parent)
    x, y = batch(rows, vocab, labels, "train")
    vx, vy = batch(rows, vocab, labels, "validation")
    first, second = [[np.zeros_like(w) for w in weights] for _ in range(2)]
    best_loss, best = float("inf"), None
    for epoch in range(1, 161):
        states, _, probs = forward(weights, x)
        delta = (probs - np.eye(len(labels))[y]) / len(y)
        grad = [np.zeros_like(weights[0]), np.zeros_like(weights[1]),
                states[-1].T @ delta, delta.sum(0)]
        back = delta @ weights[2].T
        for t in reversed(range(STEPS)):
            local = back * (1 - states[t+1] ** 2)
            np.add.at(grad[0], x[:, t], local)
            grad[1] += states[t].T @ local
            back = local @ weights[1].T
        grad[0][0] = 0
        for i, g in enumerate(grad):
            first[i] = .9 * first[i] + .1 * g
            second[i] = .999 * second[i] + .001 * g*g
            weights[i] -= .02 * first[i] / (1 - .9**epoch) / (np.sqrt(second[i]/(1-.999**epoch)) + 1e-8)
        validation = forward(weights, vx)[2]
        loss = -np.log(validation[np.arange(len(vy)), vy]).mean()
        if loss < best_loss:
            best_loss, best = loss, [w.round(7).tolist() for w in weights]
    model = dict(schema=SCHEMA, revision=version, synthetic=True, vocab=vocab, labels=labels,
                 steps=STEPS, weights=best)
    validation = forward(unpack(model), vx)[2]
    scores = [round(float(1-validation[vy == i, i].mean()), 6) for i in range(len(labels))]
    # Rehearsal normalizes labels before allocating its quotas.
    model["active"] = dict(policy="validation/v1", total=len(labels), weights=scores)
    return model


def predict(model, text, context):
    try:
        words = tokens(text, context)
        if any(w in ("SÍ", "NO", "O", "Y", "CANCELAR") for w in words):
            return None
        ids = encode(model["vocab"], words)
    except (ValueError, KeyError):
        return None
    p = forward(unpack(model), np.array([ids]))[2][0]
    first, second = p.argsort()[-2:][::-1]
    return model["labels"][first], float(p[first]), float(p[first]-p[second])


def accept(result, threshold):
    return result[0] if result and result[1] >= threshold and result[2] >= .20 else None


def calibrate(model, rows):
    valid = [(predict(model, r["text"], r["context"]), r["gloss"]) for r in rows
             if r["split"] == "validation"]
    unknown = [predict(model, s, "@INICIO") for s in CHALLENGES["validation"]]
    def score(t):
        return sum(0 if accept(p, t) is None else 1 if accept(p, t) == label else -3
                   for p, label in valid) - 3*sum(accept(p, t) is not None for p in unknown)
    return max([.5, .65, .8, .9, .95, .98, .99, .995, .999, 1.0], key=score)


def evaluate(model, rows):
    threshold = model["threshold"]
    groups, counts = defaultdict(list), defaultdict(lambda: [0, 0])
    correct, answered = 0, 0
    for row in rows:
        if row["split"] != "test":
            continue
        label = row["gloss"]
        answer = accept(predict(model, row["text"], row["context"]), threshold)
        ok = answer == label
        groups[row["conversation"]].append(ok)
        counts[label][0] += int(ok)
        counts[label][1] += 1
        correct += int(ok)
        answered += int(answer is not None)
    attempts = sum(map(len, groups.values()))
    probes = CHALLENGES["test"]
    refused = sum(accept(predict(model, text, "@INICIO"), threshold) is None for text in probes)
    return dict(conversations=len(groups), complete=sum(map(all, groups.values())),
                turns=attempts, answered=answered, correct=correct,
                challenges=len(probes), refused=refused, byLabel=dict(counts))


def digest(obj):
    return sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def topic_switches():
    # Exploratory stress test after fitting. A refusal is safer than an incorrect label.
    return [(topic, text, expected) for topic in CONTEXTS[1:]
            for text, expected in (("COSTO", "cost"), ("REPETIR", "repeat"), ("AYUDA", "help"))
            if (topic, expected) not in (("@AYUDA", "repeat"), ("@OTRO", "cost"))]


def compare(base, updated, old, new):
    before, after = evaluate(base, old), evaluate(updated, old)
    full = evaluate(updated, new)
    drops = [k for k, (hits, _) in before["byLabel"].items() if hits > after["byLabel"][k][0]]
    if after["complete"] < before["complete"]:
        drops.append("conversations")
    if after["refused"] < before["refused"]:
        drops.append("rejection")
    # Diagnostic on the same held-out replies with and without the known topic.
    pairs = [r for r in new if r["split"] == "test"
             and r["gloss"] in ("bookingDocument", "requirementsDocument")]
    def matches(use_topic):
        return sum(accept(predict(updated, r["text"], r["context"] if use_topic else "@INICIO"),
                          updated["threshold"]) == r["gloss"] for r in pairs)
    switches = [(accept(predict(updated, text, ctx), updated["threshold"]), expected)
                for ctx, text, expected in topic_switches()]
    stress = dict(total=len(switches), wrong=sum(p is not None and p != label for p, label in switches),
                  rejected=sum(p is None for p, _ in switches))
    return dict(before=before, after=after, overall=full, regressions=drops, switches=stress,
                context=dict(total=len(pairs), linked=matches(True), alone=matches(False)))


def run():
    old, new = fixture(1), fixture(2)
    validate(old)
    validate(new)
    base = fit(old, 1)
    base["threshold"] = calibrate(base, old)
    normalized = {normalize(l): p for l, p in zip(base["labels"], base["active"]["weights"])}
    priority = dict(labels=sorted(normalized), active={**base["active"],
                    "weights": [normalized[k] for k in sorted(normalized)]})
    replay, memory = select_replay(old, new, 8, priority)
    updated = fit(replay, 2, base)
    updated["threshold"] = calibrate(updated, new)
    report = compare(base, updated, old, new)
    report.update(memory=memory, parent=digest(base), dataset=digest(new), model=digest(updated))
    return base, updated, report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    directory = parser.parse_args().output
    directory.mkdir(exist_ok=True, parents=True)
    initial, candidate, report = run()
    for name, item in [("r1", initial), ("r2", candidate), ("report", report)]:
        (directory / (name+".json")).write_text(json.dumps(item, ensure_ascii=False,
             separators=(",", ":"), allow_nan=False)+"\n", encoding="utf8")
    print(json.dumps(report, ensure_ascii=False, indent=2))

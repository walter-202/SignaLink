"""R3: condition on the previous topic only when training supports multiple meanings."""
import json
from collections import defaultdict
from pathlib import Path
import sys

from intent_fixture import fixture, CHALLENGES
from neural_checks import require
from train_intent import accept, digest, fit, predict, tokens, topic_switches, validate, SCHEMA

# Deliberately limited to the QA lexicon. No inference of consent from yes/no.
NEUTRAL = ["HOLA", "YO", "QUIERO", "NECESITO", "POR", "FAVOR", "GRACIAS"]
MODIFIERS = {"PASO": "REPETIR", "TRÁMITE": "COSTO", "OTRA": "EXPLICACIÓN"}


def anchor(words, neutral=NEUTRAL, modifiers=MODIFIERS):
    content = [w for w in words if w not in neutral and w not in modifiers]
    if len(content) != 1 or any(modifiers[w] != content[0] for w in words if w in modifiers):
        return None
    return content[0]


def build_policy(rows):
    mapping = defaultdict(dict)
    for row in rows:
        if row["split"] != "train":
            continue
        word = anchor(tokens(row["text"], row["context"])[:-1])
        require(word is not None, "Revisar el vocabulario")
        require(mapping[word].setdefault(row["context"], row["gloss"]) == row["gloss"],
                "El tema no resuelve la ambigüedad")
    return dict(version=1, normalization="courtesy-edges/v1", neutral=NEUTRAL, modifiers=MODIFIERS, support=dict(mapping), margin=.20)


def route(policy, text, context):
    try:
        words = tokens(text, context)[:-1]
    except ValueError:
        return None
    options = policy["support"].get(anchor(words, policy["neutral"], policy["modifiers"]), {})
    supported = set(options.values())
    if len(supported) == 1:
        return "@INICIO", next(iter(supported))
    if context != "@INICIO" and context in options:
        return context, options[context]
    return None


def trim_courtesy(text):
    """Remove only complete politeness expressions at the boundaries."""
    words = tokens(text, "@INICIO")[:-1]
    if words[:2] == ["POR", "FAVOR"]:
        words = words[2:]
    if words[-1:] == ["GRACIAS"]:
        words = words[:-1]
    if words[-2:] == ["POR", "FAVOR"]:
        words = words[:-2]
    return " ".join(words)


def decide(model, text, context):
    routed = route(model["policy"], text, context)
    empty = dict(label=None, score=None, gap=None, action="clarify")
    if not routed:
        return empty
    topic, expected = routed
    guess = predict(model, trim_courtesy(text), topic)
    if not guess:
        return empty
    label, score, gap = guess
    if label != expected or score < model["threshold"] or gap < model["policy"]["margin"]:
        return dict(empty, score=score, gap=gap)
    action = "retain" if topic != "@INICIO" else "reset" if context != "@INICIO" else "direct"
    return dict(label=label, score=score, gap=gap, action=action)


def train(base, rows):
    require(base["revision"] == 2 and base["schema"] == SCHEMA and base["synthetic"] is True,
            "Se necesita la revisión sintética r2")
    validate(rows)
    policy = build_policy(rows)
    # Preserve the R2 vocabulary and weights. Add a neutral version of context-independent
    # training turns. For validation use exactly the route that inference will take.
    prepared = []
    for row in rows:
        if row["split"] == "test":
            continue
        selected, _ = route(policy, row["text"], row["context"])
        if row["split"] == "train" and row["context"] != selected:
            prepared.append(row)
        prepared.append(dict(row, context=selected))
    model = fit(prepared, 3, base)
    model.update(parent=digest(base), policy=policy)
    # Freeze the parent operating point. Do not lower the threshold on validation ties.
    model["threshold"] = base["threshold"]
    return model


def evaluate_both(base, candidate, rows):
    from topic_cases import (NEW_SWITCHES, CONTINUATIONS, AMBIGUOUS, EXTRA_SWITCH,
                             EXTRA_CONTINUATION, EXTRA_AMBIGUOUS,
                             RESERVE_SWITCH, RESERVE_CONTINUATION, RESERVE_AMBIGUOUS)
    test = [r for r in rows if r["split"] == "test"]
    groups = {
        "reserveSwitch": RESERVE_SWITCH, "reserveContinuation": RESERVE_CONTINUATION,
        "reserveAmbiguous": RESERVE_AMBIGUOUS,
        "known": [(r["context"], r["text"], r["gloss"]) for r in test],
        "legacySwitch": topic_switches(),
        "legacyAmbiguous": [("@INICIO", s, None) for s in CHALLENGES["test"]],
        "extraSwitch": EXTRA_SWITCH, "extraContinuation": EXTRA_CONTINUATION, "extraAmbiguous": EXTRA_AMBIGUOUS,
        "switch": NEW_SWITCHES, "continuation": CONTINUATIONS, "ambiguous": AMBIGUOUS,
    }
    seen = {(r["context"], r["text"]) for r in rows if r["split"] == "train"}
    seen.update((route(candidate["policy"], text, ctx)[0], text) for ctx, text in list(seen))
    cases = []
    summary = {}
    for name, examples in groups.items():
        metrics = {}
        for revision in ("r2", "r3"):
            wrong = correct = refused = 0
            conversations = defaultdict(list)
            by_label = defaultdict(int)
            for i, (context, text, target) in enumerate(examples):
                if revision == "r2":
                    label = accept(predict(base, text, context), base["threshold"])
                else:
                    decision = decide(candidate, text, context)
                    cases.append(dict(text=text, context=context, target=target, group=name, **decision))
                    label = decision["label"]
                correct += int(label is not None and label == target)
                wrong += int(label is not None and label != target)
                refused += int(label is None)
                if name == "known":
                    conversations[test[i]["conversation"]].append(label == target)
                    by_label[target] += int(label == target)
            metrics[revision] = dict(total=len(examples), correct=correct, errors=wrong, refused=refused)
            if conversations:
                metrics[revision].update(complete=sum(map(all, conversations.values())),
                                         conversations=len(conversations), byLabel=dict(by_label))
        overlaps = 0
        for ctx, text, _ in examples:
            active = route(candidate["policy"], text, ctx)
            if active and (active[0], trim_courtesy(text)) in seen:
                overlaps += 1
        if name.startswith("reserve"):
            require(not overlaps, "Entrada de reserva vista en entrenamiento")
        metrics["overlap"] = overlaps
        summary[name] = metrics
    known = summary["known"]
    drops = [k for k, hits in known["r2"]["byLabel"].items() if hits > known["r3"]["byLabel"][k]]
    return dict(synthetic=True, groups=summary, model=digest(candidate), parent=digest(base),
                classDrops=drops), cases


if __name__ == "__main__":
    parent, folder = map(Path, sys.argv[1:])
    folder.mkdir(parents=True, exist_ok=True)
    base = json.loads(parent.read_text(encoding="utf8"))
    data = fixture(2)
    model = train(base, data)
    report, parity = evaluate_both(base, model, data)
    for name, obj in [("r3", model), ("context-report", report), ("context-parity", parity)]:
        (folder / (name + ".json")).write_text(
            json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False)+"\n", encoding="utf8")
    print(model["threshold"], report)

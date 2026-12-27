"""Local QA only. Reuse R3 weights and admission rules. Never publish the candidate."""
import json
from pathlib import Path
import sys

from intent_fixture import fixture
from neural_checks import require
from train_context import build_policy, decide, evaluate_both, route, trim_courtesy
from train_intent import digest, fit, validate

LAB = Path(__file__).resolve().parents[2] / "apps/web/src/features/model-lab"

# Frozen before fitting. New combinations of known words and QA synonyms.
PROBES = [
    ("@TURNO", "Quiero apoyo", "help"),
    ("@INICIO", "Hola, necesito apoyo", "help"),
    ("@INICIO", "Hola, repite", "repeat"),
    ("@REQUISITOS", "Por favor, repite el paso", "repeat"),
    ("@OTRO", "Necesito cita", "appointment"),
    ("@INICIO", "Hola, quiero cita", "appointment"),
    ("@OTRO", "Necesito tarifa", "cost"),
    ("@AYUDA", "¿Cuál es la tarifa?", "cost"),
    ("@TURNO", "Necesito carnet", "bookingDocument"),
    ("@TURNO", "Quiero carnet", "bookingDocument"),
    ("@REQUISITOS", "Necesito carnet", "requirementsDocument"),
    ("@REQUISITOS", "Quiero carnet", "requirementsDocument"),
]
NEGATIVES = [("@OTRO", "Carnet"), ("@INICIO", "Carnet"), ("@TURNO", "No quiero cita"),
             ("@AYUDA", "Apoyo o cita"), ("@TURNO", "Tarifa y cita"), ("@OTRO", "No repite")]


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def selected(plan, parent):
    catalog = read(LAB / "training-clarifications.json")
    items = {item["id"]: item for item in catalog["cases"]}
    require(isinstance(plan, dict) and set(plan) == {"schema", "parent", "catalog", "synthetic", "approved"}
            and plan["schema"] == "signalink.clarifications/v1" and plan["synthetic"] is True
            and plan["catalog"] == catalog["version"] and plan["parent"] == digest(parent)
            and parent["synthetic"] is True and parent["revision"] == 3, "Plan incompatible")
    require(isinstance(plan["approved"], list) and 0 < len(plan["approved"]) <= len(items), "Lote inválido")
    chosen = set()
    for entry in plan["approved"]:
        require(isinstance(entry, dict) and set(entry) == {"id", "label"}
                and isinstance(entry["id"], str) and entry["id"] in items
                and entry["id"] not in chosen, "Identificador inválido o repetido")
        item = items[entry["id"]]
        require(item["label"] in parent["labels"] and entry["label"] == item["label"]
                and decide(parent, item["text"], item["topic"])["action"] == "clarify",
                "Caso no apto para este ensayo")
        chosen.add(item["id"])
    require(("c1" in chosen) == ("c2" in chosen), "Carnet requiere los dos contextos")
    return [dict(text=trim_courtesy(row["text"]), context=row["topic"], gloss=row["label"],
                 split="train") for row in items.values() if row["id"] in chosen]


def prepare(rows, additions):
    validate(rows)
    policy = build_policy(rows + additions)
    training = []
    for row in rows + additions:
        if row["split"] == "test":
            continue
        topic, expected = route(policy, row["text"], row["context"])
        require(expected == row["gloss"], "El contexto contradice la etiqueta")
        if row["split"] == "train" and topic != row["context"] and row not in additions:
            training.append(row)
        training.append(dict(row, context=topic))
    return policy, training


def run(plan):
    parent = read(LAB / "training-intent-r3.json")
    additions = selected(plan, parent)
    rows = fixture(2)
    policy, training = prepare(rows, additions)
    _, previous = evaluate_both(read(LAB / "training-intent-r2.json"), parent, rows)
    novel = [dict(context=c, text=t, target=y) for c,t,y in PROBES]
    ambiguous = [dict(context=c, text=t, target=None) for c,t in NEGATIVES]
    def key(ctx, text):
        routed = route(policy, text, ctx)
        return (routed[0] if routed else ctx, trim_courtesy(text))
    excluded = {key(r["context"], r["text"]) for r in rows + previous + novel + ambiguous}
    extra = {key(r["context"], r["text"]) for r in additions}
    require(len(extra) == len(additions) and not extra.intersection(excluded), "Ejemplo repetido o reservado")

    # Evaluation rows are never supplied to fit or used for operating point selection.
    model = fit(training, 4, parent)
    model.update(policy=policy, threshold=parent["threshold"], parent=digest(parent),
                 plan=digest(plan), labOnly=True)

    def compare(cases):
        scores = []
        for case in cases:
            target = case["target"]
            answers = [decide(net, case["text"], case["context"])["label"] for net in (parent, model)]
            scores.append([target, *answers])
        result = dict(n=len(cases), lost=sum(a == target and b != target for target,a,b in scores))
        for index,name in [(1,"r3"),(2,"candidate")]:
            result[name] = dict(correct=sum(r[index] == r[0] for r in scores),
                                errors=sum(r[index] is not None and r[index] != r[0] for r in scores),
                                clarified=sum(r[index] is None for r in scores))
        return result

    report = dict(parent=model["parent"], candidate=digest(model), plan=model["plan"],
                  synthetic=True, deploy=False, approved=len(additions),
                  replay=sum(r["split"] == "train" for r in training)-len(additions),
                  previous=compare(previous), novel=compare(novel), ambiguous=compare(ambiguous),
                  reserve=compare([r for r in previous if r["group"].startswith("reserve")]),
                  learned=compare([dict(target=r["gloss"], **r) for r in additions]))
    report["regression"] = any(report[k]["lost"] or report[k]["candidate"]["errors"] > report[k]["r3"]["errors"]
                               for k in ("previous","novel","ambiguous"))
    return model, report


if __name__ == "__main__":
    source, output = map(Path, sys.argv[1:])
    candidate, metrics = run(read(source))
    output.mkdir(parents=True, exist_ok=False)
    for name, obj in [("candidate", candidate), ("report", metrics)]:
        (output / (name + ".json")).write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False)+"\n",
                                                encoding="utf8")
    print(json.dumps(metrics, indent=2))

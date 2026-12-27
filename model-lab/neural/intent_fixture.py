"""Artificial two-turn QA dialogues. No camera input, production history or LSB claims."""
import hashlib

# Each pair consists of an initial request and an answer to a controlled prompt.
# The same second utterance needs a different label depending on the prior question.
TOPICS = [
    ("appointment", "TURNO", "bookingDocument", "@TURNO"),
    ("requirements", "REQUISITOS", "requirementsDocument", "@REQUISITOS"),
    ("help", "AYUDA", "repeat", "@AYUDA"),
    ("interpreter", "INTÉRPRETE", "cost", "@OTRO"),
]
PREFIXES = {
    "train": ["", "QUIERO", "NECESITO", "HOLA", "YO QUIERO", "HOLA NECESITO"],
    "validation": ["YO NECESITO", "HOLA QUIERO"],
    "test": ["HOLA YO QUIERO", "HOLA YO NECESITO", "POR FAVOR NECESITO"],
}
ANSWERS = {
    "bookingDocument": ["DOCUMENTO", "PASAPORTE", "CÉDULA"],
    "requirementsDocument": ["DOCUMENTO", "PASAPORTE", "CÉDULA"],
    "repeat": ["REPETIR", "REPETIR PASO", "OTRA EXPLICACIÓN"],
    "cost": ["COSTO", "PRECIO", "COSTO TRÁMITE"],
}


def fixture(version):
    rows = []
    for topic, (first, word, second, context) in enumerate(TOPICS[:version+2]):
        for split, prefixes in PREFIXES.items():
            for i, prefix in enumerate(prefixes):
                for j, answer in enumerate(ANSWERS[second]):
                    suffix = ("", " POR FAVOR", " GRACIAS")[j]
                    key = f"{split}-{topic}-{i}-{j}"
                    turns = [(first, "@INICIO", word + suffix), (second, context, answer)]
                    for turn, (label, ctx, body) in enumerate(turns):
                        text = (prefix + " " + body).strip()
                        digest = hashlib.sha256(f"{key}|{turn}|{label}|{ctx}|{text}".encode()).hexdigest()
                        rows.append(dict(conversation=key, participant=f"{split}-{i}-{j}",
                                         split=split, turn=turn, context=ctx, text=text, gloss=label,
                                         sha256=digest, synthetic=True, reviewed=True))
    return rows


# Never optimize on the held-out challenges.
CHALLENGES = {
    "validation": ["NO TURNO", "AYUDA O TURNO", "NECESITO", "HOLA GRACIAS", "TURNO PRECIO",
                   "OTRA", "FOTOCOPIA", "HOLA YO", "REQUISITOS PASAPORTE"],
    "test": ["NO QUIERO UN TURNO", "TURNO O AYUDA", "SÍ", "NO", "CANCELAR", "HOLA YO GRACIAS",
             "HOLA POR FAVOR", "YO QUIERO", "TURNO AYUDA", "PRECIO TURNO", "PASAPORTE", "CÉDULA"],
}

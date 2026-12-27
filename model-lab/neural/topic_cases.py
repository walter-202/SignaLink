"""Exploratory QA phrases excluded from training, routing and threshold selection."""

# Deliberately cross topics, punctuation, position of politeness words and vocabulary.
NEW_SWITCHES = [
    ("@TURNO", "Precio por favor", "cost"),
    ("@REQUISITOS", "Ayuda por favor gracias", "help"),
    ("@TURNO", "Hola repetir por favor", "repeat"),
    ("@REQUISITOS", "Quiero un intérprete", "interpreter"),
    ("@AYUDA", "Quiero turno por favor gracias", "appointment"),
    ("@OTRO", "Requisitos gracias por favor", "requirements"),
    ("@TURNO", "Por favor requisitos", "requirements"),
    ("@AYUDA", "Costo trámite gracias", "cost"),
    ("@REQUISITOS", "Otra explicación por favor", "repeat"),
    ("@OTRO", "Por favor ayuda", "help"),
    ("@AYUDA", "¿Cuánto cuesta?", "cost"),
    ("@TURNO", "Por favor intérprete", "interpreter"),
]
CONTINUATIONS = [
    (topic, text, label)
    for topic, label in [("@TURNO", "bookingDocument"), ("@REQUISITOS", "requirementsDocument")]
    for text in ["Mi documento", "Cédula por favor", "Pasaporte gracias", "Necesito documento por favor"]
]
AMBIGUOUS = [
    ("@TURNO", "No necesito ayuda", None),
    ("@REQUISITOS", "No quiero requisitos", None),
    ("@OTRO", "Costo o turno", None),
    ("@TURNO", "Cédula pasaporte", None),
    ("@REQUISITOS", "Documento precio", None),
    ("@AYUDA", "Por favor", None),
    ("@AYUDA", "Cédula gracias", None),
    ("@OTRO", "Necesito documento", None),
    ("@TURNO", "¿Sí?", None),
    ("@REQUISITOS", "Quiero cancelar", None),
    ("@TURNO", "Gracias", None),
    ("@OTRO", "Hola yo necesito otra cosa", None),
]

# New checks for the final normalization pass, separate from the exploratory groups above.
EXTRA_SWITCH = [
    ("@TURNO", "Hola, necesito precio", "cost"),
    ("@REQUISITOS", "Necesito repetir el paso", "repeat"),
    ("@OTRO", "Por favor, yo quiero ayuda", "help"),
    ("@AYUDA", "Yo necesito turno, gracias", "appointment"),
    ("@TURNO", "Hola, yo necesito intérprete por favor", "interpreter"),
    ("@AYUDA", "¿Requisitos para mi trámite?", "requirements"),
]
EXTRA_CONTINUATION = [
    ("@TURNO", "Para renovar pasaporte", "bookingDocument"),
    ("@TURNO", "Por favor, cédula", "bookingDocument"),
    ("@TURNO", "Documento, gracias", "bookingDocument"),
    ("@REQUISITOS", "Hola, pasaporte por favor", "requirementsDocument"),
    ("@REQUISITOS", "Yo quiero cédula gracias", "requirementsDocument"),
    ("@REQUISITOS", "Mi documento de identidad", "requirementsDocument"),
]
EXTRA_AMBIGUOUS = [
    ("@TURNO", "Ayuda precio", None),
    ("@REQUISITOS", "Sin intérprete", None),
    ("@OTRO", "No, gracias", None),
    ("@AYUDA", "Todavía no quiero un turno", None),
    ("@TURNO", "Repetir o cambiar", None),
    ("@REQUISITOS", "Por favor, gracias", None),
]

# Locked after fixing the policy. These model inputs must not match training after
# removal of courtesy phrases. Includes natural wording outside the closed vocabulary.
RESERVE_SWITCH = [
    ("@TURNO", "Hola, por favor, necesito ayuda", "help"),
    ("@OTRO", "Yo necesito por favor turno", "appointment"),
    ("@REQUISITOS", "Hola, por favor, repetir", "repeat"),
    ("@AYUDA", "Hola, por favor, precio", "cost"),
    ("@TURNO", "¿Hay intérprete disponible?", "interpreter"),
    ("@REQUISITOS", "¿Cuánto debo pagar?", "cost"),
    ("@OTRO", "¿Podrías explicarlo otra vez?", "repeat"),
    ("@AYUDA", "Necesito los requisitos", "requirements"),
]
RESERVE_CONTINUATION = [
    ("@TURNO", "Hola, por favor, cédula", "bookingDocument"),
    ("@TURNO", "Yo necesito por favor documento", "bookingDocument"),
    ("@REQUISITOS", "Hola, por favor, pasaporte", "requirementsDocument"),
    ("@REQUISITOS", "Yo necesito por favor cédula", "requirementsDocument"),
    ("@TURNO", "Es para mi pasaporte", "bookingDocument"),
    ("@TURNO", "Para la cédula", "bookingDocument"),
    ("@REQUISITOS", "Sería para un documento", "requirementsDocument"),
    ("@REQUISITOS", "Para sacar el pasaporte", "requirementsDocument"),
]
RESERVE_AMBIGUOUS = [
    ("@AYUDA", "No hace falta", None), ("@REQUISITOS", "Pasaporte y cédula", None),
    ("@TURNO", "Turno, repetir", None), ("@OTRO", "Todavía no", None),
    ("@TURNO", "Intérprete precio", None), ("@REQUISITOS", "Otra cosa", None),
    ("@OTRO", "Por favor pasaporte", None), ("@AYUDA", "Sí, no sé", None),
]

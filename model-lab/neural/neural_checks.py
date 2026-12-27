"""Lightweight validation shared by the visual and dialogue trainers."""
import unicodedata


def require(ok, message):
    if not ok:
        raise ValueError(message)


def normalize(value):
    require(isinstance(value, str) and value.strip(), "Identificador vacío")
    return unicodedata.normalize("NFC", value.strip()).upper()

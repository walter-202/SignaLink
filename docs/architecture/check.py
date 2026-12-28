"""Comprueba figuras, enlaces y huellas de los archivos preparados con git add."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import unquote

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REVIEW = HERE / "review.json"


def group(path):
    if path.startswith(("services/inference/", "apps/web/src/app/api/laboratorio/inferencia/", "apps/web/qa/inference-bridge.")):
        return "03-transformer"
    if path.startswith("supabase/migrations/"):
        if "training" in path or "incremental_foundations" in path:
            return "06-evaluacion"
        return "05-estudio" if "studio" in path else "04-atencion"
    if path.startswith(("model-lab/src/", "model-lab/neural/")):
        return "06-evaluacion"
    if not path.startswith("apps/web/"):
        return None
    name = path[len("apps/web/"):]
    if name.startswith(("public/distillation-worker-", "qa/distillation.", "qa/neural-panel.", "qa/visual-requests.", "qa/evaluation-bank.", "qa/model-delivery.", "qa/registry-permissions.", "public/evaluation-worker-", "public/evaluation-runtime-")):
        return "06-evaluacion"
    if name.startswith(("public/models/lsb-reference-v4/", "scripts/copy-onnx")):
        return "03-transformer"
    if name.startswith(("qa/citizen-live.", "qa/avatar-sequence.", "qa/citizen-flow.", "qa/desk-fixture.", "qa/avatar-playback.", "qa/camera-", "qa/turn-guide.", "qa/login-fields.", "qa/history-fields.", "qa/workspace-exit.", "qa/studio-access.", "qa/attention-catalog.", "public/avatars/", "src/features/avatar/", "src/features/attention/",
                        "src/features/procedure-history/", "src/features/lsb-catalog/")):
        return "04-atencion"
    if name.startswith(("qa/recording-lifecycle.", "qa/recording-worker.", "qa/collaboration-", "qa/evidence-", "qa/capture-steps.")):
        return "05-estudio"
    if name.startswith("src/features/model-lab/"):
        if Path(name).name.lower().startswith(("training", "usetraining", "neural", "activeplan", "comparisonpanel", "replaysummary", "distillation", "catalog", "vocab", "version-reader")):
            return "06-evaluacion"
        return "05-estudio"
    if name.startswith(("src/features/sign-recognition/", "scripts/")):
        if "onnx" in name or "lsb-reference" in name:
            return "03-transformer"
        return "02-entrada"
    if name.startswith(("src/", "qa/enterprise-")) or name in {"package.json", "public/sw.js", "public/manifest.webmanifest"}:
        return "01-sistema"
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--review", action="store_true", help="registrar una revisión humana terminada")
    args = parser.parse_args()
    subprocess.run([sys.executable, str(HERE / "render.py"), "--check"], check=True)
    raw = subprocess.check_output(["git", "ls-files", "--stage", "-z"], cwd=ROOT)
    index = {}
    for record in raw.decode().split("\0"):
        if not record:
            continue
        info, path = record.split("\t", 1)
        mode, digest, stage = info.split()
        if stage != "0":
            raise SystemExit("Resolver conflictos antes de revisar.")
        index[path] = digest

    buckets = {}
    for path, digest in sorted(index.items()):
        key = group(path)
        if key and not path.endswith((".md", ".gitkeep", ".test.ts", ".test.tsx")):
            buckets.setdefault(key, []).append(f"{digest} {path}\n")
    if len(buckets) != 6:
        raise SystemExit("Se necesita el índice completo del repositorio.")
    guide = (HERE / "README.md").read_text(encoding="utf-8")
    for key in buckets:
        if f"(figures/{key}.svg)" not in guide:
            raise SystemExit(f"Falta diagrama {key} en la guía.")
    for name in ("A-incremental", "B-aprendizaje", "C-entrenador", "D-red-temporal",
                 "E-pesos", "F-regresiones", "G-memoria", "H-recursos", "I-activo", "J-comparacion",
                 "K-destilacion", "L-medicion", "M-niveles", "N-atencion-lsb", "O-turno", "P-piloto", "Q-intenciones", "R-dialogos", "S-contexto", "T-aclaraciones", "U-refuerzo", "V-banco", "W-registro", "X-distribucion", "Y-recorridos", "Z-colaboracion", "AA-ventanilla", "AB-trazabilidad", "AC-institucion", "AD-interfaz", "AE-modulos", "AF-diseno", "AG-ventanilla", "AH-saludo"):
        if f"(figures/{name}.svg)" not in guide:
            raise SystemExit(f"Falta anexo {name} en la guía.")
    for doc in (HERE / "README.md", HERE / "operacion.md", HERE / "incremental.md", HERE / "entrenador.md"):
        for link in re.findall(r"\]\(([^)]+)\)", doc.read_text(encoding="utf-8")):
            target = unquote(link.split("#")[0])
            if not target or "://" in target:
                continue
            rel = (HERE / target).resolve().relative_to(ROOT).as_posix()
            if rel not in index and not any(p.startswith(rel.rstrip("/") + "/") for p in index):
                raise SystemExit(f"Enlace sin destino en Git en {doc.name} → {rel}")
    current = {key: sha256("".join(rows).encode()).hexdigest() for key, rows in buckets.items()}
    if args.review:
        REVIEW.write_text(json.dumps(current, sort_keys=True, indent=2) + "\n", encoding="utf-8")
    expected = json.loads(REVIEW.read_text(encoding="utf-8"))
    changed = [k for k in sorted(set(current) | set(expected)) if expected.get(k) != current.get(k)]
    if changed:
        raise SystemExit("Revisar estos diagramas y sus dependencias → " + ", ".join(changed))
    print("Seis diagramas, treinta y cuatro anexos, enlaces y huellas de Git verificados.")


if __name__ == "__main__":
    main()

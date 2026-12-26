"""Run one queued job, or reproduce a synthetic QA export offline."""
import argparse
import base64
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import time
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler

from rehearsal import select_replay
from train_lsb import SCHEMA, require, train


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Supabase:
    """The worker logs in as the reviewer. No elevated database key is required."""
    def __init__(self):
        self.url = os.environ["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/")
        require(re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", self.url), "URL inválida")
        self.client = build_opener(NoRedirect)
        self.headers = {"apikey": os.environ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
                        "Content-Type": "application/json"}
        email = os.environ.get("SIGNALINK_TRAINER_EMAIL") or input("Correo del revisor > ")
        password = os.environ.get("SIGNALINK_TRAINER_PASSWORD") or getpass.getpass("Contraseña > ")
        session = self.request("/auth/v1/token?grant_type=password", {"email": email, "password": password})
        self.headers["Authorization"] = "Bearer " + session["access_token"]

    def request(self, path, body=None):
        encoded = None if body is None else json.dumps(body, allow_nan=False).encode()
        req = Request(self.url + path, data=encoded, headers=self.headers)
        with self.client.open(req, timeout=60) as response:
            content = response.read()
        return json.loads(content) if content.strip() else None

    def rpc(self, name, **body):
        return self.request("/rest/v1/rpc/" + name, body)

    def jobs(self, **filters):
        query = urlencode({"select":"id,version,revision,status,epochs,synthetic,model_sha256",
                           "limit":1, **filters})
        return self.request("/rest/v1/studio_nn_jobs?" + query)

    def close(self):
        self.request("/auth/v1/logout?scope=local", {})


def read_parent(db, job):
    if not job.get("parent_id"):
        return None
    matches = db.jobs(id="eq." + job["parent_id"], status="eq.succeeded",
                      select="id,synthetic,version,revision,metrics,model_sha256")
    require(len(matches) == 1, "Origen retirado")
    row = matches[0]
    meta = row["metrics"]
    require(row["id"] == job["parent_id"] and row["synthetic"] is job["synthetic"]
            and row["version"] == meta["dataset"] < job["version"]
            and row["revision"] == meta["revision"] < job["revision"]
            and row["model_sha256"] == meta["sha256"], "Revisión inconsistente")
    payload = base64.b64decode(db.rpc("studio_nn_download", p_id=row["id"]), validate=True)
    return payload, meta


def process(db, simulation):
    queue = db.jobs(status="eq.queued", synthetic="eq." + str(simulation).lower())
    if not queue:
        return None
    job_id = queue[0]["id"]
    job = db.rpc("studio_nn_claim", p_id=job_id)
    finished = False
    last_check = 0.

    def pulse(force=False):
        nonlocal last_check
        if force or time.monotonic() - last_check >= 4:
            found = db.jobs(id="eq." + job_id)
            require(found and found[0]["status"] == "running", "Trabajo detenido o retirado")
            last_check = time.monotonic()

    try:
        require(job["id"] == job_id and job["synthetic"] is simulation
                and job["status"] == "running", "Modo incompatible")
        version = job["version"]
        header = db.rpc("studio_training_summary", p_version=version)
        require(header and header["version"] == version and header["synthetic"] is simulation,
                "Versión no disponible")
        parent = read_parent(db, job)
        samples, replay = header["samples"], None
        if job.get("replay_limit") is not None:
            require(parent is not None, "Se necesita la revisión de origen")
            prior = db.rpc("studio_training_summary", p_version=parent[1]["dataset"])
            require(prior and prior["synthetic"] is simulation and prior["version"] == parent[1]["dataset"],
                    "Versión de origen no disponible")
            samples, replay = select_replay(prior["samples"], samples, job["replay_limit"], parent[1])
        expected = {r["sha256"]: r for r in samples}
        require(1 <= len(expected) <= 10000 and len(expected) == len(samples),
                "Tamaño de versión inválido")

        def rows():
            for offset in range(0, len(samples), 32):
                pulse()
                if replay is None:
                    page = db.rpc("studio_sample_page", p_version=version, p_offset=offset, p_limit=32)
                else:
                    hashes = [s["sha256"] for s in samples[offset:offset+32]]
                    page = db.rpc("studio_nn_selected_page", p_id=job_id, p_hashes=hashes)
                    require([s["sha256"] for s in page] == hashes, "Selección inconsistente")
                require(len(page) == min(32, len(samples)-offset), "Página incompleta")
                for row in page:
                    ref = expected.pop(row["sha256"], None)
                    require(ref and all(ref[k] == row[k] for k in ("gloss", "participant", "split")),
                            "Cambió la versión")
                    yield row
            require(not expected, "Faltan muestras")

        payload, metrics = train(rows(), job["epochs"], version=version, synthetic=simulation,
                                 pulse=pulse, parent=parent, replay=replay)
        pulse(True)
        metrics.update(revision=job["revision"], epochs=job["epochs"])
        db.rpc("studio_nn_finish", p_id=job_id, p_metrics=metrics,
               p_onnx_base64=base64.b64encode(payload).decode(), p_error=None)
        finished = True
        saved = db.jobs(id="eq." + job_id)
        require(saved and saved[0]["status"] == "succeeded" and
                saved[0]["model_sha256"] == hashlib.sha256(payload).hexdigest(), "Entrega no confirmada")
        return metrics
    except Exception:
        if not finished:
            try:
                db.rpc("studio_nn_finish", p_id=job_id, p_metrics=None, p_onnx_base64=None,
                       p_error="Revisar datos, particiones, conectividad y verificación de ONNX.")
            except Exception:
                # The owner may already have cancelled or withdrawn the dataset.
                pass
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--simulation", action="store_true", help="Solo cuentas y datos sintéticos")
    parser.add_argument("--fixture", type=Path, help="JSON sintético local v2")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--epochs", type=int, default=20, help="Solo para ensayo local")
    parser.add_argument("--parent", type=Path, help="Carpeta de ensayo con model.onnx y metrics.json")
    parser.add_argument("--previous-fixture", type=Path, help="Dataset artificial de la base")
    parser.add_argument("--replay-limit", type=int, help="Tomas anteriores por seña (1 a 64)")
    args = parser.parse_args()
    if args.previous_fixture is not None or args.replay_limit is not None:
        if not (args.fixture and args.parent and args.previous_fixture and args.replay_limit is not None):
            parser.error("Para memoria local usa --parent, --fixture, --previous-fixture y --replay-limit")
    if args.parent and not args.fixture:
        parser.error("--parent solo se usa con --fixture, la cola especifica su propio origen")
    if args.fixture:
        require(args.simulation and args.out, "Se requieren --simulation y --out")
        data = json.loads(args.fixture.read_text(encoding="utf8"))
        require(data["schema"] == SCHEMA and data["synthetic"] is True and
                data["trainingAllowed"] is False, "Solo ensayo artificial")
        parent = None
        if args.parent:
            parent = ((args.parent / "model.onnx").read_bytes(),
                      json.loads((args.parent / "metrics.json").read_text(encoding="utf8")))
        samples, replay = data["samples"], None
        if args.previous_fixture:
            prior = json.loads(args.previous_fixture.read_text(encoding="utf8"))
            require(prior["schema"] == SCHEMA and prior["synthetic"] is True
                    and prior["trainingAllowed"] is False and prior["version"] == parent[1]["dataset"]
                    and all(prior[k] == data[k] for k in ("extractor", "sampling")),
                    "Base de ensayo incompatible")
            samples, replay = select_replay(prior["samples"], samples, args.replay_limit, parent[1])
        model, metrics = train(samples, args.epochs, version=data["version"],
                               synthetic=True, parent=parent, replay=replay)
        metrics.update(revision=parent[1]["revision"]+1 if parent else 1, epochs=args.epochs)
        args.out.mkdir(parents=True, exist_ok=False)
        (args.out / "model.onnx").write_bytes(model)
        (args.out / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf8")
    else:
        db = Supabase()
        try:
            metrics = process(db, args.simulation)
        finally:
            db.close()
    if metrics:
        print(json.dumps({k:metrics[k] for k in ("dataset","synthetic","best_epoch","accuracy",
                                                "macro_f1","parity_max_abs","sha256")}))
    else:
        print("Sin trabajos en cola para esta cuenta y modo.")


if __name__ == "__main__":
    main()

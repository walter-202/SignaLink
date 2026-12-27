"""Private, resident QA worker for vetted single-file ONNX sequence models."""
import asyncio
import hashlib
import hmac
import json
import os
import re
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

REFERENCE = (Path(__file__).resolve().parents[2] /
             "apps/web/public/models/lsb-reference-v4/model-card.json")
SHAPE = (1, 30, 138)
SIZE = 4 * 30 * 138
SCHEMA = "lsb-v4-138-v1"
V4 = "976cc4071de03c4deea46f1219e3cf98ad779c17df12148152f64b704f957ee2"


class Model:
    def __init__(self, path, threads=1):
        card = json.loads(path.read_text(encoding="utf-8"))
        self.id, self.classes = card["id"], card["classes"]
        if not (re.fullmatch(r"[a-z0-9][a-z0-9._-]{0,79}", self.id)
                and re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*\.onnx", card["name"])
                and type(self.classes) is int and 2 <= self.classes <= 10000
                and card["input"] == {"name": "input", "shape": list(SHAPE), "dtype": "float32"}
                and 1 <= threads <= 4):
            raise ValueError("Invalid model contract")
        if self.id == "lsb-reference-v4":
            if card["sha256"] != V4 or self.classes != 58:
                raise ValueError("Unexpected reference")
        elif card.get("featureSchema") != SCHEMA or card.get("outputKind") != "logits":
            raise ValueError("Incompatible model")
        weights = path.with_name(card["name"])
        with weights.open("rb") as stream:
            self.sha = hashlib.file_digest(stream, "sha256").hexdigest()
        if self.sha != card["sha256"]:
            raise ValueError("Digest mismatch")
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(weights), options, providers=["CPUExecutionProvider"])
        inp, = self.session.get_inputs()
        out, = self.session.get_outputs()
        if (inp.name != "input" or inp.type != "tensor(float)" or inp.shape != list(SHAPE)
                or out.type != "tensor(float)" or out.shape != [1, self.classes]):
            raise ValueError("Unexpected graph")
        self.predict(bytes(SIZE))

    def predict(self, payload):
        x = np.frombuffer(payload, dtype="<f4").reshape(SHAPE)
        if not np.isfinite(x).all():
            raise ValueError("Invalid window")
        start = time.perf_counter()
        logits = self.session.run(None, {"input": x})[0][0]
        ms = (time.perf_counter() - start) * 1000
        if not np.isfinite(logits).all():
            raise RuntimeError("Invalid output")
        # Only the private service sees the index. No mapping to the citizen's intent.
        return dict(model=self.id, sha256=self.sha, classes=self.classes, schema=SCHEMA,
                    device="cpu", index=int(logits.argmax()), inferenceMs=round(ms, 3))


@asynccontextmanager
async def lifespan(app):
    key = os.environ["SIGNALINK_INFERENCE_TOKEN"]
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", key):
        raise ValueError("Configure a private random token")
    app.state.auth = ("Bearer " + key).encode()
    app.state.slot = threading.BoundedSemaphore(1)
    app.state.model = Model(Path(os.getenv("SIGNALINK_INFERENCE_CARD", REFERENCE)),
                            int(os.getenv("SIGNALINK_INFERENCE_THREADS", "1")))
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


def reply(status, data=None):
    headers = {"Cache-Control": "no-store"}
    if status == 503:
        headers["Retry-After"] = "1"
    return JSONResponse(data or {"error": "unavailable"}, status_code=status, headers=headers)


@app.post("/v1/window")
async def infer(request: Request):
    state = request.app.state
    if not hmac.compare_digest(request.headers.get("authorization", "").encode(), state.auth):
        return reply(401)
    if request.url.query or request.headers.get("content-type") != "application/octet-stream":
        return reply(415)
    if request.headers.get("content-length") != str(SIZE):
        return reply(413)
    if not state.slot.acquire(blocking=False):
        return reply(503)
    future = None
    try:
        buf = bytearray()
        async with asyncio.timeout(2):
            async for chunk in request.stream():
                if len(buf) + len(chunk) > SIZE:
                    return reply(413)
                buf.extend(chunk)
        if len(buf) != SIZE:
            return reply(400)
        # Keep the slot until native execution finishes, even if a caller disconnects.
        future = asyncio.get_running_loop().run_in_executor(None, state.model.predict, buf)
        future.add_done_callback(lambda _: state.slot.release())
        try:
            return reply(200, await asyncio.shield(future))
        except ValueError:
            return reply(422)
        except Exception:
            return reply(500)
    except TimeoutError:
        return reply(408)
    finally:
        if future is None:
            state.slot.release()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("SIGNALINK_INFERENCE_PORT", "8817")),
                access_log=False, limit_concurrency=16)

import json
import os
import secrets
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient

from server import app, Model, REFERENCE, SIZE


class WorkerTests(unittest.TestCase):
    def test_mismatched_card(self):
        card = json.loads(REFERENCE.read_text())
        card["sha256"] = "0" * 64
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "card.json"
            file.write_text(json.dumps(card))
            with self.assertRaises(ValueError):
                Model(file)

    def test_worker(self):
        key = secrets.token_hex(32)
        with patch.dict(os.environ, SIGNALINK_INFERENCE_TOKEN=key,
                        SIGNALINK_INFERENCE_CARD=str(REFERENCE)), TestClient(app) as client:
            def post(body, status, token=key, mime="application/octet-stream"):
                r = client.post("/v1/window", content=body,
                                headers={"Authorization": "Bearer " + token, "Content-Type": mime})
                self.assertEqual(r.status_code, status)
                self.assertEqual(r.headers["cache-control"], "no-store")
                return r.json()
            post(bytes(SIZE), 401, token="invalid")
            post(bytes(SIZE), 415, mime="application/json")
            post(bytes(SIZE - 1), 413)
            post(bytes(SIZE + 1), 413)
            post(np.full(SIZE // 4, np.nan, dtype="<f4").tobytes(), 422)
            # Hold an actual request just before ORT. A concurrent window must not queue.
            entered, resume = threading.Event(), threading.Event()
            predict = app.state.model.predict

            def hold(payload):
                entered.set()
                resume.wait(5)
                return predict(payload)

            with patch.object(app.state.model, "predict", hold), ThreadPoolExecutor(1) as pool:
                pending = pool.submit(post, bytes(SIZE), 200)
                try:
                    self.assertTrue(entered.wait(3))
                    post(bytes(SIZE), 503)
                finally:
                    resume.set()
                pending.result(timeout=5)
            window = (np.sin(np.arange(SIZE // 4) / 41) / 4).astype("<f4").tobytes()
            out = post(window, 200)
            self.assertEqual(out["classes"], 58)
            self.assertTrue(0 <= out["index"] < 58)
            elapsed = [post(window, 200)["inferenceMs"] for _ in range(100)]
            print("v4 synthetic CPU inference p50/p95 ms", np.percentile(elapsed, [50, 95]))

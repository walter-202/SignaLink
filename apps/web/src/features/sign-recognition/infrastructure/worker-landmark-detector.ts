import { LandmarkDetectorError, type LandmarkDetector, type LandmarkDetectorDiagnostics, type LandmarkDetectorErrorCode } from "../application/ports/landmark-detector";
import type { LandmarkFrame, LandmarkPoint } from "../domain/landmarks";
import { DEFAULT_WASM_PATH } from "./mediapipe-holistic-landmark-detector";
import type { HolisticWorkerRequest, HolisticWorkerResponse } from "./holistic-worker-protocol";
import { configuredHolisticModelAsset, loadHolisticModelAsset } from "./holistic-model-asset";
import type { HolisticModelAsset } from "../domain/holistic-model-asset";

export const HOLISTIC_WORKER_URL = "/mediapipe/1.1.1/holistic-worker.js";

// Native resolution by default. Use a fixed cap only in a measured QA build.
// Avoid a second canvas and preserve the full frame in either orientation.
export function workerFrameOptions(width: number, height: number, maxEdge: number): ImageBitmapOptions | undefined {
  if (!Number.isSafeInteger(maxEdge) || maxEdge < 960 || width <= 0 || height <= 0) return;
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return;
  const scale = maxEdge / longest;
  return {
    resizeWidth: Math.max(1, Math.round(width * scale)),
    resizeHeight: Math.max(1, Math.round(height * scale)),
    resizeQuality: "high",
  };
}

// postMessage has already structured-cloned these arrays into this thread.
// Keep the same missing-limb convention as mapHolisticResult without another copy.
function points(group?: LandmarkPoint[][]): LandmarkPoint[] | null {
  return group?.[0]?.length ? group[0] : null;
}

export class WorkerLandmarkDetector implements LandmarkDetector {
  private worker: Worker | null = null;
  private ready = false;
  private closed = false;
  private busy = false;
  private requestId = 0;
  private initializing: Promise<void> | null = null;
  private resolveReady: (() => void) | null = null;
  private rejectReady: ((error: Error) => void) | null = null;
  private pending: { id: number; resolve: (frame: LandmarkFrame) => void; reject: (error: Error) => void } | null = null;
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private info: LandmarkDetectorDiagnostics = { mode: "worker" };
  private downloadController = new AbortController();

  private resizeSupported = true;

  constructor(
    private readonly asset?: HolisticModelAsset,
    private readonly maxEdge = Number(process.env.NEXT_PUBLIC_MEDIAPIPE_MAX_EDGE),
  ) {}

  static supported(): boolean {
    return typeof Worker !== "undefined" && typeof createImageBitmap === "function" && typeof OffscreenCanvas !== "undefined";
  }

  isReady = () => this.ready && !this.closed;
  diagnostics = () => ({ ...this.info });

  initialize = (): Promise<void> => {
    if (this.closed) return Promise.reject(new LandmarkDetectorError("closed"));
    if (this.ready) return Promise.resolve();
    if (this.initializing) return this.initializing;
    this.initializing = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
      this.armTimeout(60_000, "model-load");
      void this.load().catch((cause: unknown) => {
        if (!this.closed) this.fail(cause instanceof LandmarkDetectorError ? cause.code : "model-load");
      });
    });
    return this.initializing;
  };

  private async load(): Promise<void> {
    const loaded = await loadHolisticModelAsset(this.asset ?? configuredHolisticModelAsset(), this.downloadController.signal);
    if (this.closed) throw new LandmarkDetectorError("closed");
    this.info.asset = loaded.diagnostics;
    // A classic worker is required by the pinned MediaPipe WASM loader.
    this.worker = new Worker(HOLISTIC_WORKER_URL, { name: "signalink-holistic" });
    this.worker.onmessage = this.onMessage;
    this.worker.onerror = this.onError;
    this.worker.onmessageerror = this.onError;
    this.post({ type: "initialize", wasmPath: new URL(DEFAULT_WASM_PATH, location.href).href, modelBuffer: loaded.buffer }, [loaded.buffer]);
  }

  private post(message: HolisticWorkerRequest, transfer: Transferable[] = []): void {
    this.worker!.postMessage(message, transfer);
  }

  detect = async (video: HTMLVideoElement, timestampMs: number): Promise<LandmarkFrame> => {
    if (this.closed) throw new LandmarkDetectorError("closed");
    if (!this.ready || this.busy) throw new LandmarkDetectorError("inference");
    this.busy = true; // Includes bitmap preparation; there is no frame queue.
    let bitmap: ImageBitmap | null = null;
    try {
      const startedAt = performance.now();
      const options = this.resizeSupported
        ? workerFrameOptions(video.videoWidth, video.videoHeight, this.maxEdge)
        : undefined;
      if (options) {
        try {
          bitmap = await createImageBitmap(video, options);
        } catch (cause) {
          if (this.closed) throw new LandmarkDetectorError("closed");
          if (!(cause instanceof TypeError || (cause instanceof DOMException && cause.name === "NotSupportedError"))) throw cause;
          this.resizeSupported = false;
          bitmap = await createImageBitmap(video);
        }
      } else {
        bitmap = await createImageBitmap(video);
      }
      this.info.framePreparationMs = performance.now() - startedAt;
      if (this.closed) throw new LandmarkDetectorError("closed");
      const id = ++this.requestId;
      return await new Promise<LandmarkFrame>((resolve, reject) => {
        this.pending = { id, resolve, reject };
        this.armTimeout(10_000, "inference");
        try {
          this.post({ type: "detect", id, bitmap: bitmap!, timestampMs }, [bitmap!]);
          bitmap = null; // Ownership transferred; the worker closes it.
        } catch { this.fail("inference"); }
      });
    } finally {
      bitmap?.close();
      this.busy = false;
    }
  };

  private onMessage = ({ data }: MessageEvent<HolisticWorkerResponse>): void => {
    if (this.closed) return;
    if (data.type === "ready") {
      if (this.ready) return;
      this.clearTimeout();
      this.ready = true;
      this.info.delegate = data.delegate;
      this.resolveReady?.();
      this.resolveReady = this.rejectReady = null;
    } else if (data.type === "result") {
      if (data.id !== this.pending?.id) return;
      this.clearTimeout();
      this.info.workerMs = data.workerMs;
      const pending = this.pending;
      this.pending = null;
      pending.resolve({
        pose: points(data.result.poseLandmarks),
        leftHand: points(data.result.leftHandLandmarks),
        rightHand: points(data.result.rightHandLandmarks),
        timestampMs: data.timestampMs,
      });
    } else if (data.type === "error") {
      this.fail(data.code);
    }
  };

  private onError = (): void => { this.fail(this.ready ? "inference" : "model-load"); };

  private armTimeout(ms: number, code: "model-load" | "inference"): void {
    this.clearTimeout();
    this.timeout = setTimeout(() => this.fail(code), ms);
  }

  private clearTimeout(): void {
    if (this.timeout !== null) clearTimeout(this.timeout);
    this.timeout = null;
  }

  private fail(code: LandmarkDetectorErrorCode): void {
    const error = new LandmarkDetectorError(code);
    this.clearTimeout();
    this.downloadController.abort();
    this.rejectReady?.(error);
    this.pending?.reject(error);
    this.resolveReady = this.rejectReady = null;
    this.pending = null;
    this.ready = false;
    this.worker?.terminate();
    this.worker = null;
    this.closed = true;
  }

  close = (): void => { this.fail("closed"); };
}

"use client";

import { previewCadence } from "../../application/preview-cadence";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RecognitionPerformance } from "../../application/recognition-performance";
import {
  LandmarkDetectorError,
  type LandmarkDetectorErrorCode,
} from "../../application/ports/landmark-detector";
import {
  type LandmarkFrame,
  type SignFeatureExtractor,
} from "../../domain/landmarks";
import { useLandmarkDetectorFactory } from "../SignRecognitionContext";

export type LandmarkDetectionStatus = "idle" | "loading" | "ready" | "error";

export interface UseLandmarkDetectionOptions {
  video: HTMLVideoElement | null;
  enabled: boolean;
  /** When false, render the landmark overlay only, without producing classifier input. */
  captureActive?: boolean;
  frameIntervalMs?: number;
  previewIntervalMs?: number;
  onFrame?: (frame: LandmarkFrame, features: Float32Array) => void;
  metrics?: RecognitionPerformance;
  extractFeatures: SignFeatureExtractor;
}

export interface UseLandmarkDetectionReturn {
  status: LandmarkDetectionStatus;
  error: string | null;
  landmarks: LandmarkFrame | null;
  features: Float32Array | null;
}

function getLandmarkErrorMessage(code: LandmarkDetectorErrorCode): string {
  switch (code) {
    case "not-supported":
      return "Este navegador no puede cargar los landmarks locales. Puedes escribir la respuesta.";
    case "model-load":
      return "No se pudieron cargar los landmarks. Revisa la conexión o escribe la respuesta.";
    case "model-integrity":
      return "El archivo de landmarks no coincide con el modelo configurado. Revisa su versión antes de activar la captura. Puedes escribir la respuesta.";
    case "inference":
      return "La detección de landmarks se detuvo. Detén la cámara y vuelve a intentarlo.";
    case "closed":
      return "La detección de landmarks se cerró.";
  }
}

export function useLandmarkDetection({
  video,
  enabled,
  captureActive = true,
  frameIntervalMs = 66,
  previewIntervalMs = 100,
  onFrame,
  metrics,
  extractFeatures,
}: UseLandmarkDetectionOptions): UseLandmarkDetectionReturn {
  const createDetector = useLandmarkDetectorFactory();
  const [status, setStatus] = useState<LandmarkDetectionStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [landmarks, setLandmarks] = useState<LandmarkFrame | null>(null);
  const [features, setFeatures] = useState<Float32Array | null>(null);
  // Change cadence without disposing MediaPipe. Each transition invalidates work
  // already in flight, even if capture stops and restarts before the worker replies.
  const modeRef = useRef({ captureActive });
  const syncSampling = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    modeRef.current = { captureActive };
    syncSampling.current?.();
  }, [captureActive]);
  const onFrameRef = useRef(onFrame);
  useEffect(() => { onFrameRef.current = onFrame; }, [onFrame]);

  useEffect(() => {
    let cancelled = false;

    if (!enabled || !video) {
      queueMicrotask(() => {
        if (cancelled) return;
        setStatus("idle");
        setError(null);
        setLandmarks(null);
        setFeatures(null);
      });
      return () => {
        cancelled = true;
      };
    }

    let stopped = false;
    let animationFrame: number | null = null;
    let ready = false;
    let inView = true;
    let suspended = false;
    let generation = 0;
    let lastDetectionAt = Number.NEGATIVE_INFINITY;
    let lastPreviewAt = Number.NEGATIVE_INFINITY;
    let previousFrameAt: number | null = null;
    let lastTimestampMs = 0;
    let lastVideoTime = -1;
    let detecting = false;
    let samplingMode = modeRef.current;
    let preview = previewCadence(previewIntervalMs);
    const sourceVideo = video;
    const useVideoFrames = typeof sourceVideo.requestVideoFrameCallback === "function"
      && typeof sourceVideo.cancelVideoFrameCallback === "function";
    const detector = createDetector();

    queueMicrotask(() => {
      if (cancelled) return;
      setStatus("loading");
      setError(null);
      setLandmarks(null);
      setFeatures(null);
    });

    function schedule() {
      if (!ready || cancelled || stopped || suspended || animationFrame !== null) return;
      animationFrame = useVideoFrames
        ? sourceVideo.requestVideoFrameCallback(run)
        : window.requestAnimationFrame(run);
    }

    function cancelScheduledFrame() {
      if (animationFrame === null) return;
      if (useVideoFrames) {
        sourceVideo.cancelVideoFrameCallback(animationFrame);
      } else {
        window.cancelAnimationFrame(animationFrame);
      }
      animationFrame = null;
    }

    function updateSampling() {
      if (cancelled || stopped) return;
      // Scrolling away should only suspend the overlay, never an active capture.
      const pause = document.hidden || (!inView && !modeRef.current.captureActive);
      if (pause !== suspended) {
        suspended = pause;
        generation++;
        previousFrameAt = null;
        lastDetectionAt = lastPreviewAt = Number.NEGATIVE_INFINITY;
        if (pause) {
          cancelScheduledFrame();
          setLandmarks(null);
          setFeatures(null);
        }
      }
      schedule();
    }

    function run(now: number): void {
      animationFrame = null;
      if (cancelled || stopped || suspended) return;
      if (document.hidden) { updateSampling(); return; }
      schedule();
      const sampleGeneration = generation;
      const mode = modeRef.current;
      if (mode !== samplingMode) {
        samplingMode = mode;
        preview = previewCadence(previewIntervalMs);
        lastDetectionAt = Number.NEGATIVE_INFINITY;
      }
      const cadence = mode.captureActive ? frameIntervalMs : Math.max(preview.interval(), frameIntervalMs);
      if (now - lastDetectionAt < cadence) return;
      if (sourceVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      if (sourceVideo.videoWidth === 0 || sourceVideo.currentTime === lastVideoTime) return;
      if (detecting) {
        metrics?.increment("landmarkBusy");
        return;
      }

      lastDetectionAt = now;
      lastVideoTime = sourceVideo.currentTime;
      const timestampMs = Math.max(lastTimestampMs + 1, Math.round(performance.now()));
      lastTimestampMs = timestampMs;

      const detectionStartedAt = performance.now();
      detecting = true;

      function fail(cause: unknown) {
        detecting = false;
        if (cancelled) return;
        stopped = true;
        cancelScheduledFrame();
        detector.close();
        const code = cause instanceof LandmarkDetectorError ? cause.code : "inference";
        setStatus("error");
        setError(getLandmarkErrorMessage(code));
      }

      function complete(frame: LandmarkFrame) {
        detecting = false;
        if (cancelled || stopped) return;
        const detectedAt = performance.now();
        if (sampleGeneration !== generation || mode !== modeRef.current || document.hidden || detectedAt - detectionStartedAt > 1_000) {
          metrics?.increment("landmarkStale");
          return;
        }
        if (!mode.captureActive) {
          preview.observe(Boolean(frame.leftHand?.length || frame.rightHand?.length), detectedAt - detectionStartedAt);
          // Keep capture telemetry independent of the preview rate.
          previousFrameAt = null;
          lastPreviewAt = now;
          setLandmarks(frame);
          setFeatures(null);
          return;
        }
        const nextFeatures = extractFeatures(frame);
        metrics?.record("landmarkMs", detectedAt - detectionStartedAt);
        metrics?.record("featuresMs", performance.now() - detectedAt);
        const info = detector.diagnostics?.();
        if (info) {
          metrics?.setLandmarkRuntime(info);
          if (info.workerMs !== undefined) metrics?.record("landmarkWorkerMs", info.workerMs);
          if (info.framePreparationMs !== undefined) metrics?.record("framePreparationMs", info.framePreparationMs);
        }
        metrics?.increment("frames");
        if (previousFrameAt !== null && detectionStartedAt - previousFrameAt < 1_000) {
          metrics?.record("frameIntervalMs", detectionStartedAt - previousFrameAt);
        }
        previousFrameAt = detectionStartedAt;
        // Acquisition is independent of React rendering and overlay refresh frequency.
        onFrameRef.current?.(frame, nextFeatures);
        if (now - lastPreviewAt >= previewIntervalMs) {
          lastPreviewAt = now;
          setLandmarks(frame);
          setFeatures(nextFeatures);
        }
      }

      try {
        const result = detector.detect(sourceVideo, timestampMs);
        if (result instanceof Promise) void result.then(complete).catch(fail);
        else complete(result);
      } catch (cause) {
        fail(cause);
      }
    }

    syncSampling.current = updateSampling;
    document.addEventListener("visibilitychange", updateSampling);
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      const latest = entries[entries.length - 1];
      if (!latest) return;
      inView = latest.isIntersecting;
      updateSampling();
    });
    observer?.observe(sourceVideo);

    const loadingStartedAt = performance.now();
    void detector.initialize()
      .then(() => {
        if (cancelled) return;
        metrics?.record("landmarkLoadMs", performance.now() - loadingStartedAt);
        const info = detector.diagnostics?.();
        if (info) {
          metrics?.setLandmarkRuntime(info);
          if (info.asset) {
            metrics?.record("landmarkAssetReadMs", info.asset.readMs);
            metrics?.record("landmarkAssetIntegrityMs", info.asset.integrityMs);
          }
        }
        ready = true;
        setStatus("ready");
        updateSampling();
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        const code = cause instanceof LandmarkDetectorError ? cause.code : "model-load";
        setStatus("error");
        setError(getLandmarkErrorMessage(code));
      });

    return () => {
      cancelled = true;
      stopped = true;
      syncSampling.current = null;
      document.removeEventListener("visibilitychange", updateSampling);
      observer?.disconnect();
      cancelScheduledFrame();
      detector.close();
    };
  }, [createDetector, enabled, frameIntervalMs, previewIntervalMs, metrics, extractFeatures, video]);

  return { status, error, landmarks, features };
}

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAttentionStore } from "@/features/attention/application/attention-store";
import { useLandmarkDetection } from "@/features/sign-recognition";
import { prepareClassifier } from "@/features/sign-recognition/application/prepare-classifier";
import {
  covers,
  levels,
  levelIds,
  recommend,
  type Level,
} from "@/features/sign-recognition/application/recognition-levels";
import {
  useRecognitionModel,
  useLandmarkRuntime,
  type LandmarkRuntimeMode,
} from "@/features/sign-recognition/presentation/SignRecognitionContext";
import { BrowserResponsivenessMonitor } from "@/features/sign-recognition/infrastructure/browser-responsiveness-monitor";
import { ContinuousRecognitionPipeline } from "@/features/sign-recognition/application/continuous-recognition-pipeline";
import { RecognitionPerformance } from "@/features/sign-recognition/application/recognition-performance";
import {
  decideModelCapture,
  type AcceptedCaptureLabel,
} from "@/features/sign-recognition/application/model-capture-policy";
const landmarksEnabledByDefault = process.env.NEXT_PUBLIC_SIGN_LANDMARKS !== "off";
const duplicateLabelWindowMs = 900;
type ModelLoadStatus = "idle" | "loading" | "ready" | "error";
function previewInterval(): number {
  if (typeof navigator === "undefined") return 100;
  const { deviceMemory, hardwareConcurrency, connection } = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return connection?.saveData ||
    (deviceMemory && deviceMemory <= 4) ||
    (hardwareConcurrency && hardwareConcurrency <= 4)
    ? 200
    : 100;
}
export function useSignCapture(
  cameraActive: boolean,
  videoElement: HTMLVideoElement | null,
  previewReady: boolean,
) {
  const { model, models, selectModel } = useRecognitionModel();
  const landmarkRuntime = useLandmarkRuntime();
  const { manifest } = model;
  const [level, setLevel] = useState<Level>(() =>
    covers(manifest, "general")
      ? "general"
      : ([...levelIds].reverse().find((id) => covers(manifest, id)) ?? "general"),
  );
  const [modelLoadStatus, setModelLoadStatus] = useState<ModelLoadStatus>("idle");
  const [loadedModelKey, setLoadedModelKey] = useState<string | null>(null);
  const currentModelReady =
    modelLoadStatus === "ready" && loadedModelKey === `${manifest.id}@${manifest.version}`;
  const [modelLoadDetail, setModelLoadDetail] = useState("Preparando el motor de inferencia local…");
  const [modelLoadAttempt, setModelLoadAttempt] = useState(0);
  const [modelCaptureError, setModelCaptureError] = useState<string | null>(null);
  const [landmarksEnabled, setLandmarksEnabled] = useState(landmarksEnabledByDefault);
  const pipelineRef = useRef<ContinuousRecognitionPipeline | null>(null);
  const [metrics] = useState(() => new RecognitionPerformance());
  const lastAcceptedRef = useRef<AcceptedCaptureLabel | null>(null);
  const lastProgressRef = useRef(0);
  const previousContinuousRef = useRef(false);
  const preserveCaptureErrorRef = useRef(false);
  const measuredLandmarkModeRef = useRef(landmarkRuntime.mode);
  const captureStatus = useAttentionStore((state) => state.captureStatus);
  const captureProgress = useAttentionStore((state) => state.captureProgress);
  const continuousCapture = useAttentionStore((state) => state.continuousCapture);
  const locked =
    continuousCapture ||
    captureStatus === "capturing" ||
    captureStatus === "processing" ||
    captureStatus === "reviewing" ||
    modelLoadStatus === "loading";
  const available = models.filter((item) => covers(item, level));
  const required = levels[level];
  const pending = ["SÍ", "NO", "AYUDA"].filter((label) => !manifest.labels.includes(label));
  function changeLevel(next: Level) {
    if (locked || !levelIds.includes(next)) return;
    const best = recommend(models, next, previewInterval() >= 200);
    if (!best) return;
    if (best.id !== manifest.id) selectModel(best.id);
    setLevel(next);
  }
  const startContinuousCapture = useAttentionStore((state) => state.startContinuousCapture);
  const appendModelCapture = useAttentionStore((state) => state.appendModelCapture);
  const resumeContinuousCapture = useAttentionStore((state) => state.resumeContinuousCapture);
  const stopContinuousCapture = useAttentionStore((state) => state.stopContinuousCapture);
  const setCaptureProgress = useAttentionStore((state) => state.setCaptureProgress);
  const setCaptureProcessing = useAttentionStore((state) => state.setCaptureProcessing);
  const cancelCapture = useAttentionStore((state) => state.cancelCapture);
  const setMode = useAttentionStore((state) => state.setMode);
  const activeRecordId = useAttentionStore((state) => state.activeRecordId);
  const sessionActive = useAttentionStore((state) =>
    state.records.some((r) => r.id === state.activeRecordId && r.status === "active"),
  );
  const handleLandmarkFrame = useCallback((...args: Parameters<ContinuousRecognitionPipeline["push"]>) => {
    pipelineRef.current?.push(...args);
  }, []);
  const recognitionEnabled = sessionActive && cameraActive && previewReady && landmarksEnabled;
  // Reset before the detector starts so its startup timings survive ONNX initialization.
  useEffect(() => {
    if (recognitionEnabled) metrics.reset();
  }, [metrics, recognitionEnabled]);
  const landmarkDetection = useLandmarkDetection({
    video: videoElement,
    enabled: recognitionEnabled,
    captureActive: continuousCapture,
    frameIntervalMs: manifest.frameIntervalMs,
    previewIntervalMs: previewInterval(),
    extractFeatures: model.extractFeatures,
    onFrame: handleLandmarkFrame,
    metrics,
  });
  const classifierEnabled = recognitionEnabled && landmarkDetection.status === "ready";
  const isSaving = useAttentionStore((state) => state.isSaving);
  const canStartRecognition =
    recognitionEnabled &&
    !isSaving &&
    landmarkDetection.status === "ready" &&
    currentModelReady &&
    captureStatus !== "reviewing";

  useEffect(() => {
    if (measuredLandmarkModeRef.current === landmarkRuntime.mode) return;
    measuredLandmarkModeRef.current = landmarkRuntime.mode;
    // Stop the segmenter before any frame from a different detector can arrive.
    pipelineRef.current?.stop();
    const state = useAttentionStore.getState();
    if (
      state.continuousCapture ||
      state.captureStatus === "capturing" ||
      state.captureStatus === "processing"
    )
      cancelCapture();
    lastAcceptedRef.current = null;
    lastProgressRef.current = 0;
    metrics.reset();
  }, [landmarkRuntime.mode, cancelCapture, metrics]);

  useEffect(() => {
    if (!recognitionEnabled) return;
    const monitor = new BrowserResponsivenessMonitor(metrics);
    // A quick tab switch can fall below the pipeline's 1 s frame-gap threshold.
    // Invalidate partial sequences and pending classifications across that boundary.
    function handleVisibility() {
      const capturing = useAttentionStore.getState().continuousCapture;
      if (document.hidden) {
        monitor.stop();
        if (capturing) {
          pipelineRef.current?.stop();
          lastProgressRef.current = 0;
          lastAcceptedRef.current = null;
        }
      } else {
        monitor.start();
        if (capturing) {
          pipelineRef.current?.start();
          resumeContinuousCapture();
          setCaptureProgress(0);
          setModelCaptureError("Se interrumpió la captura al cambiar de ventana. Repite la última seña.");
        }
      }
    }
    if (!document.hidden) monitor.start();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      monitor.stop();
    };
  }, [recognitionEnabled, landmarkRuntime.mode, metrics, resumeContinuousCapture, setCaptureProgress]);

  function changeLandmarkMode(mode: LandmarkRuntimeMode) {
    const state = useAttentionStore.getState();
    if (
      state.continuousCapture ||
      state.captureStatus === "capturing" ||
      state.captureStatus === "reviewing" ||
      state.captureStatus === "processing"
    )
      return;
    if (mode === landmarkRuntime.mode) return;
    pipelineRef.current?.stop();
    metrics.reset();
    landmarkRuntime.selectMode(mode);
  }
  useEffect(() => {
    let cancelled = false;
    if (!classifierEnabled) {
      queueMicrotask(() => {
        if (cancelled) return;
        setModelLoadStatus("idle");
        setLoadedModelKey(null);
        setModelCaptureError(null);
      });
      return () => {
        cancelled = true;
      };
    }

    const loadingStartedAt = performance.now();
    queueMicrotask(() => {
      if (cancelled) return;
      setLoadedModelKey(null);
      setModelLoadStatus("loading");
      setModelLoadDetail("Preparando el motor de inferencia local…");
      setModelCaptureError(null);
    });
    const dispose = prepareClassifier(
      () => model.createClassifier(metrics),
      setModelLoadDetail,
      (classifier) => {
        metrics.record("modelLoadMs", performance.now() - loadingStartedAt);
        pipelineRef.current = new ContinuousRecognitionPipeline({
          classifier,
          sequenceLength: manifest.inputShape[1],
          performance: metrics,
          onProgress: (progress) => {
            if (lastProgressRef.current === progress) return;
            // Publish progress roughly every three frames; recognition still receives every frame.
            if (
              progress !== 0 &&
              lastProgressRef.current !== 0 &&
              Math.abs(progress - lastProgressRef.current) < 3
            )
              return;
            lastProgressRef.current = progress;
            setCaptureProgress(Math.round((100 * progress) / manifest.inputShape[1]));
          },
          onProcessing: setCaptureProcessing,
          onPrediction: (prediction) => {
            if (!useAttentionStore.getState().continuousCapture) return;
            const now = performance.now();
            const decision = decideModelCapture(
              prediction,
              manifest,
              lastAcceptedRef.current,
              now,
              duplicateLabelWindowMs,
            );
            if (decision.kind === "model-mismatch") {
              preserveCaptureErrorRef.current = true;
              pipelineRef.current?.stop();
              stopContinuousCapture();
              setModelCaptureError(
                "La predicción pertenece a otro modelo. Vuelve a iniciar el reconocimiento.",
              );
              return;
            }
            if (decision.kind === "uncertain") {
              metrics.increment("uncertain");
              resumeContinuousCapture();
              setModelCaptureError(
                `No se reconoció una etiqueta por encima del umbral de ${Math.round(manifest.confidenceThreshold * 100)}% y el margen mínimo del modelo (puntuación ${Number.isFinite(prediction.confidence) ? `${(prediction.confidence * 100).toFixed(1)}%` : "no válida"}). Repite la seña con manos y torso visibles.`,
              );
              return;
            }
            if (decision.kind === "duplicate") {
              metrics.increment("duplicates");
              resumeContinuousCapture();
              return;
            }
            lastAcceptedRef.current = decision.next;
            metrics.increment("accepted");
            setModelCaptureError(null);
            appendModelCapture(prediction.label, prediction.confidence);
          },
          onError: (message, code) => {
            resumeContinuousCapture();
            setModelCaptureError(message);
            if (code === "overloaded" || code === "stale") {
              pipelineRef.current?.stop();
              preserveCaptureErrorRef.current = true;
              stopContinuousCapture();
            }
          },
        });
        setLoadedModelKey(`${manifest.id}@${manifest.version}`);
        setModelLoadStatus("ready");
        setModelLoadDetail("Modelo cargado y verificado localmente.");
      },
      (cause) => {
        setModelLoadStatus("error");
        setModelLoadDetail(cause instanceof Error ? cause.message : "No se pudo cargar el modelo.");
      },
    );

    return () => {
      cancelled = true;
      pipelineRef.current?.stop();
      pipelineRef.current = null;
      const status = useAttentionStore.getState();
      if (
        status.continuousCapture ||
        status.captureStatus === "capturing" ||
        status.captureStatus === "processing"
      ) {
        cancelCapture();
      }
      dispose();
    };
  }, [
    classifierEnabled,
    model,
    manifest,
    modelLoadAttempt,
    cancelCapture,
    metrics,
    appendModelCapture,
    resumeContinuousCapture,
    setCaptureProgress,
    setCaptureProcessing,
    stopContinuousCapture,
  ]);

  useEffect(() => {
    pipelineRef.current?.stop();
    if (useAttentionStore.getState().continuousCapture) cancelCapture();
  }, [activeRecordId, cancelCapture]);

  useEffect(() => {
    if (!continuousCapture && previousContinuousRef.current) {
      pipelineRef.current?.stop();
      lastProgressRef.current = 0;
      if (preserveCaptureErrorRef.current) {
        preserveCaptureErrorRef.current = false;
      } else {
        setModelCaptureError(null);
      }
    }
    previousContinuousRef.current = continuousCapture;
  }, [continuousCapture]);

  useEffect(() => {
    if (!continuousCapture) return;
    if (
      cameraActive &&
      previewReady &&
      landmarksEnabled &&
      landmarkDetection.status === "ready" &&
      currentModelReady
    )
      return;
    pipelineRef.current?.stop();
    lastProgressRef.current = 0;
    stopContinuousCapture();
  }, [
    cameraActive,
    previewReady,
    continuousCapture,
    landmarkDetection.status,
    landmarksEnabled,
    currentModelReady,
    stopContinuousCapture,
  ]);

  function handleRecognitionToggle() {
    if (continuousCapture) {
      pipelineRef.current?.stop();
      lastProgressRef.current = 0;
      setModelCaptureError(null);
      stopContinuousCapture();
      return;
    }

    if (!canStartRecognition || !pipelineRef.current) return;

    pipelineRef.current?.start();
    lastAcceptedRef.current = null;
    lastProgressRef.current = 0;
    preserveCaptureErrorRef.current = false;
    setModelCaptureError(null);
    setMode("capture");
    startContinuousCapture();
  }
  function retry() {
    if (modelLoadStatus === "error") setModelLoadAttempt((v) => v + 1);
  }
  return {
    sessionActive,
    manifest,
    landmarkDetection,
    landmarksEnabled,
    captureStatus,
    continuousCapture,
    captureProgress,
    modelLoadStatus,
    modelCaptureError,
    currentModelReady,
    canStartRecognition,
    handleRecognitionToggle,
    modelLoadDetail,
    settings: {
      level,
      locked,
      models,
      required,
      available,
      pending,
      changeLevel,
      selectModel,
      landmarkRuntime,
      changeLandmarkMode,
      metrics,
      setLandmarksEnabled,
      retry,
    },
  };
}
export type SignCapture = ReturnType<typeof useSignCapture>;

"use client";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import {
  covers,
  levels,
  levelIds,
  recommend,
  type Level,
} from "@/features/sign-recognition/application/recognition-levels";
import { formatMiB } from "@/features/sign-recognition/domain/model-catalog";
import { type LandmarkRuntimeMode } from "@/features/sign-recognition/presentation/SignRecognitionContext";
import { RecognitionDiagnostics } from "@/features/sign-recognition/presentation/components/RecognitionDiagnostics";
import type { SignCapture } from "../useSignCapture";
export function CameraSettings({
  open,
  onOpenChange,
  capture,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  capture: SignCapture;
}) {
  const {
    manifest,
    modelLoadStatus,
    modelLoadDetail,
    currentModelReady,
    continuousCapture,
    landmarksEnabled,
    handleRecognitionToggle,
    settings,
  } = capture;
  const {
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
  } = settings;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Ajustes de captura"
      description="El reconocimiento se ejecuta en este dispositivo."
    >
      <div className="camera-settings-block">
        <label className="field-label" htmlFor="recognition-level">
          Nivel y sección
        </label>
        <select
          id="recognition-level"
          className="native-select"
          value={level}
          disabled={locked}
          onChange={(event) => changeLevel(event.currentTarget.value as Level)}
          aria-describedby="level-coverage"
        >
          {levelIds.map((id) => (
            <option key={id} value={id} disabled={!recommend(models, id, false)}>
              {levels[id].title}
            </option>
          ))}
        </select>
        <p id="level-coverage" className="help-text" aria-live="polite">
          {required.detail}{" "}
          {covers(manifest, level)
            ? `Cubre las ${required.labels.length} etiquetas requeridas.`
            : "El modelo no cubre este nivel."}
        </p>
        {pending.length > 0 && (
          <p className="help-text">Aún faltan {pending.join(", ")} en cámara. Puedes escribirlas.</p>
        )}
        <label className="field-label" htmlFor="recognition-model">
          Modelo de reconocimiento
        </label>
        <select
          id="recognition-model"
          className="native-select"
          value={manifest.id}
          disabled={available.length < 2 || locked}
          onChange={(event) => {
            const id = event.currentTarget.value;
            if (!locked && available.some((item) => item.id === id)) selectModel(id);
          }}
        >
          {available.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · v{item.version}
            </option>
          ))}
        </select>
        <p className="help-text">
          {available.length < 2
            ? "Es el único modelo disponible para este nivel."
            : "Al elegir una sección se recomienda un modelo compatible. Puedes cambiarlo fuera de captura y revisión."}
        </p>
        <p className="camera-model-name">
          <strong>{manifest.name}</strong> · v{manifest.version} · {formatMiB(manifest.modelBytes)}
        </p>
        <div className="camera-model-load-state" aria-live="polite">
          {modelLoadStatus === "idle" ? (
            <p className="help-text">
              El modelo se prepara con la cámara activa y la detección de manos habilitada.
            </p>
          ) : null}
          {modelLoadStatus === "loading" ? (
            <p className="help-text" role="status">
              {modelLoadDetail}
            </p>
          ) : null}
          {currentModelReady ? (
            <p className="help-text" role="status">
              {modelLoadDetail} SHA-256 verificado. El runtime WASM también se guarda en caché del navegador.
            </p>
          ) : null}
          {modelLoadStatus === "error" ? (
            <div>
              <p className="field-error" role="alert">
                {modelLoadDetail}
              </p>
              <Button variant="secondary" size="small" onClick={retry}>
                Reintentar carga
              </Button>
            </div>
          ) : null}
          <p className="help-text">
            {manifest.validationStatus === "experimental"
              ? "Modelo experimental sin validación lingüística."
              : "Modelo validado según su ficha."}
          </p>
        </div>
      </div>{" "}
      <label className="setting-row">
        <span>
          <strong>Detectar manos y postura</strong>
          <small>MediaPipe procesa la pose y las manos en este dispositivo. El video permanece aquí.</small>
        </span>
        <input
          type="checkbox"
          checked={landmarksEnabled}
          onChange={(event) => {
            // Preserve the draft for review before releasing the classifier.
            if (!event.currentTarget.checked && continuousCapture) handleRecognitionToggle();
            setLandmarksEnabled(event.currentTarget.checked);
          }}
        />
      </label>
      <p className="help-text">
        Busca buena luz y mantén las manos y el torso visibles. La vista previa no se almacena.
      </p>
      <details className="camera-settings-block">
        <summary className="field-label" style={{ cursor: "pointer" }}>
          Opciones avanzadas y licencia
        </summary>{" "}
        <p className="help-text">
          {manifest.task}. La captura solicita un fotograma cada {manifest.frameIntervalMs} ms. La vista
          previa procesa hasta 10 por segundo. La frecuencia real depende del equipo.
          <a href={manifest.sourceUrl} target="_blank" rel="noreferrer">
            Licencia {manifest.license}
          </a>
          .
        </p>
        <section className="camera-settings-block">
          <label className="field-label" htmlFor="landmark-runtime">
            Motor de detección
          </label>
          <select
            id="landmark-runtime"
            className="native-select"
            aria-describedby="landmark-runtime-help"
            value={landmarkRuntime.mode}
            disabled={!landmarkRuntime.selectable || locked}
            onChange={(event) => changeLandmarkMode(event.currentTarget.value as LandmarkRuntimeMode)}
          >
            <option value="main-thread">Compatible · hilo de la interfaz</option>
            <option value="worker">Worker · experimental</option>
          </select>
          <p id="landmark-runtime-help" className="help-text">
            Cambia el motor fuera de una captura o revisión. El modelo LSB se conserva y las mediciones se
            reinician.
          </p>
        </section>
        {currentModelReady ? (
          <RecognitionDiagnostics
            key={`${manifest.id}@${manifest.version}:${landmarkRuntime.mode}`}
            metrics={metrics}
            model={manifest}
          />
        ) : null}
      </details>
    </Dialog>
  );
}

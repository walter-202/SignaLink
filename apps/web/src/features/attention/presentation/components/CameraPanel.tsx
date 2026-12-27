"use client";

import {
  Camera,
  CameraOff,
  Cog,
  Hand,
  LoaderCircle,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  Square,
  TriangleAlert,
  VideoOff,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { UseCameraReturn } from "@/features/camera";
import { LandmarkOverlay } from "@/features/sign-recognition";
import { useCameraPreview } from "../useCameraPreview";
import { useSignCapture } from "../useSignCapture";
import { CameraSettings } from "./CameraSettings";
interface CameraPanelProps {
  camera: UseCameraReturn;
}
export function CameraPanel({ camera }: CameraPanelProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { videoElement, setVideoRef, previewReady, previewFailed } = useCameraPreview(camera);
  const capture = useSignCapture(camera.isActive, videoElement, previewReady);
  const {
    sessionActive,
    manifest,
    landmarkDetection,
    landmarksEnabled,
    captureStatus,
    continuousCapture,
    captureProgress,
    modelLoadStatus,
    modelLoadDetail,
    modelCaptureError,
    currentModelReady,
    canStartRecognition,
    handleRecognitionToggle,
  } = capture;
  const statusChip =
    camera.status === "active"
      ? { label: "Cámara activa", className: "camera-status-chip--active" }
      : camera.status === "requesting"
        ? { label: "Solicitando permiso…", className: "camera-status-chip--pending" }
        : camera.status === "error"
          ? { label: "Cámara no disponible", className: "camera-status-chip--error" }
          : camera.isSupported
            ? { label: "Cámara apagada", className: "camera-status-chip--idle" }
            : { label: "Cámara no disponible", className: "camera-status-chip--idle" };

  const landmarkStatus = !landmarksEnabled
    ? { label: "Detección apagada", className: "camera-landmark-chip--idle" }
    : landmarkDetection.status === "ready"
      ? { label: "Detección activa", className: "camera-landmark-chip--active" }
      : landmarkDetection.status === "loading"
        ? { label: "Preparando detección…", className: "camera-landmark-chip--pending" }
        : landmarkDetection.status === "error"
          ? { label: "Detección no disponible", className: "camera-landmark-chip--error" }
          : { label: "Detección en espera", className: "camera-landmark-chip--idle" };
  const landmarkStatusTitle =
    landmarkDetection.error ??
    (landmarksEnabled
      ? "La pose y las manos se procesan localmente en este navegador."
      : "Activa la detección de manos en los ajustes de captura.");

  let stageTitle = "Activa la vista previa";
  let stageMessage = "Actívala cuando la persona esté lista para acompañar la conversación con señas.";

  if (!sessionActive) {
    stageTitle = "Sesión cerrada";
    stageMessage = "Inicia una nueva atención para volver a usar la cámara.";
  } else if (camera.status === "requesting") {
    stageTitle = "Esperando permiso";
    stageMessage = "Acepta el acceso a la cámara en el navegador para ver la vista previa.";
  } else if (camera.status === "error") {
    stageTitle = "No se pudo activar la cámara";
    stageMessage = camera.error ?? "Puedes reintentar o escribir la respuesta.";
  } else if (!camera.isSupported) {
    stageTitle = "Cámara no disponible";
    stageMessage = "Este navegador no permite acceder a la cámara. Puedes escribir la respuesta.";
  }

  const captureHint = !sessionActive
    ? "Inicia una nueva atención para capturar."
    : camera.status === "requesting"
      ? "Esperando acceso a la cámara."
      : camera.status === "error"
        ? "La captura está deshabilitada."
        : modelLoadStatus === "loading"
          ? "Espera mientras se carga el modelo local."
          : modelLoadStatus === "error"
            ? "Abre Ajustes para volver a cargar el modelo."
            : !landmarksEnabled
              ? "Activa «Detectar manos y postura» en Ajustes de captura."
              : landmarkDetection.status === "loading"
                ? "Preparando la detección de manos."
                : landmarkDetection.status === "error"
                  ? "Revisa la conexión y reactiva la cámara para cargar la detección de manos."
                  : continuousCapture
                    ? captureStatus === "processing"
                      ? "Clasificando la seña en este dispositivo…"
                      : captureProgress > 0
                        ? `Capturando ${captureProgress}%…`
                        : "Esperando una seña; mueve las manos o detén para revisar."
                    : captureStatus === "reviewing"
                      ? "Confirma o descarta la transcripción antes de iniciar otra captura."
                      : camera.isActive
                        ? "Inicia el reconocimiento continuo; las señas estables se agregan al texto."
                        : "La captura se habilita al activar la cámara.";

  const showPrimaryAction = sessionActive && camera.isSupported && camera.status !== "requesting";

  return (
    <section
      id="camera-capture-panel"
      className="panel-card camera-panel"
      aria-label="Captura y reconocimiento de señas"
    >
      <header className="camera-panel-heading">
        <div className="camera-panel-title">
          <span className="camera-panel-icon" aria-hidden="true">
            <Camera size={17} />
          </span>
          <div>
            <h2>Captura de señas</h2>
            <p>Reconocimiento local · {manifest.languageCode}</p>
          </div>
        </div>
        <Button
          className="camera-panel-settings"
          variant="ghost"
          size="icon"
          type="button"
          aria-label="Ajustes de captura"
          title="Ajustes de captura"
          onClick={() => setSettingsOpen(true)}
        >
          <Cog size={17} aria-hidden="true" />
        </Button>
      </header>

      <div className={`camera-viewport ${camera.stream ? "camera-viewport--live" : ""}`}>
        {camera.stream ? (
          <>
            <video
              ref={setVideoRef}
              className="camera-video"
              autoPlay
              muted
              playsInline
              controls={false}
              disablePictureInPicture
              aria-label="Vista previa en vivo de la cámara"
            />
            {videoElement ? (
              <LandmarkOverlay video={videoElement} frame={landmarkDetection.landmarks} />
            ) : null}
          </>
        ) : (
          <div
            className={`camera-stage camera-stage--${sessionActive ? camera.status : "finished"}`}
            role={sessionActive && camera.status === "error" ? "alert" : undefined}
          >
            <div
              className={`camera-stage-visual ${camera.status === "error" ? "camera-stage-visual--error" : ""}`}
              aria-hidden="true"
            >
              {camera.status === "requesting" ? (
                <LoaderCircle className="camera-spinner" size={30} />
              ) : camera.status === "error" ? (
                <TriangleAlert size={30} />
              ) : sessionActive && camera.isSupported ? (
                <Hand size={30} />
              ) : (
                <CameraOff size={30} />
              )}
            </div>
            <div className="camera-stage-content">
              <div className="camera-stage-copy">
                <strong>{stageTitle}</strong>
                <p>{stageMessage}</p>
              </div>
              {sessionActive ? (
                <div className="camera-stage-actions">
                  {camera.status === "requesting" ? (
                    <Button
                      className="camera-stage-secondary"
                      variant="ghost"
                      size="small"
                      onClick={camera.stop}
                    >
                      Cancelar
                    </Button>
                  ) : null}
                  {showPrimaryAction ? (
                    <Button
                      id="camera-primary-action"
                      className="camera-stage-primary"
                      variant="secondary"
                      size="small"
                      onClick={() => void camera.start()}
                    >
                      {camera.status === "error" ? (
                        <RotateCcw size={15} aria-hidden="true" />
                      ) : (
                        <Camera size={15} aria-hidden="true" />
                      )}
                      {camera.status === "error" ? "Reintentar" : "Activar cámara"}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        )}

        <span className={`camera-status-chip ${statusChip.className}`} role="status">
          <span aria-hidden="true" /> {statusChip.label}
        </span>

        {camera.stream ? (
          <div className="camera-live-overlay">
            <div className="camera-live-meta">
              <span>
                <ShieldCheck size={13} aria-hidden="true" /> Vista local
              </span>
              <span
                className={`camera-landmark-chip ${landmarkStatus.className}`}
                role="status"
                title={landmarkStatusTitle}
              >
                <ScanFace size={13} aria-hidden="true" /> {landmarkStatus.label}
              </span>
            </div>
            <Button
              id="camera-live-stop"
              className="camera-live-stop"
              variant="ghost"
              size="small"
              onClick={camera.stop}
            >
              <VideoOff size={14} aria-hidden="true" /> Detener cámara
            </Button>
          </div>
        ) : null}

        {continuousCapture ? (
          <span className="camera-processing">
            {captureStatus === "processing" ? (
              <LoaderCircle className="camera-spinner" size={14} aria-hidden="true" />
            ) : (
              <ScanFace size={14} aria-hidden="true" />
            )}
            {captureStatus === "processing"
              ? "Clasificando en este dispositivo…"
              : captureProgress > 0
                ? `Capturando ${captureProgress}%…`
                : "Esperando una seña…"}
          </span>
        ) : null}
      </div>

      {previewFailed ? (
        <p className="camera-model-error" role="alert">
          No se pudo iniciar el video. Detén la cámara y vuelve a activarla, o continúa por escrito.
        </p>
      ) : null}
      <div className="camera-control-row">
        <p className="camera-control-hint" id="camera-capture-hint">
          {captureHint}
        </p>
        <div className="camera-shutter-group">
          <Button
            id="camera-shutter"
            variant="primary"
            size="capture"
            type="button"
            onClick={handleRecognitionToggle}
            disabled={!continuousCapture && !canStartRecognition}
            title={
              !camera.isActive
                ? "Activa la cámara para reconocer señas"
                : captureStatus === "reviewing"
                  ? "Confirma o descarta la transcripción pendiente"
                  : undefined
            }
            aria-label={
              continuousCapture ? "Detener reconocimiento continuo" : "Iniciar reconocimiento continuo"
            }
            aria-pressed={continuousCapture}
            aria-describedby="camera-capture-hint"
            aria-busy={captureStatus === "processing"}
          >
            {continuousCapture ? (
              <Square size={20} fill="currentColor" aria-hidden="true" />
            ) : (
              <Camera size={22} aria-hidden="true" />
            )}
          </Button>
          <span className="camera-shutter-label" aria-hidden="true">
            {continuousCapture ? "Detener" : "Iniciar"}
          </span>
        </div>
        <span className="lsb-badge" title={manifest.language}>
          <Hand size={15} aria-hidden="true" /> {manifest.languageCode}
        </span>
      </div>

      {modelCaptureError ? (
        <p className="camera-model-error" role="alert">
          {modelCaptureError}
        </p>
      ) : null}
      {modelLoadStatus === "loading" ? (
        <p className="camera-model-status" role="status">
          {modelLoadDetail}
        </p>
      ) : null}
      {currentModelReady ? (
        <p className="camera-model-status" role="status">
          {manifest.name} listo · inferencia local
        </p>
      ) : null}

      <p className="camera-disclaimer">
        <ShieldCheck size={14} aria-hidden="true" />
        El video se procesa en este dispositivo. No se graba ni se envía.{" "}
        {manifest.validationStatus === "experimental"
          ? "Modelo experimental; cada propuesta requiere revisión humana."
          : "Cada propuesta requiere revisión humana."}
      </p>
      <CameraSettings open={settingsOpen} onOpenChange={setSettingsOpen} capture={capture} />
    </section>
  );
}

"use client";
import { useMemo } from "react";
import { Download, RefreshCw } from "lucide-react";
import type { OpenRequest } from "./training-requests";
import { planPilot } from "./training-priorities";
import { states, pageSize, architecture, pct, type Dataset } from "./domain/neural";
import { metadata } from "./infrastructure/neural-files";
import { useTrainingJobs } from "./application/useTrainingJobs";
import { OutputCoverage, Measurements } from "./presentation/NeuralAnalysis";
import { ActivePlan } from "./presentation/ActivePlan";
import { ComparisonPanel } from "./presentation/ComparisonPanel";
import { ReplaySummary } from "./presentation/ReplaySummary";
import { TrainingPlan } from "./presentation/TrainingPlan";
import "./training-neural.css";
type Props = {
  open?: OpenRequest;
  data: Dataset;
  goal: number;
  pilotOnly: boolean;
  requirePilot: (value: boolean) => void;
};
export default function TrainingNeural({ open, data, goal, pilotOnly, requirePilot }: Props) {
  const pilot = useMemo(() => planPilot(data.samples, goal), [data.samples, goal]);
  const {
    plan,
    jobs,
    page,
    selected,
    loading,
    warning,
    notice,
    ready,
    job,
    disabled,
    refresh,
    action,
    selectJob,
  } = useTrainingJobs(data, pilotOnly && !pilot.complete);
  return (
    <section className="nn">
      <div className="tr-line">
        <div>
          <small>Dataset v{data.version}</small>
          <h2>Entrenamiento neuronal</h2>
        </div>
        <button disabled={disabled} onClick={() => refresh()}>
          <RefreshCw size={15} /> Actualizar trabajos
        </button>
      </div>
      {data.synthetic && (
        <p className="nn-sim">
          Simulación de QA · Datos sintéticos. Los resultados no miden la precisión de LSB real.
        </p>
      )}
      <p>
        El entrenamiento se ejecuta fuera del navegador. Actualiza para ver el progreso. El modelo de Atención
        sigue igual.
      </p>
      <div className="nn-memory">
        <h3>Preparación del dataset · Solicitud de turno</h3>
        <label>
          Objetivo de entrenamiento
          <select
            value={pilotOnly ? "pilot" : "experiment"}
            disabled={disabled}
            onChange={(e) => requirePilot(e.target.value === "pilot")}
          >
            <option value="experiment">Experimento del laboratorio</option>
            <option value="pilot">Turno con vocabulario básico</option>
          </select>
        </label>
        {pilot.conflict ? (
          <p>Revisa las glosas y la separación de participantes.</p>
        ) : (
          <>
            <p>
              Básico con los tres grupos · {pilot.totalBasic - pilot.missingBasic.length} de{" "}
              {pilot.totalBasic} glosas. El espacio es un control de cámara.
            </p>
            {!!pilot.missingBasic.length && (
              <details>
                <summary>Ver glosas básicas incompletas</summary>
                <p>{pilot.missingBasic.join(", ")}</p>
              </details>
            )}
            <p>
              Meta de Cobertura · {goal} tomas por objetivo, con personas distintas en entrenamiento,
              validación y prueba.
            </p>
            <div className="pilot-grid">
              {pilot.rows.map((r) => (
                <div key={r.label}>
                  <strong>{r.label}</strong> · {r.count} {r.count === 1 ? "toma" : "tomas"}
                  <p>{r.next}</p>
                  {r.deficit > 0 && (
                    <span>
                      {r.deficit === 1 ? "Falta al menos 1 toma" : "Faltan al menos " + r.deficit + " tomas"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        <p aria-live="polite">
          {pilotOnly
            ? pilot.complete
              ? "Cobertura mínima del piloto completa. Revisa los demás requisitos."
              : "Piloto pendiente. Completa el básico y los cuatro objetivos antes de ponerlo en cola."
            : "Puedes entrenar un experimento parcial. La cámara mantiene su modelo actual."}
        </p>
      </div>
      <TrainingPlan plan={plan} />
      {page > 0 && (
        <button disabled={disabled} onClick={() => refresh(0)}>
          Volver a los últimos trabajos
        </button>
      )}
      {warning && <p role="alert">{warning}</p>}
      <div role="status">{loading ? "Consultando trabajos…" : notice}</div>
      {!loading && ready && !job && <p>Sin trabajos en esta página.</p>}
      {ready && job && (
        <>
          <div className="tr-line nn-history">
            <label>
              Historial
              <select disabled={disabled} value={selected} onChange={(e) => selectJob(e.target.value)}>
                {jobs.slice(0, pageSize).map((j) => (
                  <option key={j.id} value={j.id}>
                    Revisión {j.revision} · {states[j.status]}
                  </option>
                ))}
              </select>
            </label>
            <span>
              {job.epochs} épocas ·{" "}
              {new Date(job.created_at).toLocaleString("es-BO", { dateStyle: "short", timeStyle: "short" })}
            </span>
          </div>
          {(job.status === "queued" || job.status === "running") && (
            <button disabled={disabled} onClick={() => action("cancel")}>
              Cancelar trabajo
            </button>
          )}
          {job.status === "failed" && (
            <p role="alert">
              Falló el trabajo. {job.error || "Revisa los datos y el proceso de entrenamiento."}
            </p>
          )}
          {job.status === "withdrawn" && (
            <p>Este resultado fue retirado. La descarga ya no está disponible.</p>
          )}
          {job.status === "succeeded" && job.metrics && job.model_sha256 && (
            <>
              <p>
                Arquitectura ·{" "}
                {job.metrics.architecture === "qa-mean-tanh-8/v1"
                  ? "Red auxiliar de QA · JavaScript · Solo para pruebas"
                  : job.metrics.architecture === architecture
                    ? "PyTorch · Convolución temporal"
                    : job.metrics.architecture || "Sin identificar"}
              </p>
              <OutputCoverage labels={job.metrics.labels} />
              <ActivePlan open={open} data={data} job={job} m={job.metrics} disabled={disabled} />
              <ReplaySummary m={job.metrics} />
              {(job.parent_id || job.metrics.comparison) && (
                <ComparisonPanel m={job.metrics} revision={job.revision} />
              )}
              {job.parent_id && <h3>Resultado global · todas las señas</h3>}
              <Measurements m={job.metrics} />
              <div className="nn-export">
                <button disabled={disabled} onClick={() => action("download")}>
                  <Download size={16} /> Descargar ONNX
                </button>
                <button disabled={disabled} onClick={() => metadata(job)}>
                  Etiquetas y métricas JSON
                </button>
              </div>
              <details>
                <summary>Ver SHA-256 y orden de las {job.metrics.labels.length} etiquetas</summary>
                <code>{job.model_sha256}</code>
                {typeof job.metrics.replay?.selection_sha256 === "string" && (
                  <>
                    SHA-256 de la selección<code>{job.metrics.replay.selection_sha256}</code>
                  </>
                )}
                {typeof job.metrics.parent_sha256 === "string" && (
                  <>
                    SHA-256 de la base<code>{job.metrics.parent_sha256}</code>
                  </>
                )}
                <ol start={0}>
                  {job.metrics.labels.map((label, i) => (
                    <li key={i}>
                      {label}
                      {Array.isArray(job.metrics?.f1_by_label) &&
                        Number.isFinite(job.metrics.f1_by_label[i]) &&
                        " · F1 " + pct(job.metrics.f1_by_label[i])}
                    </li>
                  ))}
                </ol>
              </details>
            </>
          )}
        </>
      )}
      {page > 0 && (
        <button disabled={disabled} onClick={() => refresh(page - 1)}>
          Más recientes
        </button>
      )}
      {jobs.length > pageSize && (
        <button disabled={disabled} onClick={() => refresh(page + 1)}>
          Más antiguos
        </button>
      )}
    </section>
  );
}

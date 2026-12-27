import { Download } from "lucide-react";
import { save, filename } from "../infrastructure/neural-files";
import { count, pct, rate, type Job, type Dataset, type Metrics, type Priority } from "../domain/neural";
import type { OpenRequest } from "../training-requests";
import TrainingRequests from "../TrainingRequests";
export function ActivePlan({
  job,
  m,
  disabled,
  data,
  open,
}: {
  job: Job;
  m: Metrics;
  disabled: boolean;
  data: Dataset;
  open?: OpenRequest;
}) {
  const a = m.active;
  if (a === undefined)
    return (
      <p>Esta revisión no incluye prioridades de grabación. Entrena una nueva revisión para calcularlas.</p>
    );
  const rows = a?.classes;
  const labels = new Set(m.labels);
  const partial = a?.truncated === true;
  const total = Array.isArray(rows)
    ? rows.reduce((n, r) => n + (Number.isSafeInteger(r?.n) ? r.n : 0), 0)
    : 0;
  if (
    a?.policy !== "validation/v1" ||
    !Array.isArray(rows) ||
    rows.length === 0 ||
    rows.length > 512 ||
    (partial
      ? a.total !== labels.size ||
        rows.length >= labels.size ||
        total > m.validation - (labels.size - rows.length)
      : rows.length !== labels.size || total !== m.validation) ||
    new Set(rows.map((r) => r?.label)).size !== rows.length ||
    !rows.every(
      (r) =>
        typeof r?.label === "string" &&
        labels.has(r.label) &&
        count(r.n, m.validation) &&
        r.n > 0 &&
        count(r.errors, r.n) &&
        rate(r.priority) &&
        rate(r.uncertainty) &&
        (r.confused_with === null || (r.confused_with !== r.label && labels.has(r.confused_with))),
    )
  )
    return (
      <p role="alert">
        Diagnóstico de validación incompleto. Revisa el informe antes de planificar grabaciones.
      </p>
    );
  const ordered = [...rows].sort(
    (x, y) =>
      y.priority - x.priority || y.errors / y.n - x.errors / x.n || x.label.localeCompare(y.label, "es"),
  );
  const first = ordered[0];
  const plan = () => {
    const doc = {
      truncated: partial,
      total: labels.size,
      policy: a.policy,
      split: "validation",
      dataset: job.version,
      revision: job.revision,
      synthetic: job.synthetic,
      model_sha256: job.model_sha256,
      priorities: ordered.map(({ label, n, errors, uncertainty, priority, confused_with }, i) => ({
        rank: i + 1,
        label,
        n,
        errors,
        uncertainty,
        priority,
        confused_with,
      })),
    };
    save(
      new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }),
      filename(job) + "-plan.json",
    );
  };
  const item = (r: Priority) => (
    <li key={r.label}>
      <div className="nn-sign">
        <b>{r.label}</b>
        {r.confused_with && <span>Se confunde con {r.confused_with}</span>}
      </div>
      <div className="nn-score">
        <strong>{pct(r.priority)}</strong>
        <meter min={0} max={1} value={r.priority} aria-label={"Prioridad de " + r.label} />
      </div>
      <span>
        Errores · {r.errors}/{r.n}
      </span>
      <span>Duda · {pct(r.uncertainty)}</span>
    </li>
  );
  return (
    <section className="nn-plan" data-testid="nn-plan">
      <div className="tr-line">
        <div>
          <small>Aprendizaje activo · Validación</small>
          <h3>Prioridades de grabación</h3>
        </div>
        <button onClick={plan} disabled={disabled}>
          <Download size={16} /> Descargar plan JSON
        </button>
      </div>
      {first.priority > 0 ? (
        <p className="nn-next">
          {open ? "Mayor puntuación · " : "Empieza por "}
          <b>{first.label}</b>. Pide nuevas tomas a personas distintas con consentimiento.
          {first.confused_with && (
            <>
              {" "}
              Revisa la diferencia con <b>{first.confused_with}</b> antes de etiquetar.
            </>
          )}
        </p>
      ) : (
        <p>Sin errores ni dudas en las señas mostradas. Comprueba la diversidad de las grabaciones.</p>
      )}
      {partial && (
        <p>
          Señas prioritarias incluidas en el informe y el plan · {rows.length} de {labels.size}.
        </p>
      )}
      {job.version === data.version && job.synthetic === data.synthetic && (
        <TrainingRequests
          key={job.id}
          source={data}
          signals={ordered}
          open={open}
          disabled={disabled}
          origin={{ id: job.id, revision: job.revision, model_sha256: job.model_sha256 }}
        />
      )}
      <ol>{ordered.slice(0, 5).map(item)}</ol>
      {ordered.length > 5 && (
        <details>
          <summary>Ver más señas ({ordered.length - 5})</summary>
          <ol start={6}>{ordered.slice(5).map(item)}</ol>
        </details>
      )}
      <details>
        <summary>Cómo se ordenan las señas</summary>
        <p>
          La prioridad combina la tasa de error (65 %) y la duda media (35 %) del grupo de validación. La duda
          aumenta cuando las dos opciones más probables tienen puntuaciones parecidas. Las clases con pocas
          tomas requieren revisión. La prueba final se mantiene aparte.
        </p>
      </details>
    </section>
  );
}

import { count, pct, type Metrics } from "../domain/neural";
import { pilotOutputs } from "../training-priorities";
function Curve({ m }: { m: Metrics }) {
  const rows = m.history;
  if (
    !Array.isArray(rows) ||
    rows.length < 2 ||
    rows.length > 30 ||
    !rows.every(
      (p) =>
        Number.isFinite(p?.train_loss) &&
        Number.isFinite(p?.val_loss) &&
        p.train_loss >= 0 &&
        p.val_loss >= 0,
    )
  )
    return null;
  const max = Math.max(0.000001, ...rows.flatMap((p) => [p.train_loss, p.val_loss]));
  const points = (key: "train_loss" | "val_loss") =>
    rows.map((r, i) => 3 + (594 * i) / (rows.length - 1) + "," + (93 - (86 * r[key]) / max)).join(" ");
  return (
    <figure className="nn-curve">
      <figcaption>
        Pérdida por época · {rows.length} épocas
        {Number.isInteger(m.best_epoch) && <span>Mejor validación · época {m.best_epoch}</span>}
      </figcaption>
      <svg
        viewBox="0 0 600 100"
        preserveAspectRatio="none"
        role="img"
        aria-label="Evolución de las pérdidas de entrenamiento y validación"
      >
        <path d="M3 7H597 M3 50H597 M3 93H597" stroke="#dce6ec" fill="none" />
        <polyline
          fill="none"
          stroke="#006c70"
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
          points={points("train_loss")}
        />
        <polyline
          fill="none"
          stroke="#5a50af"
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
          strokeDasharray="6 3"
          points={points("val_loss")}
        />
      </svg>
      <div>
        <span>Entrenamiento · {rows.at(-1)!.train_loss.toPrecision(3)}</span>
        <span>Validación · {rows.at(-1)!.val_loss.toPrecision(3)}</span>
      </div>
    </figure>
  );
}

function Resources({ m }: { m: Metrics }) {
  const r = m.resources;
  if (
    !r ||
    !count(r.steps, Number.MAX_SAFE_INTEGER) ||
    !r.steps ||
    !count(r.train_tensor_bytes, Number.MAX_SAFE_INTEGER) ||
    !r.train_tensor_bytes ||
    ![r.fit_ms, r.cpu_ms].every((n) => Number.isFinite(n) && n >= 0)
  )
    return null;
  const fmt = (n: number) => n.toLocaleString("es-BO", { maximumFractionDigits: 2 });
  return (
    <section data-testid="nn-resources">
      <h3>Recursos del ajuste</h3>
      <dl className="nn-grid nn-resources">
        <div>
          <dt>Tiempo transcurrido</dt>
          <dd>{fmt(r.fit_ms)} ms</dd>
        </div>
        <div>
          <dt>Tiempo de CPU</dt>
          <dd>{fmt(r.cpu_ms)} ms</dd>
        </div>
        <div>
          <dt>Pasos del optimizador</dt>
          <dd>{fmt(r.steps)}</dd>
        </div>
        <div>
          <dt>Tensor de entrenamiento</dt>
          <dd>{fmt(r.train_tensor_bytes / 1024)} KiB</dd>
        </div>
      </dl>
      <p>La CPU suma el tiempo de los hilos. El tensor es solo una parte de la memoria del proceso.</p>
    </section>
  );
}

export function Measurements({ m }: { m: Metrics }) {
  return (
    <>
      <dl className="nn-grid">
        <div>
          <dt>Exactitud</dt>
          <dd>{pct(m.accuracy)}</dd>
        </div>
        <div>
          <dt>F1 macro</dt>
          <dd>{pct(m.macro_f1)}</dd>
        </div>
        <div>
          <dt>Pérdida</dt>
          <dd>{m.loss.toLocaleString("es-BO", { maximumSignificantDigits: 4 })}</dd>
        </div>
        <div>
          <dt>Diferencia máx. ONNX</dt>
          <dd>{m.parity_max_abs.toExponential(2)}</dd>
        </div>
      </dl>
      <Curve m={m} />
      <p>
        Entrenamiento disponible · {m.train} &nbsp; Validación · {m.validation} &nbsp; Prueba · {m.test}
      </p>
      <Resources m={m} />
    </>
  );
}

export function OutputCoverage({ labels }: { labels: string[] }) {
  const { missingBasic, missingPilot, duplicate } = pilotOutputs(labels);
  const absent = missingBasic.filter((x) => x !== " ");
  return (
    <div className="nn-memory">
      <h3>Cobertura del candidato · Solicitud de turno</h3>
      {duplicate ? (
        <p>Hay etiquetas duplicadas. Revisa las salidas del modelo.</p>
      ) : (
        <>
          <p>
            {absent.length
              ? "Glosas básicas ausentes · " + absent.join(", ") + "."
              : "Incluye todas las glosas básicas."}
            {missingBasic.includes(" ") && " Falta la salida de control de espacio para la cámara."}
          </p>
          <p>
            {missingPilot.length
              ? "Objetivos ausentes · " + missingPilot.join(", ")
              : "Incluye los cuatro objetivos del piloto."}
          </p>
        </>
      )}
      <p>
        La presencia de una etiqueta no garantiza su exactitud. Esta revisión permanece en el laboratorio.
      </p>
    </div>
  );
}

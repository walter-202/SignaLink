import { count, pct, type Metrics } from "../domain/neural";
function AllocationTable({ r, m }: { r: NonNullable<Metrics["replay"]>; m: Metrics }) {
  const rows = r.allocation;
  if (r.policy !== "adaptive/v1") return null;
  const known = m.comparison?.classes;
  const partial = r.truncated === true;
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    !Array.isArray(known) ||
    (partial ? r.total !== known.length || rows.length >= known.length : rows.length !== known.length) ||
    new Set(rows.map((a) => a?.label)).size !== rows.length ||
    !rows.every(
      (a) =>
        typeof a?.label === "string" &&
        known.some((k) => k?.label === a.label) &&
        count(a.available, r.available) &&
        a.available > 0 &&
        count(a.retained, a.available) &&
        a.retained > 0,
    ) ||
    !(["available", "retained"] as const).every((field) => {
      const sum = rows.reduce((s, a) => s + a[field], 0);
      return partial ? sum <= r[field] - (known.length - rows.length) : sum === r[field];
    })
  )
    return <p role="alert">El reparto adaptativo no coincide con las tomas anteriores.</p>;
  return (
    <div data-testid="nn-allocation">
      <p>La validación de la revisión base orientó el reparto de las tomas anteriores.</p>
      {partial && (
        <p>
          El desglose muestra {rows.length} de {known.length} señas anteriores.
        </p>
      )}
      <ul>
        {[...rows]
          .sort((a, b) => b.retained - a.retained)
          .map((a) => (
            <li key={a.label}>
              <b>{a.label}</b>
              <span>
                {a.retained} de {a.available}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

export function ReplaySummary({ m }: { m: Metrics }) {
  const r = m.replay;
  if (!r) return null;
  if (
    !count(r.limit, 64) ||
    !r.limit ||
    !count(r.available, m.train) ||
    !count(r.retained, r.available) ||
    !r.retained ||
    !count(r.added, m.train) ||
    !r.added ||
    r.available + r.added !== m.train ||
    r.used !== r.retained + r.added ||
    !/^[0-9a-f]{64}$/.test(r.selection_sha256)
  )
    return <p role="alert">Recuento de memoria inválido. Revisa el informe del entrenamiento.</p>;
  return (
    <section className="nn-memory" data-testid="nn-replay">
      <h3>
        {r.policy === "adaptive/v1" ? "Memoria adaptativa" : "Memoria representativa"} · {r.used} de {m.train}{" "}
        tomas
      </h3>
      <p>
        Se usaron {r.retained} de {r.available} tomas anteriores. Tomas nuevas incluidas · {r.added}.
        Presupuesto por seña · {r.limit}.
      </p>
      <meter min={0} max={m.train} value={r.used} aria-label="Tomas de entrenamiento utilizadas" />
      <p>
        {r.used === m.train
          ? "Todas las tomas caben en el límite elegido."
          : pct((m.train - r.used) / m.train) + " menos tomas por época frente al conjunto completo."}
      </p>
      <AllocationTable r={r} m={m} />
    </section>
  );
}

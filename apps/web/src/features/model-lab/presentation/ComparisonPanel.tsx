import { pct, validComparison, type Metrics } from "../domain/neural";
import { BasicReport } from "../TrainingRequests";
function Change({ value }: { value: number }) {
  const delta = (value * 100).toLocaleString("es-BO", {
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  });
  return (
    <strong className={value < 0 ? "nn-drop" : ""}>
      {value !== 0 && Math.abs(value) < 0.00005 ? (value < 0 ? "−<0,01" : "+<0,01") : delta} pp
    </strong>
  );
}

export function ComparisonPanel({ m, revision }: { m: Metrics; revision: number }) {
  const c = m.comparison;
  if (!c || !validComparison(c, m) || !Number.isSafeInteger(m.parent_revision))
    return <p role="alert">Comparación incompleta. No se puede descartar una regresión.</p>;
  const acc = c.after.accuracy - c.before.accuracy;
  const f1 = c.after.macro_f1 - c.before.macro_f1;
  const drops = c.classes.filter((r) => r.after < r.before).length;
  const regressed = c.regressed || c.regressions.length > 0 || acc < 0 || f1 < 0 || drops > 0;
  return (
    <section className="nn-compare" data-testid="nn-comparison">
      <h3>
        Comparación · r{m.parent_revision} → r{revision}
      </h3>
      <p>
        Ambas revisiones se evaluaron con las mismas {c.samples} muestras de señas conocidas. El cambio se
        mide en puntos porcentuales (pp).
      </p>
      {regressed ? (
        <p className="nn-flag" role="alert" data-testid="nn-regression">
          <b>Regresión detectada.</b> {acc < 0 && "Bajó la exactitud. "}
          {f1 < 0 && "Bajó el F1 macro. "}
          {drops > 0 && "Señas con menos aciertos: " + drops + ". "}Revisa el resultado antes de usarlo.
        </p>
      ) : (
        <p className="nn-clear">Sin regresiones en las muestras comparadas.</p>
      )}
      <BasicReport rows={c.classes.map((r) => ({ ...r, common: r.n }))} />
      <table aria-label="Cambios en las señas conocidas">
        <thead>
          <tr>
            <th scope="col">Métrica</th>
            <th scope="col">Base</th>
            <th scope="col">Nueva</th>
            <th scope="col">Cambio</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Exactitud</th>
            <td>{pct(c.before.accuracy)}</td>
            <td>{pct(c.after.accuracy)}</td>
            <td>
              <Change value={acc} />
            </td>
          </tr>
          <tr>
            <th scope="row">F1 macro</th>
            <td>{pct(c.before.macro_f1)}</td>
            <td>{pct(c.after.macro_f1)}</td>
            <td>
              <Change value={f1} />
            </td>
          </tr>
        </tbody>
        <tbody>
          <tr>
            <th scope="rowgroup" colSpan={4}>
              Aciertos por seña
            </th>
          </tr>
          {[...c.classes]
            .sort((a, b) => (a.after - a.before) / a.n - (b.after - b.before) / b.n)
            .map((r) => (
              <tr key={r.label} className={r.after < r.before ? "nn-drop" : ""}>
                <th scope="row">{r.label}</th>
                <td>
                  {r.before}/{r.n}
                </td>
                <td>
                  {r.after}/{r.n}
                </td>
                <td>
                  <Change value={(r.after - r.before) / r.n} />
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      {c.new_classes.length > 0 && (
        <table data-testid="nn-new-classes">
          <caption>Señas nuevas · sin referencia previa</caption>
          <thead>
            <tr>
              <th scope="col">Seña</th>
              <th scope="col">Aciertos</th>
              <th scope="col">Exactitud</th>
            </tr>
          </thead>
          <tbody>
            {c.new_classes.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td>
                  {r.correct}/{r.n}
                </td>
                <td>{pct(r.correct / r.n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

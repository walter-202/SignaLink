import { useState } from "react";
import { Search, SlidersHorizontal, X, RotateCcw } from "lucide-react";
import { day, statuses, type Filters } from "../domain/activity";
import type { Branch } from "../types";

type Props = {
  filters: Filters;
  branches: Branch[];
  change: (values: Partial<Filters>) => void;
  reset: () => void;
  invalid: boolean;
};
export function ActivityFilters({ filters: f, branches, change, reset, invalid }: Props) {
  const [expanded, toggle] = useState(false);
  const n = [f.office, f.status, f.from, f.to].filter(Boolean).length;
  const today = day.format(new Date());
  const current = f.from === today && f.to === today;
  return (
    <section className="filters-panel" aria-label="Filtros de atención">
      <div className="ops-search">
        <label className="search-control">
          <Search size={18} aria-hidden />
          <input
            aria-label="Referencia o trámite"
            type="search"
            placeholder="Buscar referencia o trámite"
            value={f.query}
            onChange={(e) => change({ query: e.target.value })}
          />
        </label>
        <button
          className="quick-today"
          aria-pressed={current}
          onClick={() => change({ from: current ? "" : today, to: current ? "" : today })}
        >
          Hoy
        </button>
        <button aria-controls="advanced" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          <SlidersHorizontal size={16} />
          Filtros{n ? " (" + n + ")" : ""}
        </button>
        {(n > 0 || f.query) && (
          <button className="reset" aria-label="Limpiar filtros" title="Limpiar filtros" onClick={reset}>
            <RotateCcw size={16} />
            <span>Limpiar</span>
          </button>
        )}
      </div>
      {n > 0 && !expanded && (
        <div className="ops-pills">
          {f.office && (
            <button onClick={() => change({ office: "" })}>
              {branches.find((b) => b.id === f.office)?.name || "Sucursal"}
              <X size={14} />
            </button>
          )}
          {f.status && (
            <button onClick={() => change({ status: "" })}>
              {statuses[f.status as keyof typeof statuses]}
              <X size={14} />
            </button>
          )}
          {(f.from || f.to) && (
            <button onClick={() => change({ from: "", to: "" })}>
              {current ? "Hoy" : (f.from || "Inicio") + " → " + (f.to || "Hoy")}
              <X size={14} />
            </button>
          )}
        </div>
      )}
      <div className="ops-fields" id="advanced" hidden={!expanded}>
        {branches.length > 1 && (
          <label>
            Sucursal
            <select
              aria-label="Sucursal"
              value={f.office}
              onChange={(e) => change({ office: e.target.value })}
            >
              <option value="">Todas las sucursales</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Estado
          <select aria-label="Estado" value={f.status} onChange={(e) => change({ status: e.target.value })}>
            <option value="">Todos</option>
            {Object.entries(statuses).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Desde
          <input
            type="date"
            aria-invalid={invalid}
            value={f.from}
            onChange={(e) => change({ from: e.target.value })}
          />
        </label>
        <label>
          Hasta
          <input
            type="date"
            aria-invalid={invalid}
            value={f.to}
            onChange={(e) => change({ to: e.target.value })}
          />
        </label>
      </div>
      {invalid && <p role="alert">La fecha inicial no puede superar la fecha final.</p>}
    </section>
  );
}

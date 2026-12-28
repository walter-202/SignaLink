import { Field, SearchField } from "@/components/ui/Field";
import { useId, useRef, useState } from "react";
import { SlidersHorizontal, X, RotateCcw } from "lucide-react";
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
  const advanced = useId(),
    dateError = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const n = [f.office, f.status, f.from, f.to].filter(Boolean).length;
  const today = day.format(new Date());
  const current = f.from === today && f.to === today;
  return (
    <section className="filters-panel" aria-label="Filtros de atención">
      <div className="ops-search">
        <SearchField
          inputRef={searchRef}
          label="Referencia o trámite"
          placeholder="Referencia o trámite"
          value={f.query}
          onChange={(query) => change({ query })}
        />
        <button
          className="quick-today"
          aria-pressed={current}
          onClick={() => change({ from: current ? "" : today, to: current ? "" : today })}
        >
          Hoy
        </button>
        <button aria-controls={advanced} aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          <SlidersHorizontal size={16} />
          Filtros{n ? " (" + n + ")" : ""}
        </button>
        {(n > 0 || f.query) && (
          <button
            className="reset"
            aria-label="Limpiar filtros"
            title="Limpiar filtros"
            onClick={() => {
              reset();
              searchRef.current?.focus();
            }}
          >
            <RotateCcw size={16} />
            <span>Limpiar</span>
          </button>
        )}
      </div>
      {n > 0 && !expanded && (
        <div className="ops-pills">
          {f.office && (
            <button title="Quitar sucursal" onClick={() => change({ office: "" })}>
              {branches.find((b) => b.id === f.office)?.name || "Sucursal"}
              <X size={14} aria-hidden />
            </button>
          )}
          {f.status && (
            <button title="Quitar estado" onClick={() => change({ status: "" })}>
              {statuses[f.status as keyof typeof statuses]}
              <X size={14} aria-hidden />
            </button>
          )}
          {(f.from || f.to) && (
            <button title="Quitar fechas" onClick={() => change({ from: "", to: "" })}>
              {current ? "Hoy" : (f.from || "Inicio") + " → " + (f.to || "Hoy")}
              <X size={14} aria-hidden />
            </button>
          )}
        </div>
      )}
      <div className="ops-fields" id={advanced} hidden={!expanded}>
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
        {(["from", "to"] as const).map((key) => (
          <Field
            key={key}
            label={key === "from" ? "Desde" : "Hasta"}
            type="date"
            aria-invalid={invalid}
            aria-describedby={invalid ? dateError : undefined}
            value={f[key]}
            onChange={(e) => change({ [key]: e.target.value })}
          />
        ))}
      </div>
      {invalid && (
        <p id={dateError} role="alert">
          La fecha inicial no puede superar la fecha final.
        </p>
      )}
    </section>
  );
}

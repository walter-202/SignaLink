"use client";

import { useRef, useState } from "react";
import { CalendarDays, RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Select, type SelectOption } from "@/components/ui/Select";
import type { HistoryDateRange, HistoryFilters as HistoryFiltersType } from "../../application/filter-history";

interface HistoryFiltersProps {
  filters: HistoryFiltersType;
  onChange: (filters: HistoryFiltersType) => void;
  onClear: () => void;
}

const statusOptions: SelectOption[] = [
  { value: "all", label: "Todos los estados" },
  { value: "active", label: "En atención" },
  { value: "completed", label: "Finalizada" },
  { value: "cancelled", label: "Cancelada" },
];

const dateOptions: SelectOption[] = [
  { value: "today", label: "Hoy" },
  { value: "7days", label: "Últimos 7 días" },
  { value: "30days", label: "Últimos 30 días" },
  { value: "all", label: "Todas las fechas" },
];

export function HistoryFilters({ filters, onChange, onClear }: HistoryFiltersProps) {
  const search = useRef<HTMLInputElement>(null);
  const [clipped, setClipped] = useState(false);
  function updateQuery(value: string) {
    // Match the RPC's Unicode code point limit, including pasted characters.
    const characters = Array.from(value);
    setClipped(characters.length > 500);
    onChange({ ...filters, query: characters.slice(0, 500).join("") });
  }
  return (
    <section className="history-filters" aria-label="Filtros del historial">
      <label className="search-field">
        <Search size={17} aria-hidden="true" />
        <span className="sr-only">Buscar por referencia, trámite o conversación</span>
        <input
          type="search"
          ref={search}
          enterKeyHint="search"
          autoComplete="off"
          aria-describedby="history-search-hint"
          value={filters.query}
          onChange={(event) => updateQuery(event.currentTarget.value)}
          placeholder="Buscar por ID, trámite o palabras clave…"
        />
      </label>
      <div className="filter-select-wrap">
        <label className="field-label" htmlFor="history-status">Estado</label>
        <Select
          id="history-status"
          label="Filtrar por estado"
          value={filters.status}
          options={statusOptions}
          onValueChange={(status) => onChange({ ...filters, status: status as HistoryFiltersType["status"] })}
        />
      </div>
      <div className="filter-select-wrap">
        <label className="field-label" htmlFor="history-date"><CalendarDays size={13} aria-hidden="true" /> Fecha</label>
        <Select
          id="history-date"
          label="Filtrar por fecha"
          value={filters.dateRange}
          options={dateOptions}
          onValueChange={(dateRange) => onChange({ ...filters, dateRange: dateRange as HistoryDateRange })}
        />
      </div>
      <Button className="clear-filters-button" size="icon" variant="ghost" onClick={() => { setClipped(false); onClear(); search.current?.focus(); }} aria-label="Limpiar filtros" title="Limpiar filtros">
        <RotateCcw size={16} aria-hidden="true" />
      </Button>
      <span id="history-search-hint" role="status" className={clipped && filters.query ? "help-text" : "sr-only"}
        style={{ gridColumn: "1 / -1" }}>
        {clipped && filters.query ? "Solo se buscarán los primeros 500 caracteres." : "Máximo 500 caracteres."}
      </span>
    </section>
  );
}

"use client";
import { useRef, useState, type ReactNode } from "react";
import { ArrowUp, ArrowDown, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Feedback } from "./Feedback";
import "./controls.css";

type Column<T> = {
  id: string;
  title: string;
  render: (row: T) => ReactNode;
  value: (row: T) => number | string;
};
type Sort = { column: string; descending: boolean };
type Props<T> = {
  caption: string;
  columns: Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  empty: string;
  initialSort: Sort;
};
const compare = new Intl.Collator("es-BO", { numeric: true, sensitivity: "base" });
const size = 10;
export function DataTable<T>({ caption, columns, rows, rowKey, empty, initialSort }: Props<T>) {
  const table = useRef<HTMLTableElement>(null);
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState(0);
  const column = columns.find((c) => c.id === sort.column) ?? columns[0];
  if (!rows.length) return <Feedback kind="empty">{empty}</Feedback>;
  const ordered = rows
    .map((row) => ({ row, value: column.value(row) }))
    .sort(({ value: a }, { value: b }) => {
      const delta =
        typeof a === "number" && typeof b === "number" ? a - b : compare.compare(String(a), String(b));
      return sort.descending ? -delta : delta;
    });
  const pages = Math.ceil(rows.length / size);
  const current = Math.min(page, pages - 1),
    first = current * size,
    last = Math.min(first + size, rows.length);
  function navigate(page: number) {
    setPage(page);
    table.current?.focus({ preventScroll: true });
    table.current?.scrollIntoView({ block: "start" });
  }
  function change(column: string, descending: boolean) {
    setSort({ column, descending });
    setPage(0);
  }
  return (
    <div className="ds-grid">
      <div className="ds-sort">
        <label>
          Ordenar por
          <select value={column.id} onChange={(e) => change(e.target.value, false)}>
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => change(column.id, !sort.descending)}>
          {sort.descending ? <ArrowDown size={16} aria-hidden /> : <ArrowUp size={16} aria-hidden />}
          {sort.descending ? "Descendente" : "Ascendente"}
        </button>
      </div>
      <table ref={table} tabIndex={-1} role="table" aria-label={caption}>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((c) => {
              const active = column.id === c.id;
              const Arrow = active ? (sort.descending ? ArrowDown : ArrowUp) : ArrowUpDown;
              return (
                <th
                  key={c.id}
                  role="columnheader"
                  scope="col"
                  aria-label={c.title}
                  aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}
                >
                  <button type="button" onClick={() => change(c.id, active && !sort.descending)}>
                    {c.title}
                    <Arrow size={15} aria-hidden />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {ordered.slice(first, last).map(({ row }) => (
            <tr key={rowKey(row)} role="row">
              {columns.map((c) => (
                <td role="cell" key={c.id}>
                  <span aria-hidden className="ds-key">
                    {c.title}
                  </span>
                  <div>{c.render(row)}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ds-pagination">
        <span role="status">
          {first + 1}–{last} de {rows.length} · {column.title}{" "}
          {sort.descending ? "descendente" : "ascendente"}
        </span>
        {pages > 1 && (
          <div role="group" aria-label={"Paginación de " + caption}>
            <button
              type="button"
              aria-label="Anterior"
              disabled={!current}
              onClick={() => navigate(current - 1)}
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <span>
              {current + 1} / {pages}
            </span>
            <button
              type="button"
              aria-label="Siguiente"
              disabled={current + 1 === pages}
              onClick={() => navigate(current + 1)}
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

import { useState, type ReactNode } from "react";
import { RefreshCw, Inbox, CheckCircle2 } from "lucide-react";
import { useEnterprise } from "../context";
import "../operations.css";
export function OfficeHeader({
  title,
  hint,
  refreshable = true,
}: {
  title: string;
  hint: string;
  refreshable?: boolean;
}) {
  const { busy, refresh, notice } = useEnterprise();
  return (
    <header className="office-heading">
      <div>
        <h1>{title}</h1>
        <p>{hint}</p>
      </div>
      <span role="status" className="office-result">
        {notice && (
          <>
            <CheckCircle2 size={16} aria-hidden />
            {notice}
          </>
        )}
      </span>
      {refreshable && (
        <button
          className="refresh"
          onClick={() => void refresh()}
          aria-busy={busy}
          disabled={busy}
          aria-label="Actualizar"
          title="Actualizar"
        >
          <RefreshCw size={16} aria-hidden />
          <span>Actualizar</span>
        </button>
      )}
    </header>
  );
}
export function List<T>({
  rows,
  render,
  empty,
}: {
  rows: T[];
  render: (row: T) => ReactNode;
  empty: string;
}) {
  const [offset, setOffset] = useState(0);
  if (!rows.length)
    return (
      <p className="ops-empty" role="status">
        <Inbox size={22} aria-hidden />
        {empty}
      </p>
    );
  const first = Math.min(offset, Math.floor((rows.length - 1) / 10) * 10);
  return (
    <>
      <ul className="ops-list">{rows.slice(first, first + 10).map(render)}</ul>
      {rows.length > 10 && (
        <div className="ops-row">
          <button disabled={!first} onClick={() => setOffset(first - 10)}>
            Anterior
          </button>
          <span aria-live="polite">
            {first + 1}–{Math.min(first + 10, rows.length)} de {rows.length}
          </span>
          <button disabled={first + 10 >= rows.length} onClick={() => setOffset(first + 10)}>
            Siguiente
          </button>
        </div>
      )}
    </>
  );
}

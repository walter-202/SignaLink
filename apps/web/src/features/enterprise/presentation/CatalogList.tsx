import { SearchField } from "@/components/ui/Field";
import { Feedback } from "@/components/ui/Feedback";
import { useRef, useState } from "react";
import { Pencil, ExternalLink } from "lucide-react";
import { titles, roles, keyOf, titleOf, validUrl, type Tab } from "../domain/catalog";
import type { Editor } from "../application/useCatalogEditor";
import { normalize } from "../domain/activity";
import type { Snapshot } from "../types";
export function CatalogList({ tab, data, editor }: { tab: Tab; data: Snapshot; editor: Editor }) {
  const { items, editable, open, hasBranch, busy } = editor;
  const [query, search] = useState("");
  const [state, setState] = useState("all");
  const inputRef = useRef<HTMLInputElement>(null);
  const term = normalize(query);
  const clear = () => {
    search("");
    inputRef.current?.focus();
    setState("all");
  };
  const branchName = (id?: string | null) => data.branches.find((b) => b.id === id)?.name ?? "Sin sucursal";
  const matches = items.filter(
    (row) =>
      (editable || row.active) &&
      (state === "all" || row.active === (state === "active")) &&
      normalize(
        [
          titleOf(row),
          row.requirements,
          row.role && roles[row.role],
          row.branchId && branchName(row.branchId),
        ].join(" "),
      ).includes(term),
  );

  return (
    <>
      <div className="em-search">
        <SearchField
          inputRef={inputRef}
          label={"Buscar en " + titles[tab]}
          placeholder={"Buscar en " + titles[tab].toLowerCase()}
          value={query}
          onChange={search}
        />
        {editable && (
          <select
            aria-label="Filtrar registros por estado"
            value={state}
            onChange={(e) => setState(e.target.value)}
          >
            <option value="all">Todos los estados</option>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
          </select>
        )}
        {(query || state !== "all") && <button onClick={clear}>Limpiar</button>}
        <span role="status">
          {matches.length} {matches.length === 1 ? "registro" : "registros"}
        </span>
      </div>
      {!matches.length && (
        <Feedback kind="empty">
          {query || state !== "all"
            ? "No hay coincidencias. Prueba con otro texto."
            : "Sin registros disponibles."}
        </Feedback>
      )}
      <ul>
        {matches.map((row) => (
          <li className={row.role ? "em-person" : undefined} key={keyOf(row)}>
            {row.role && (
              <span className="initials" aria-hidden>
                {titleOf(row)
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join("")
                  .toUpperCase()}
              </span>
            )}
            <div className="em-detail">
              <strong>{titleOf(row)}</strong>
              {row.requirements && <p>{row.requirements}</p>}
              {row.url && validUrl(row.url) && (
                <a href={row.url} target="_blank" rel="noopener noreferrer">
                  Abrir recurso <ExternalLink size={14} aria-hidden />
                </a>
              )}
              {hasBranch && (
                <p>
                  {row.role && roles[row.role] + " · "}
                  {branchName(row.branchId)}
                </p>
              )}
            </div>
            {editable && (
              <>
                <span className={row.active ? "em-active" : "em-inactive"}>
                  {row.active ? "Activo" : "Inactivo"}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={"Editar " + titleOf(row)}
                  onClick={(e) => open(row, e.currentTarget)}
                >
                  <Pencil size={14} aria-hidden />
                  Editar
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

"use client";

import { useState } from "react";
import { LSB_EXPRESSIONS } from "@/features/lsb-catalog/domain/lsb-catalog";
import {
  DACTYLOLOGY_CATALOG,
  DACTYLOLOGY_SOURCE_NOTE,
  type DactylologyEntry,
} from "@/features/lsb-catalog/domain/dactylology-catalog";
import { normalizeSpanish } from "@/features/lsb-catalog/application/normalize-spanish";
import { resolveAnimationClip } from "@/features/lsb-catalog/application/resolve-animation";

type CatalogKind = "greeting" | "letter" | "number";

export interface AvatarCatalogSelection {
  id: string;
  label: string;
  clipId: string | null;
  kind: CatalogKind;
  availableInBundledModel: boolean;
  readiness: DactylologyEntry["readiness"] | "unavailable";
}

function dactylologySelection(entry: DactylologyEntry): AvatarCatalogSelection {
  return {
    id: entry.id,
    label: entry.label,
    clipId: entry.clipId,
    kind: entry.kind,
    availableInBundledModel: entry.readiness === "provisional",
    readiness: entry.readiness,
  };
}

const GREETINGS: readonly AvatarCatalogSelection[] = LSB_EXPRESSIONS.map((item) => ({
  id: `greeting:${item.id}`,
  label: item.spanish,
  clipId: item.animationClipId,
  kind: "greeting",
  availableInBundledModel: item.animationStatus === "provisional",
  readiness: item.animationStatus === "provisional" ? "provisional" : "unavailable",
}));

const DACTYLOLOGY = DACTYLOLOGY_CATALOG.map(dactylologySelection);
const STATIC_LETTER_COUNT = DACTYLOLOGY_CATALOG.filter(
  (item) => item.kind === "letter" && item.readiness === "provisional",
).length;
const MOVING_LETTER_COUNT = DACTYLOLOGY_CATALOG.filter(
  (item) => item.kind === "letter" && item.readiness === "movement-pending",
).length;

function getAvailability(
  item: AvatarCatalogSelection,
  clips: readonly string[] | null,
  bundledModelKnown: boolean,
): { available: boolean; label: string; pending: boolean } {
  if (item.readiness === "movement-pending") {
    return { available: false, label: "Movimiento pendiente", pending: true };
  }
  if (item.readiness === "reference-pending") {
    return { available: false, label: "Referencia pendiente", pending: true };
  }
  if (!item.clipId) return { available: false, label: "Sin clip", pending: false };

  if (clips !== null) {
    const available = Boolean(resolveAnimationClip(clips, item.clipId));
    return {
      available,
      label: available ? "Provisional" : "Sin clip",
      pending: false,
    };
  }

  if (!bundledModelKnown) {
    return { available: false, label: "Verificar modelo", pending: true };
  }
  return item.availableInBundledModel
    ? { available: true, label: "Provisional", pending: false }
    : { available: false, label: "Sin clip", pending: false };
}

export function AvatarClipCatalog({
  clips,
  selectedClipId,
  selectedItemId,
  onSelect,
  studyOnly = false,
  bundledModelKnown,
}: {
  studyOnly?: boolean;
  clips: readonly string[] | null;
  selectedClipId: string | null;
  selectedItemId?: string | null;
  onSelect: (selection: AvatarCatalogSelection) => void;
  bundledModelKnown: boolean;
}) {
  const [category, setCategory] = useState<CatalogKind>(studyOnly ? "letter" : "greeting");
  const [query, setQuery] = useState("");
  const items = category === "greeting"
    ? GREETINGS
    : DACTYLOLOGY.filter((item) => item.kind === category);
  const filtered = items.filter((item) =>
    normalizeSpanish(item.label).includes(normalizeSpanish(query)),
  );
  const isSymbolGrid = category !== "greeting";
  const categoryOptions: { id: CatalogKind; label: string }[] = studyOnly
    ? [{ id: "letter", label: "Abecedario" }, { id: "number", label: "Números" }]
    : [
        { id: "greeting", label: "Saludos" },
        { id: "letter", label: "Abecedario" },
        { id: "number", label: "Números" },
      ];

  return (
    <aside className="avatar-clip-catalog" aria-label="Catálogo de clips 3D">
      <div className="avatar-clip-catalog-heading">
        <h3>Catálogo de señas</h3>
        <p>
          {category === "letter"
            ? `${STATIC_LETTER_COUNT} posturas visuales · ${MOVING_LETTER_COUNT} trayectorias pendientes`
            : category === "number"
              ? "10 números · clips pendientes de referencia"
              : "Elige una expresión para revisar su clip asociado."}
        </p>
      </div>
      <div className="avatar-catalog-tabs" role="group" aria-label="Categoría del catálogo">
        {categoryOptions.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={category === option.id}
            onClick={() => { setCategory(option.id); setQuery(""); }}
          >
            {option.label}
          </button>
        ))}
      </div>
      <label htmlFor="avatar-catalog-search">
        {category === "number" ? "Buscar número" : category === "letter" ? "Buscar letra" : "Buscar expresión"}
      </label>
      <input
        id="avatar-catalog-search"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
        placeholder={category === "number" ? "Ej. 1, 2, 10" : category === "letter" ? "Ej. A, CH, Ñ" : "Ej. Hola, Gracias"}
        autoComplete="off"
      />
      {category === "letter" ? (
        <p className="avatar-catalog-warning">
          {DACTYLOLOGY_SOURCE_NOTE} Las letras con trayectoria siguen pendientes.
        </p>
      ) : category === "number" ? (
        <p className="avatar-catalog-warning">
          La lámina muestra del 1 al 10; sus posturas esperan una referencia legible antes de animarse.
        </p>
      ) : (
        <p className="avatar-catalog-warning">
          Los clips disponibles son provisionales y requieren revisión LSB.
        </p>
      )}
      <div
        className={`avatar-catalog-list${isSymbolGrid ? " avatar-catalog-list--symbols" : ""}`}
        aria-label={category === "greeting" ? "Saludos documentados" : category === "letter" ? "Letras dactilológicas" : "Números dactilológicos"}
      >
        {filtered.length ? filtered.map((item) => {
          const availability = getAvailability(item, clips, bundledModelKnown);
          const selected = item.id === selectedItemId ||
            Boolean(item.clipId && item.clipId === selectedClipId);
          const disabled = item.readiness === "movement-pending" ||
            item.readiness === "reference-pending";
          return (
            <button
              key={item.id}
              type="button"
              aria-label={`${item.kind === "greeting" ? item.label : `${item.kind === "letter" ? "Letra" : "Número"} ${item.label}`}; ${availability.label}`}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onSelect(item)}
            >
              <span>
                <strong>{item.label}</strong>
                {item.kind === "greeting" ? <small>Saludo documentado</small> : null}
              </span>
              <span
                className={
                  `avatar-catalog-badge${availability.available ? " avatar-catalog-badge--available" : ""}${availability.pending ? " avatar-catalog-badge--pending" : ""}`
                }
              >
                {availability.label}
              </span>
            </button>
          );
        }) : <p className="avatar-catalog-empty">No hay resultados para esta búsqueda.</p>}
      </div>
    </aside>
  );
}

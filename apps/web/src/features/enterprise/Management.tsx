"use client";
import { useState, useEffect } from "react";
import {
  Plus,
  Building2,
  MapPin,
  Network,
  PanelsTopLeft,
  Users,
  Tablet,
  Files,
  MessageSquareText,
  Link2,
  Palette,
  ShieldCheck,
  LifeBuoy,
  ScanLine,
} from "lucide-react";
import { useEnterprise } from "./context";
import type { Snapshot } from "./types";
import { views, titles, type Tab, type Section } from "./domain/catalog";
import { useCatalogEditor } from "./application/useCatalogEditor";
import { CatalogList } from "./presentation/CatalogList";
import { CatalogForm } from "./presentation/CatalogForm";
import { OfficeHeader } from "./presentation/OfficeUI";
import "./management.css";
const icons = {
  organizacion: Building2,
  sucursales: MapPin,
  departamentos: Network,
  ventanillas: PanelsTopLeft,
  usuarios: Users,
  dispositivos: Tablet,
  tramites: Files,
  frases: MessageSquareText,
  recursos: Link2,
  identidad: Palette,
  privacidad: ShieldCheck,
  apoyo: LifeBuoy,
  canales: ScanLine,
};
export default function Management({ section }: { section: Section }) {
  const { data } = useEnterprise();
  const [hash, setHash] = useState("");
  useEffect(() => {
    const update = () => setHash(window.location.hash.slice(1));
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  if (!data) return null;
  if (data.role !== "admin" && section !== "catalogos")
    return <p role="alert">Se requiere acceso de administración.</p>;
  const view = views[section];
  const tabs: readonly Tab[] = view.tabs;
  const tab = tabs.find((t) => t === hash) ?? tabs[0];
  return (
    <section className="em" aria-label={view.title}>
      <OfficeHeader title={view.title} hint={view.hint} refreshable={false} />
      <nav aria-label={"Secciones de " + view.title}>
        {tabs.map((t) => {
          const Icon = icons[t];
          return (
            <a
              key={t}
              href={"#" + t}
              aria-current={tab === t ? "page" : undefined}
              onClick={(e) => {
                if (
                  tab !== t &&
                  document.querySelector(".em [data-edited]") &&
                  !confirm("¿Descartar los cambios sin guardar?")
                )
                  e.preventDefault();
              }}
            >
              <Icon size={17} aria-hidden />
              {titles[t]}
            </a>
          );
        })}
      </nav>
      <Panel key={[data.organization.id, data.revision, tab].join("/")} data={data} tab={tab} />
    </section>
  );
}

function Panel({ data, tab }: { data: Snapshot; tab: Tab }) {
  const editor = useCatalogEditor(data, tab);
  const { list, draft, prefix, editable, open, busy } = editor;
  return (
    <article className="em-card">
      <div className="em-head">
        <h2>{draft ? (prefix ? "Editar registro" : list?.[1]) : titles[tab]}</h2>
        {list && !draft && editable && (
          <button
            type="button"
            className="em-primary"
            disabled={busy}
            onClick={(e) => open({ active: true }, e.currentTarget)}
          >
            <Plus size={17} aria-hidden />
            {list[1]}
          </button>
        )}
      </div>

      {list && !draft ? (
        <CatalogList {...{ tab, data, editor }} />
      ) : (
        <CatalogForm {...{ tab, data, editor }} />
      )}
    </article>
  );
}

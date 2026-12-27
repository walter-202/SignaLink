import { useState, useRef, useEffect, type FormEvent } from "react";
import { useEnterprise } from "../context";
import type { Catalog, Role, Settings, Snapshot } from "../types";
import {
  editSettings,
  upsert,
  lists,
  keyOf,
  titleOf,
  validUrl,
  type Tab,
  type List,
  type Entry,
} from "../domain/catalog";
export function useCatalogEditor(data: Snapshot, tab: Tab) {
  const { busy, save } = useEnterprise();
  const org = data.organization,
    settings = org.settings;
  const editable = data.role === "admin";
  const list = tab in lists ? lists[tab as List] : undefined;
  const source = list?.[0];
  const items: readonly Entry[] =
    source === "members"
      ? data.members
      : source === "branches"
        ? data.branches
        : source === "devices"
          ? (settings.devices ?? [])
          : source
            ? data.catalog[source]
            : [];
  const [draft, setDraft] = useState<Entry | null>(null);

  const [dirty, edit] = useState(false);
  const [error, report] = useState("");
  const [role, selectRole] = useState<Role>("agent");
  const form = useRef<HTMLFormElement>(null);
  const trigger = useRef<string>("");
  const prefix = keyOf(draft ?? { active: true });
  const hasBranch = tab === "ventanillas" || tab === "dispositivos" || tab === "usuarios";
  useEffect(() => {
    if (draft) form.current?.querySelector<HTMLElement>("input:not([readonly]),textarea,select")?.focus();
  }, [draft]);
  useEffect(() => {
    if (!dirty || busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, dirty]);
  function open(row: Entry, button: HTMLButtonElement) {
    trigger.current = button.getAttribute("aria-label") ?? "";
    selectRole(row.role ?? "agent");
    setDraft(row);
    report("");
  }
  function close() {
    if (dirty && !confirm("¿Descartar los cambios sin guardar?")) return;
    setDraft(null);
    report("");
    edit(false);
    requestAnimationFrame(() =>
      Array.from(document.querySelectorAll<HTMLButtonElement>(".em-card button"))
        .find((b) => (b.getAttribute("aria-label") ?? "") === trigger.current)
        ?.focus(),
    );
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !editable) return;
    report("");
    const fd = new FormData(event.currentTarget);
    const field = (name: string) => String(fd.get(name) ?? "").trim();
    const active = draft?.userId === data.userId || fd.has("active");
    const name = field("name");
    const branchId = field("branchId") || null;
    const update = (next: Settings) => save("settings", { name: org.name, kind: org.kind, settings: next });
    async function write() {
      if (fd.has("name") && !name) return report("Completa el nombre sin dejarlo en blanco.");
      if (tab === "organizacion") return save("settings", { name, kind: field("kind"), settings });
      const url = field("url");
      if (url && !validUrl(url)) return report("Usa un enlace HTTPS válido, sin espacios ni credenciales.");
      const changed = editSettings(tab, settings, field);
      if (changed) return update(changed);
      if (!draft || !source) return;
      if (!prefix && source !== "members" && source !== "branches" && items.length >= 200)
        return report("Se alcanzó el límite de 200 registros. Revisa los ya existentes.");
      if (tab === "frases" && !field("text")) return report("Completa la frase.");
      if (
        source !== "members" &&
        items.some(
          (x) =>
            keyOf(x) !== prefix &&
            titleOf(x).trim().toLocaleLowerCase() === (name || field("text")).toLocaleLowerCase(),
        )
      )
        return report("Ya existe un registro con ese nombre o contenido. Revisa también los inactivos.");
      if (
        prefix &&
        draft.active &&
        !active &&
        !confirm("¿Desactivar «" + titleOf(draft) + "»? Quedará fuera de las opciones disponibles.")
      )
        return;
      if (source === "branches") return save("branch", { ...(prefix ? { id: prefix } : {}), name, active });
      if (source === "members") {
        const userId = field("userId").toLowerCase();
        if (!prefix && items.some((x) => x.userId === userId))
          return report("Esta cuenta ya está vinculada. Edita su registro.");
        if (
          role === "admin" &&
          draft.role !== "admin" &&
          !confirm("¿Conceder a esta cuenta administración de toda la institución?")
        )
          return;
        return save("member", { userId, name, role, branchId, active });
      }
      const id = prefix || crypto.randomUUID();
      if (source === "devices")
        return update({
          ...settings,
          devices: upsert(settings.devices ?? [], { id, name, branchId: branchId!, active }),
        });
      const catalog: Catalog = { ...data.catalog };
      switch (source) {
        case "procedures":
          catalog.procedures = upsert(catalog.procedures, {
            id,
            name,
            requirements: field("requirements"),
            active,
          });
          break;
        case "resources":
          catalog.resources = upsert(catalog.resources, { id, name, url, active });
          break;
        case "phrases":
          catalog.phrases = upsert(catalog.phrases, { id, text: field("text"), active });
          break;
        case "departments":
          catalog.departments = upsert(catalog.departments, { id, name, active });
          break;
        case "desks":
          catalog.desks = upsert(catalog.desks, { id, name, active, branchId: branchId! });
          break;
      }
      return save("catalog", { catalog });
    }
    if (await write()) {
      edit(false);
      setDraft(null);
    }
  }

  return {
    org,
    settings,
    list,
    items,
    editable,
    draft,
    role,
    selectRole,
    dirty,
    edit,
    error,
    report,
    form,
    hasBranch,
    prefix,
    open,
    close,
    submit,
    busy,
  };
}
export type Editor = ReturnType<typeof useCatalogEditor>;

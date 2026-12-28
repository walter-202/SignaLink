import { Field, TextAreaField } from "@/components/ui/Field";
import { Feedback } from "@/components/ui/Feedback";
import { Building2, Save, ShieldCheck } from "lucide-react";
import { roles, type Tab } from "../domain/catalog";
import type { Editor } from "../application/useCatalogEditor";
import type { Role, Snapshot } from "../types";
export function CatalogForm({ data, editor, tab }: { data: Snapshot; editor: Editor; tab: Tab }) {
  const {
    draft,
    prefix,
    hasBranch,
    role,
    selectRole,
    org,
    settings,
    dirty,
    edit,
    error,
    report,
    form,
    close,
    submit,
    busy,
  } = editor;
  return (
    <form
      onSubmit={submit}
      ref={form}
      onChange={() => {
        edit(true);
        report("");
      }}
      data-edited={dirty ? "true" : undefined}
    >
      <fieldset disabled={busy} aria-busy={busy}>
        {tab === "usuarios" && (
          <>
            <p className="em-hint">
              Usa una cuenta de personal habilitada. Esta acción asigna acceso institucional sin crear
              contraseñas.
            </p>
            <Field
              label="ID de usuario"
              name="userId"
              readOnly={!!prefix}
              required
              defaultValue={draft?.userId}
              pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
              placeholder="UUID de la cuenta"
              title="Escribe el UUID completo de 36 caracteres."
            />
          </>
        )}
        {(tab === "organizacion" || (draft && tab !== "frases")) && (
          <Field
            label="Nombre"
            name="name"
            required
            maxLength={120}
            defaultValue={tab === "organizacion" ? org.name : draft?.name}
          />
        )}
        {tab === "organizacion" && (
          <>
            <label>
              Tipo de institución
              <select aria-label="Tipo de institución" name="kind" defaultValue={org.kind}>
                <option value="public">Pública</option>
                <option value="private">Privada</option>
              </select>
            </label>
            <p className="em-hint">
              <Building2 aria-hidden size={18} /> {data.branches.filter((b) => b.active).length} sucursales
              activas · {data.members.filter((m) => m.active).length} cuentas activas
            </p>
          </>
        )}
        {tab === "usuarios" && (
          <label>
            Rol
            <select
              aria-label="Rol"
              disabled={draft?.userId === data.userId}
              value={role}
              onChange={(e) => selectRole(e.target.value as Role)}
            >
              {Object.entries(roles).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {hasBranch && (
          <label>
            Sucursal
            <select
              aria-label="Sucursal"
              name="branchId"
              required={tab !== "usuarios" || role !== "auditor"}
              defaultValue={draft?.branchId ?? ""}
            >
              <option value="">
                {tab === "usuarios" && role === "auditor" ? "Sin sucursal" : "Selecciona una sucursal"}
              </option>
              {data.branches
                .filter((b) => b.active || b.id === draft?.branchId)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {b.active ? "" : " (inactiva)"}
                  </option>
                ))}
            </select>
          </label>
        )}
        {tab === "tramites" && (
          <TextAreaField
            label="Requisitos"
            name="requirements"
            rows={5}
            maxLength={1000}
            defaultValue={draft?.requirements}
          />
        )}
        {tab === "frases" && (
          <TextAreaField
            label="Frase"
            required
            name="text"
            rows={4}
            maxLength={500}
            defaultValue={draft?.text}
          />
        )}
        {tab === "recursos" && (
          <Field
            label="Enlace HTTPS"
            hint="Usa una dirección que empiece por https://"
            type="url"
            required
            name="url"
            maxLength={1000}
            defaultValue={draft?.url}
            placeholder="https://"
          />
        )}
        {tab === "identidad" && (
          <>
            <Field
              label="Color institucional"
              type="color"
              name="brand"
              defaultValue={settings.brand || "#006b68"}
            />
            <Field
              label="Logotipo HTTPS"
              type="url"
              name="url"
              maxLength={1000}
              defaultValue={settings.logoUrl}
              placeholder="https://"
            />
            <Field label="Horario de atención" name="hours" maxLength={500} defaultValue={settings.hours} />
            <Field label="Contacto" name="contact" maxLength={500} defaultValue={settings.contact} />
          </>
        )}
        {tab === "privacidad" && (
          <>
            <p className="em-hint">
              <ShieldCheck size={19} aria-hidden />
              Esta política orienta al equipo. La eliminación de datos se gestiona por separado.
            </p>
            <Field
              label="Conservación en días"
              hint="De 1 a 3650 días."
              type="number"
              min={1}
              max={3650}
              name="days"
              defaultValue={settings.retentionDays}
            />
            <TextAreaField
              label="Política de privacidad"
              rows={6}
              maxLength={2000}
              name="privacy"
              defaultValue={settings.privacy}
            />
          </>
        )}
        {tab === "canales" && (
          <>
            <label className="em-check">
              <input
                type="checkbox"
                name="recognitionEnabled"
                defaultChecked={settings.recognitionEnabled !== false}
              />
              Permitir reconocimiento por cámara
            </label>
            <p className="em-hint">
              Rige para Atención y la guía de turno al actualizar el puesto. Desactívalo para trabajar con
              texto sin usar el modelo de reconocimiento. El laboratorio tiene permisos propios.
            </p>
            <Field
              label="Portal de trámites HTTPS"
              type="url"
              name="url"
              maxLength={1000}
              defaultValue={settings.serviceUrl}
              placeholder="https://"
            />
            <p className="em-hint">
              El enlace se abre desde Inicio sin enviar el expediente. No incluyas datos personales ni claves.
            </p>
          </>
        )}
        {tab === "apoyo" && (
          <TextAreaField
            label="Protocolo para solicitar intérprete"
            name="interpreter"
            maxLength={2000}
            rows={6}
            placeholder="Indica a quién contactar, en qué horario y qué alternativa ofrecer."
            defaultValue={settings.interpreter}
          />
        )}
        {draft && (
          <label className="em-check">
            <input
              type="checkbox"
              name="active"
              disabled={draft.userId === data.userId}
              defaultChecked={draft.active}
            />
            Activo
          </label>
        )}
        {dirty && (
          <small role="status" className="em-unsaved">
            Cambios sin guardar
          </small>
        )}
        {error && <Feedback kind="error">{error}</Feedback>}
        <div className="em-actions">
          {draft && (
            <button type="button" onClick={close}>
              Cancelar
            </button>
          )}
          <button type="submit" className="em-primary" disabled={!dirty}>
            <Save aria-hidden size={16} />
            {busy ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

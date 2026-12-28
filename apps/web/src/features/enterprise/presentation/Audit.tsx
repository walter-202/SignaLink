"use client";
import { useEnterprise } from "../context";
import { useState } from "react";
import { History } from "lucide-react";
import { DataTable } from "@/components/ui/DataTable";
import { SearchField } from "@/components/ui/Field";
import { normalize, stamp } from "../domain/activity";
import { OfficeHeader } from "./OfficeUI";
const actions = new Map(
  Object.entries({
    "request.support": "Solicitud de apoyo",
    "request.interpreter": "Solicitud de intérprete",
    "request.transfer": "Derivación",
    resolve: "Solicitud resuelta",
    setup: "Alta institucional",
    member: "Cambio de personal",
    branch: "Cambio de sucursal",
    catalog: "Cambio de catálogo",
    settings: "Cambio de configuración",
  }),
);

export default function Audit() {
  const { data } = useEnterprise();
  const [query, search] = useState("");
  if (!data) return null;
  const names = new Map(data.members.map((m) => [m.userId, m.name]));
  const term = normalize(query);
  const events = data.events
    .map((event, index) => ({
      ...event,
      index,
      title: actions.get(event.action) ?? event.action,
      person: names.get(event.actor) ?? "Cuenta " + event.actor.slice(0, 8),
    }))
    .filter((e) => !term || normalize(e.title + " " + e.person).includes(term));
  return (
    <div className="ops">
      <OfficeHeader title="Auditoría" hint="Últimos 100 eventos autorizados, en hora de Bolivia." />
      <section>
        <div className="ops-row">
          <h2>
            <History size={18} aria-hidden />
            Actividad administrativa
          </h2>
          <span className="ds-total" role="status">
            {events.length} de {data.events.length} eventos
          </span>
        </div>
        <SearchField
          label="Buscar en auditoría"
          placeholder="Acción o responsable"
          value={query}
          onChange={search}
        />
        <DataTable
          key={term}
          caption="Actividad administrativa"
          rows={events}
          empty={
            term ? "Sin coincidencias. Prueba otra acción o responsable." : "Aún no se registraron cambios."
          }
          rowKey={(e) => e.at + e.index}
          initialSort={{ column: "date", descending: true }}
          columns={[
            {
              id: "action",
              title: "Acción",
              value: (e) => e.title,
              render: (e) => <strong>{e.title}</strong>,
            },
            { id: "person", title: "Responsable", value: (e) => e.person, render: (e) => e.person },
            {
              id: "date",
              title: "Fecha y hora",
              value: (e) => Date.parse(e.at),
              render: (e) => <time dateTime={e.at}>{stamp(e.at)}</time>,
            },
          ]}
        />
      </section>
    </div>
  );
}

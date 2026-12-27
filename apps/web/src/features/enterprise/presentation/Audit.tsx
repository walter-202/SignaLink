"use client";
import { useEnterprise } from "../context";
import { stamp } from "../domain/activity";
import { List, OfficeHeader } from "./OfficeUI";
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
  if (!data) return null;
  const names = new Map(data.members.map((m) => [m.userId, m.name]));
  return (
    <div className="ops">
      <OfficeHeader title="Auditoría" hint="Últimos 100 eventos autorizados, en hora de Bolivia." />
      <section>
        <h2>Actividad administrativa</h2>

        <List
          rows={data.events}
          empty="Aún no se registraron cambios."
          render={(e) => (
            <li key={e.at + e.actor + e.action}>
              <div>
                <strong>{actions.get(e.action) ?? e.action}</strong>
                <small>{names.get(e.actor) ?? "Cuenta " + e.actor.slice(0, 8)}</small>
              </div>
              <span>{stamp(e.at)}</span>
            </li>
          )}
        />
      </section>
    </div>
  );
}

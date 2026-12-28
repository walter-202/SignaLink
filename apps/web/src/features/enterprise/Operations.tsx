"use client";
import { DataTable } from "@/components/ui/DataTable";
import Link from "next/link";
import { Download, ListChecks, Clock3 } from "lucide-react";
import { useEnterprise } from "./context";
import { useActivity } from "./application/useActivity";
import { offices, stamp, statuses } from "./domain/activity";
import { exportReport } from "./infrastructure/exportReport";
import { OfficeHeader, List } from "./presentation/OfficeUI";
import { HomeActions, Metrics, OfficeDetails, Ranking } from "./presentation/ActivityCards";
import { ActivityFilters } from "./presentation/ActivityFilters";
import type { Snapshot } from "./types";
const pages = {
  inicio: ["Inicio", "Resumen del puesto y actividad reciente."],
  seguimiento: ["Seguimiento", "Localiza una atención por referencia o trámite."],
  supervision: ["Supervisión", "Consulta la carga de trabajo por funcionario."],
  reportes: ["Reportes", "Analiza la actividad y descarga los resultados filtrados."],
};
type Section = keyof typeof pages;
export default function Operations({ section }: { section: Section }) {
  const { data } = useEnterprise();
  return data && <Summary data={data} key={section} section={section} />;
}
function Summary({ section, data }: { section: Section; data: Snapshot }) {
  const { result, filters, change, reset } = useActivity(data.cases, section === "supervision");
  const { rows, workloads, invalid } = result;
  const [title, hint] = pages[section];
  const home = section === "inicio";
  const scope = offices(data);
  const staff = new Map(data.members.map((m) => [m.userId, m.name]));
  const employee = (id: string) => staff.get(id) ?? "Cuenta " + id.slice(0, 8);
  const pending = data.requests.filter((r) => r.status === "open").length;
  return (
    <div className="ops">
      <OfficeHeader title={title} hint={hint} />
      {home ? (
        <HomeActions data={data} pending={pending} />
      ) : (
        <ActivityFilters {...{ filters, change, reset, invalid }} branches={data.branches} />
      )}
      {!invalid && (
        <>
          <Metrics result={result} />
          {(home || section === "reportes") && (
            <div className="ops-split">
              <Ranking result={result} />
              {home ? (
                <OfficeDetails data={data} />
              ) : (
                <section className="ops-download">
                  <h2>
                    <Download size={18} />
                    Informe de actividad
                  </h2>
                  <p>
                    {rows.length === 1
                      ? "1 atención seleccionada"
                      : rows.length + " atenciones seleccionadas"}{" "}
                    · Sin conversaciones ni notas.
                  </p>
                  <button
                    disabled={!rows.length}
                    className="ops-primary"
                    onClick={() => exportReport(rows, scope)}
                  >
                    <Download size={16} />
                    Exportar CSV
                  </button>
                </section>
              )}
            </div>
          )}
          {section === "supervision" && (
            <section>
              <div className="ops-row">
                <h2>Actividad por funcionario</h2>
                <Link href="/solicitudes">Solicitudes abiertas · {pending}</Link>
              </div>
              <p>
                Personal con atenciones en el periodo filtrado. La actividad no indica conexión en tiempo
                real.
              </p>
              <List
                key={JSON.stringify(filters)}
                rows={[...workloads].sort((a, b) => b[1].active - a[1].active || b[1].total - a[1].total)}
                empty="No hay actividad con estos filtros."
                render={([id, counts]) => (
                  <li key={id}>
                    <strong>{employee(id)}</strong>
                    <div className="ops-row">
                      Total · {counts.total}{" "}
                      <span className="ops-tag ops-active">En curso · {counts.active}</span>
                    </div>
                  </li>
                )}
              />
            </section>
          )}
          <section>
            <h2>
              <ListChecks size={18} />
              {home ? "Últimas atenciones" : "Detalle del periodo"}
            </h2>
            <DataTable
              key={JSON.stringify(filters)}
              caption={home ? "Últimas atenciones" : "Detalle del periodo"}
              rows={home ? rows.slice(0, 5) : rows}
              empty={
                home
                  ? "Aún no hay atenciones en tu alcance."
                  : "Sin resultados. Revisa las fechas o limpia los filtros."
              }
              rowKey={(c) => c.id}
              initialSort={{ column: "date", descending: true }}
              columns={[
                {
                  id: "procedure",
                  title: "Trámite",
                  value: (c) => c.procedure,
                  render: (c) => (
                    <>
                      <strong>{c.procedure}</strong>
                      <small>{c.reference}</small>
                    </>
                  ),
                },
                {
                  id: "branch",
                  title: "Sucursal",
                  value: (c) => scope(c.branchId),
                  render: (c) => scope(c.branchId),
                },
                ...(section === "supervision"
                  ? [
                      {
                        id: "staff",
                        title: "Funcionario",
                        value: (c: Snapshot["cases"][number]) => employee(c.ownerId),
                        render: (c: Snapshot["cases"][number]) => employee(c.ownerId),
                      },
                    ]
                  : []),
                {
                  id: "date",
                  title: "Inicio",
                  value: (c) => Date.parse(c.startedAt),
                  render: (c) => <time dateTime={c.startedAt}>{stamp(c.startedAt)}</time>,
                },
                {
                  id: "status",
                  title: "Estado",
                  value: (c) => statuses[c.status],
                  render: (c) => <span className={"ops-tag ops-" + c.status}>{statuses[c.status]}</span>,
                },
              ]}
            />
          </section>

          <small className="ops-limit">
            <Clock3 size={14} />
            Hasta 500 atenciones recientes en hora de Bolivia. El promedio incluye solo las finalizadas.
          </small>
        </>
      )}
    </div>
  );
}

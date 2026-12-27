"use client";
import { useState } from "react";
import Link from "next/link";
import { Send, ShieldCheck, ArrowRightLeft } from "lucide-react";
import type { Snapshot, ServiceRequest } from "../types";
import { useEnterprise } from "../context";
import { stamp, offices } from "../domain/activity";
import { OfficeHeader, List } from "./OfficeUI";
const kinds = { support: "Apoyo", interpreter: "Intérprete", transfer: "Derivación" };

export default function RequestsPage() {
  const { data } = useEnterprise();
  return (
    data && (
      <div className="ops">
        <OfficeHeader
          title="Solicitudes y derivaciones"
          hint="Coordina el apoyo entre sucursales y revisa los avisos pendientes."
        />
        <Requests data={data} />
      </div>
    )
  );
}
function Requests({ data }: { data: Snapshot }) {
  const { save, busy } = useEnterprise();
  const [filter, setFilter] = useState("open");
  const [choice, setChoice] = useState("");
  const [kind, setKind] = useState<ServiceRequest["kind"]>("support");
  const [target, setTarget] = useState("");
  const [confirm, setConfirm] = useState("");
  const branch = offices(data);
  const mine = data.cases.filter(
    (c) => c.status === "active" && c.ownerId === data.userId && c.branchId === data.branchId,
  );
  const selected = mine.find((c) => c.id === choice) || mine[0];
  const destinations = data.branches.filter((b) => b.active && b.id !== selected?.branchId);
  const to = kind === "transfer" ? destinations.find((b) => b.id === target)?.id : selected?.branchId;
  const duplicate = data.requests.some(
    (r) => r.status === "open" && r.kind === kind && r.caseId === selected?.id,
  );
  const canCreate = data.role === "admin" || data.role === "agent";
  const rows = data.requests.filter((r) => r.status === filter);
  const refs = new Map(data.cases.map((c) => [c.id, c.reference]));
  return (
    <>
      {canCreate && (
        <section>
          <h2>
            <ArrowRightLeft aria-hidden size={18} />
            Nueva solicitud
          </h2>
          {!selected ? (
            <p>
              Necesitas una atención propia en curso. <Link href="/atender">Ir a Atención</Link>
            </p>
          ) : (
            <form
              className="ops-fields notice-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  !busy &&
                  !duplicate &&
                  to &&
                  (await save("request", { caseId: selected.id, kind, branchId: to }))
                ) {
                  setFilter("open");
                  setTarget("");
                  setKind("support");
                }
              }}
            >
              {mine.length === 1 ? (
                <div className="case-detail">
                  <small>Atención en curso · {selected.reference}</small>
                  <strong>{selected.procedure}</strong>
                </div>
              ) : (
                <label>
                  Atención
                  <select
                    aria-label="Atención"
                    value={selected.id}
                    onChange={(e) => {
                      setChoice(e.target.value);
                      setTarget("");
                    }}
                  >
                    {mine.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.reference} · {c.procedure}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Tipo de apoyo
                <select value={kind} onChange={(e) => setKind(e.target.value as ServiceRequest["kind"])}>
                  {Object.entries(kinds).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {kind === "transfer" && (
                <label>
                  Sucursal de destino
                  <select required value={to || ""} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">
                      {destinations.length ? "Elige una sucursal" : "Sin otras sucursales activas"}
                    </option>
                    {destinations.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button className="ops-primary" disabled={busy || !to || duplicate}>
                <Send aria-hidden size={16} />
                Enviar solicitud
              </button>
            </form>
          )}
          {selected && (
            <div className="ops-advice" role="status">
              <ShieldCheck aria-hidden size={19} />
              <p>
                {duplicate
                  ? "Esta solicitud ya está abierta."
                  : kind === "transfer"
                    ? "Se envía un aviso a la otra sucursal. La conversación y las notas siguen siendo privadas."
                    : "Se avisará a la supervisión de " +
                      branch(selected.branchId) +
                      ". La gestión del apoyo se coordina por separado."}
              </p>
            </div>
          )}
          {kind === "interpreter" && (
            <p>
              {data.organization.settings.interpreter || "Consulta la disponibilidad con tu institución."}
            </p>
          )}
        </section>
      )}
      <section>
        <div className="ops-row">
          <h2>Bandeja · {rows.length}</h2>
          <label>
            Estado
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setConfirm("");
              }}
            >
              <option value="open">Abiertas</option>
              <option value="resolved">Resueltas</option>
            </select>
          </label>
        </div>
        <List
          key={filter}
          rows={rows}
          empty="No hay solicitudes en este estado."
          render={(r) => (
            <li key={r.id}>
              <div>
                <strong>
                  {kinds[r.kind]} · {refs.get(r.caseId) ?? "Solicitud " + r.id.slice(0, 8)}
                </strong>
                <small>
                  Destino · {branch(r.branchId)} · {stamp(r.createdAt)}
                </small>
              </div>
              {r.status === "open" &&
                (data.role === "admin" || (data.role === "supervisor" && r.branchId === data.branchId)) &&
                (confirm === r.id ? (
                  <div className="ops-row">
                    <button disabled={busy} onClick={() => setConfirm("")}>
                      Cancelar
                    </button>
                    <button
                      className="ops-primary"
                      disabled={busy}
                      onClick={async () => {
                        if (await save("resolve", { id: r.id })) setConfirm("");
                      }}
                    >
                      Confirmar resolución
                    </button>
                  </div>
                ) : (
                  <button disabled={busy} onClick={() => setConfirm(r.id)}>
                    Marcar resuelta
                  </button>
                ))}
            </li>
          )}
        />
        <small>Hasta 200 solicitudes dentro de tu alcance. Se priorizan las abiertas.</small>
      </section>
    </>
  );
}

"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, Download, RefreshCw } from "lucide-react";
import { useEnterprise } from "./context";
import type { Snapshot, CaseSummary, ServiceRequest } from "./types";
import "./operations.css";

const titles = {
  inicio: "Inicio", supervision: "Supervisión", seguimiento: "Seguimiento",
  solicitudes: "Solicitudes y derivaciones", reportes: "Reportes", auditoria: "Auditoría",
};
type Section = keyof typeof titles;
const statuses = { active: "En curso", completed: "Finalizada", cancelled: "Cancelada" };
const kinds = { support: "Apoyo", interpreter: "Intérprete", transfer: "Derivación" };
const actions = new Map(Object.entries({
  "request.support": "Solicitud de apoyo", "request.interpreter": "Solicitud de intérprete",
  "request.transfer": "Derivación", resolve: "Solicitud resuelta", setup: "Alta institucional",
  member: "Cambio de personal", branch: "Cambio de sucursal", catalog: "Cambio de catálogo",
  settings: "Cambio de configuración",
}));
const zone = "America/La_Paz";
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
const time = new Intl.DateTimeFormat("es-BO", { timeZone: zone, dateStyle: "short", timeStyle: "short" });
const stamp = (value: string) => time.format(new Date(value));
const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function duration(row: CaseSummary) {
  if (row.status !== "completed" || !row.finishedAt) return null;
  const ms = Date.parse(row.finishedAt) - Date.parse(row.startedAt);
  return Number.isFinite(ms) && ms >= 0 ? ms / 60000 : null;
}

// Quote every field and prevent user-entered labels from becoming spreadsheet formulas.
function download(rows: string[][]) {
  const field = (s: string) => {
    const safe = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(s) || /^[\t\n\r]/.test(s) ? "'" + s : s;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const text = rows.map(row => row.map(field).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
  a.download = "SignaLink-atenciones-" + day.format(new Date()) + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function List<T>({ rows, render, empty }: { rows: T[]; render: (row: T) => ReactNode; empty: string }) {
  const [offset, setOffset] = useState(0);
  if (!rows.length) return <p className="ops-empty">{empty}</p>;
  const first = Math.min(offset, Math.floor((rows.length - 1) / 10) * 10);
  return <>
    <ul className="ops-list">{rows.slice(first, first + 10).map(render)}</ul>
    {rows.length > 10 && <div className="ops-row">
      <button disabled={!first} onClick={() => setOffset(first - 10)}>Anterior</button>
      <span aria-live="polite">{first + 1}–{Math.min(first + 10, rows.length)} de {rows.length}</span>
      <button disabled={first + 10 >= rows.length} onClick={() => setOffset(first + 10)}>Siguiente</button>
    </div>}
  </>;
}

function offices(data: Snapshot) {
  const branches = new Map(data.branches.map(b => [b.id, b.name]));
  return (id: string) => branches.get(id) ?? "Sucursal fuera de alcance";
}

function Requests({ data }: { data: Snapshot }) {
  const { save, busy } = useEnterprise();
  const [filter, setFilter] = useState("open");
  const [choice, setChoice] = useState("");
  const [kind, setKind] = useState<ServiceRequest["kind"]>("support");
  const [target, setTarget] = useState("");
  const [confirm, setConfirm] = useState("");
  const branch = offices(data);
  const mine = data.cases.filter(c => c.status === "active" && c.ownerId === data.userId && c.branchId === data.branchId);
  const selected = mine.find(c => c.id === choice) || mine[0];
  const destinations = data.branches.filter(b => b.active && b.id !== selected?.branchId);
  const to = kind === "transfer" ? destinations.find(b => b.id === target)?.id : selected?.branchId;
  const duplicate = data.requests.some(r => r.status === "open" && r.kind === kind && r.caseId === selected?.id);
  const canCreate = data.role === "admin" || data.role === "agent";
  const rows = data.requests.filter(r => r.status === filter);
  const refs = new Map(data.cases.map(c => [c.id, c.reference]));
  return <>
    {canCreate && <section>
      <h2>Nueva solicitud</h2>
      {!selected ? <p>Necesitas una atención propia en curso. <Link href="/atender">Ir a Atención</Link></p> :
        <form className="ops-fields" onSubmit={async e => {
          e.preventDefault();
          if (!busy && !duplicate && to && await save("request", { caseId: selected.id, kind, branchId: to })) {
            setFilter("open"); setTarget(""); setKind("support");
          }
        }}>
          <label>Atención<select value={selected.id} onChange={e => { setChoice(e.target.value); setTarget(""); }}>
            {mine.map(c => <option key={c.id} value={c.id}>{c.reference} · {c.procedure}</option>)}
          </select></label>
          <label>Tipo de apoyo<select value={kind} onChange={e => setKind(e.target.value as ServiceRequest["kind"])}>
            {Object.entries(kinds).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select></label>
          {kind === "transfer" && <label>Sucursal de destino<select required value={to || ""} onChange={e => setTarget(e.target.value)}>
            <option value="">{destinations.length ? "Elige una sucursal" : "Sin otras sucursales activas"}</option>
            {destinations.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select></label>}
          <button className="ops-primary" disabled={busy || !to || duplicate}>Enviar solicitud</button>
        </form>}
      {selected && <p>{duplicate ? "Esta solicitud ya está abierta." : kind === "transfer"
        ? "Se envía un aviso a la otra sucursal. La conversación y las notas siguen siendo privadas."
        : "Se avisará a la supervisión de " + branch(selected.branchId) + ". La gestión del apoyo se coordina por separado."}</p>}
      {kind === "interpreter" && <p>{data.organization.settings.interpreter || "Consulta la disponibilidad con tu institución."}</p>}
    </section>}
    <section>
      <div className="ops-row"><h2>Bandeja · {rows.length}</h2>
        <label>Estado<select value={filter} onChange={e => {setFilter(e.target.value); setConfirm("");}}>
          <option value="open">Abiertas</option><option value="resolved">Resueltas</option>
        </select></label>
      </div>
      <List key={filter} rows={rows} empty="No hay solicitudes en este estado." render={r =>
        <li key={r.id}>
          <div><strong>{kinds[r.kind]} · {refs.get(r.caseId) ?? "Solicitud " + r.id.slice(0, 8)}</strong>
            <small>Destino · {branch(r.branchId)} · {stamp(r.createdAt)}</small>
          </div>
          {r.status === "open" && (data.role === "admin" || (data.role === "supervisor" && r.branchId === data.branchId)) &&
            (confirm === r.id ? <div className="ops-row">
              <button disabled={busy} onClick={() => setConfirm("")}>Cancelar</button>
              <button className="ops-primary" disabled={busy} onClick={async () => {
                if (await save("resolve", { id: r.id })) setConfirm("");
              }}>Confirmar resolución</button>
            </div> : <button disabled={busy} onClick={() => setConfirm(r.id)}>Marcar resuelta</button>)}
        </li>} />
      <small>Hasta 200 solicitudes dentro de tu alcance. Se priorizan las abiertas.</small>
    </section>
  </>;
}

function Summary({ data, section }: { data: Snapshot; section: Section }) {
  const [query, setQuery] = useState("");
  const [office, setOffice] = useState("");
  const [status, setStatus] = useState(section === "supervision" ? "active" : "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const home = section === "inicio";
  const report = section === "reportes";
  const scope = offices(data);
  const invalid = !!(from && to && from > to);
  const term = normalize(query);
  const rows = data.cases.filter(c => {
    const date = day.format(new Date(c.startedAt));
    return (!office || c.branchId === office) && (!status || c.status === status) &&
      (!from || date >= from) && (!to || date <= to) &&
      normalize(c.reference + " " + c.procedure).includes(term);
  });
  const completed = rows.filter(c => c.status === "completed");
  const minutes = completed.map(duration).filter((value): value is number => value !== null);
  const mean = minutes.length ? (minutes.reduce((a, b) => a + b, 0) / minutes.length).toFixed(1) + " min" : "—";
  const active = rows.filter(c => c.status === "active").length;
  const counts = new Map<string, number>();
  for (const c of rows) counts.set(c.procedure, (counts.get(c.procedure) ?? 0) + 1);
  const top = [...counts].sort((a,b) => b[1] - a[1]).slice(0, 5);
  const settings = data.organization.settings;
  const pending = data.requests.filter(r => r.status === "open").length;
  const staff = new Map(data.members.map(member => [member.userId, member.name]));
  const workloads = new Map<string, { total: number; active: number }>();
  if (section === "supervision") {
    for (const row of rows) {
      const entry = workloads.get(row.ownerId) ?? { total: 0, active: 0 };
      entry.total++;
      if (row.status === "active") entry.active++;
      workloads.set(row.ownerId, entry);
    }
  }
  function exportCsv() {
    download([
      ["Referencia","Sucursal","Trámite","Estado","Inicio ISO","Cierre ISO","Minutos finalizados"],
      ...rows.map(c => [c.reference, scope(c.branchId), c.procedure, statuses[c.status], c.startedAt, c.finishedAt ?? "", duration(c)?.toFixed(2) ?? ""]),
    ]);
  }
  return <>
    {home ? <div className="ops-row">
      <div className="ops-row">
        {(data.role === "agent" || data.role === "admin") && <Link className="ops-primary" href="/atender">Ir a Atención <ArrowUpRight size={17}/></Link>}
        <Link href="/solicitudes">Solicitudes abiertas · {pending}</Link>
        {data.role !== "agent" && <Link href="/reportes">Ver reportes</Link>}
      </div>
    </div> : <section>
      <div className="ops-fields">
        <label>Referencia o trámite<input type="search" value={query} placeholder="Buscar…" onChange={e => setQuery(e.target.value)}/></label>
        {data.branches.length > 1 && <label>Sucursal<select value={office} onChange={e => setOffice(e.target.value)}>
          <option value="">Todas las autorizadas</option>
          {data.branches.map(b => <option value={b.id} key={b.id}>{b.name}</option>)}
        </select></label>}
        <label>Estado<select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Todos</option>
          {Object.entries(statuses).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select></label>
        <label>Desde<input type="date" value={from} onChange={e => setFrom(e.target.value)}/></label>
        <label>Hasta<input type="date" value={to} onChange={e => setTo(e.target.value)}/></label>
        <button onClick={() => {setQuery(""); setOffice(""); setStatus(""); setFrom(""); setTo("");}}>Limpiar filtros</button>
      </div>
      {invalid && <p role="alert">La fecha inicial debe ser anterior o igual a la final.</p>}
    </section>}
    {!invalid && <>
      <div className="ops-metrics" aria-live="polite">
        {[["Atenciones", rows.length], ["En curso", active], ["Finalizadas", completed.length], ["Duración media", mean]]
          .map(([name, value]) => <div key={name}><span>{name}</span><strong>{value}</strong></div>)}
      </div>
      <small>Hasta 500 atenciones recientes en tu alcance. Fechas de inicio en hora de Bolivia. El promedio considera solo atenciones finalizadas.</small>
      {(home || report) && <div className="ops-split">
        <section>
          <h2>Trámites más frecuentes</h2>
          {top.length ? top.map(([name,n]) => <div key={name}>
            <div className="ops-row"><span>{name}</span><strong>{n}</strong></div>
            <div className="ops-bar" aria-hidden="true"><i style={{width: n * 100 / rows.length + "%"}}/></div>
          </div>) : <p>Los trámites aparecerán cuando haya atenciones para mostrar.</p>}
        </section>
        {home ? <section>
          <h2>Información del puesto</h2>
          {data.branchId && <b>{scope(data.branchId)}</b>}
          {settings.serviceUrl&&<a href={settings.serviceUrl} target="_blank" rel="noopener noreferrer">Abrir portal de trámites ↗</a>}
          {settings.privacy&&<details><summary>Privacidad</summary><p>{settings.privacy}</p>{settings.retentionDays&&<p>Conservación declarada · {settings.retentionDays} días</p>}</details>}
          <div>Horario · {settings.hours || "Por definir"}</div>
          <div>Contacto · {settings.contact || "Consulta al responsable de tu sucursal."}</div>
          <div>Intérprete · {settings.interpreter || "Verifica el protocolo con supervisión."}</div>
        </section> : <section>
          <h2>Informe de actividad</h2>
          <p>Incluye las {rows.length} atenciones filtradas, sin conversaciones ni notas. Conserva el archivo en un equipo autorizado.</p>
          <button className="ops-primary" disabled={!rows.length} onClick={exportCsv}><Download size={16}/> Exportar CSV</button>
        </section>}
      </div>}
      {section === "supervision" && <section>
        <div className="ops-row"><h2>Actividad por funcionario</h2><Link href="/solicitudes">Solicitudes abiertas · {pending}</Link></div>
        <p>Personal con atenciones en el periodo filtrado. La actividad no indica conexión en tiempo real.</p>
        <List key={JSON.stringify([office,status,from,to,term])} rows={[...workloads].sort((a,b) => b[1].active - a[1].active || b[1].total - a[1].total)}
          empty="No hay actividad con estos filtros." render={([id,counts]) => <li key={id}>
            <strong>{staff.get(id) ?? "Cuenta " + id.slice(0,8)}</strong>
            <div className="ops-row">Total · {counts.total} <span className="ops-tag ops-active">En curso · {counts.active}</span></div>
          </li>} />
      </section>}
      <section>
        <h2>{home ? "Últimas atenciones" : "Detalle del periodo"}</h2>
        <List key={JSON.stringify([office,status,from,to,term])} rows={home ? rows.slice(0,5) : rows}
          empty={home ? "Aún no hay atenciones en tu alcance." : "Sin resultados. Revisa las fechas o limpia los filtros."}
          render={c => <li key={c.id}>
            <div><strong>{c.reference} · {c.procedure}</strong><small>{scope(c.branchId)} · {stamp(c.startedAt)}</small></div>
            {section === "supervision" && <span>{staff.get(c.ownerId) ?? "Cuenta " + c.ownerId.slice(0,8)}</span>}
            <span className={"ops-tag ops-" + c.status}>{statuses[c.status]}</span>
          </li>}/>
      </section>
    </>}
  </>;
}

export default function Operations({ section }: { section: Section }) {
  const { data, busy, refresh } = useEnterprise();
  if (!data) return null;
  const names = new Map(data.members.map(m => [m.userId, m.name]));
  return <div className="ops">
    <header className="ops-row">
      <div><p className="eyebrow">{data.organization.name}</p><h1>{titles[section]}</h1></div>
      <button disabled={busy} onClick={() => void refresh()}><RefreshCw size={16}/> Actualizar</button>
    </header>
    {section === "solicitudes" ? <Requests data={data}/> : section === "auditoria" ?
      <section>
        <h2>Actividad administrativa</h2>
        <p>Últimos 100 eventos autorizados, en hora de Bolivia.</p>
        <List rows={data.events} empty="Aún no se registraron cambios." render={e => <li key={e.at + e.actor + e.action}>
          <div><strong>{actions.get(e.action) ?? e.action}</strong><small>{names.get(e.actor) ?? "Cuenta " + e.actor.slice(0,8)}</small></div>
          <span>{stamp(e.at)}</span></li>}/>
      </section> : <Summary key={section} data={data} section={section}/>}
  </div>;
}

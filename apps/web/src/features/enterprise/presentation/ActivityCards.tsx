import Link from "next/link";
import {
  ArrowUpRight,
  ArrowRight,
  Inbox,
  ChartNoAxesColumn,
  Timer,
  CheckCircle2,
  MessagesSquare,
  Clock3,
  MapPin,
  Phone,
  ExternalLink,
  Hand,
  LifeBuoy,
} from "lucide-react";
import { offices, type Activity } from "../domain/activity";
import type { Snapshot } from "../types";

export function Metrics({ result }: { result: Activity }) {
  const { rows, active, completed, mean } = result;
  const metrics = [
    { name: "Atenciones", value: rows.length, Icon: MessagesSquare },
    { name: "En curso", value: active, Icon: Timer },
    { name: "Finalizadas", value: completed, Icon: CheckCircle2 },
    { name: "Duración media", value: mean, Icon: Clock3 },
  ];
  return (
    <div className="ops-metrics" aria-live="polite">
      {metrics.map(({ name, value, Icon }) => (
        <div key={name}>
          <span className="stat-icon">
            <Icon size={19} aria-hidden />
          </span>
          <span>{name}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
export function Ranking({ result }: { result: Activity }) {
  return (
    <section>
      <h2>
        <ChartNoAxesColumn size={19} />
        Trámites más frecuentes
      </h2>
      {result.top.length ? (
        result.top.map(([name, n]) => (
          <div key={name}>
            <div className="ops-row">
              <span>{name}</span>
              <strong>
                {n} · {Math.round((n * 100) / result.rows.length)} %
              </strong>
            </div>
            <div className="ops-bar">
              <i style={{ width: (n * 100) / result.rows.length + "%" }} />
            </div>
          </div>
        ))
      ) : (
        <p className="ops-empty">
          <Inbox aria-hidden />
          Aún no hay trámites en esta selección.
        </p>
      )}
    </section>
  );
}
export function HomeActions({ data, pending }: { data: Snapshot; pending: number }) {
  const serve = data.role === "agent" || data.role === "admin";
  return (
    <div className="office-launch">
      <div>
        <span className="office-symbol">
          <Hand aria-hidden size={24} />
        </span>
        <div>
          <strong>{serve ? "Atención en ventanilla" : "Coordinación del equipo"}</strong>
          <p>
            {serve
              ? "Elige el canal de comunicación junto a la persona."
              : "Consulta las solicitudes y el estado de los trámites."}
          </p>
        </div>
      </div>
      <div>
        {serve && (
          <Link className="ops-primary" href="/atender">
            Ir a Atención <ArrowUpRight size={18} />
          </Link>
        )}
        <Link href="/solicitudes">Solicitudes abiertas · {pending}</Link>
        {data.role !== "agent" && (
          <Link href="/reportes">
            Ver reportes <ArrowRight size={16} />
          </Link>
        )}
      </div>
    </div>
  );
}
export function OfficeDetails({ data }: { data: Snapshot }) {
  const s = data.organization.settings;
  return (
    <section className="office-details">
      <h2>
        <MapPin size={18} />
        {data.branchId ? offices(data)(data.branchId) : "Información del puesto"}
      </h2>
      <div>
        <Clock3 size={16} />
        {s.hours || "Horario por definir"}
      </div>
      <div>
        <Phone size={16} />
        {s.contact || "Consulta al responsable de tu sucursal."}
      </div>
      <div>
        <LifeBuoy size={16} />
        Intérprete · {s.interpreter || "Coordina con supervisión."}
      </div>
      {s.serviceUrl && (
        <a href={s.serviceUrl} target="_blank" rel="noopener noreferrer">
          Abrir portal de trámites <ExternalLink size={15} />
        </a>
      )}
      {(s.privacy || s.retentionDays) && (
        <details>
          <summary>Privacidad</summary>
          <p>{s.privacy}</p>
          {s.retentionDays && <p>Conservación declarada · {s.retentionDays} días</p>}
        </details>
      )}
    </section>
  );
}

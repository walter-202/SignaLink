import type { CaseSummary, Snapshot } from "../types";
export const statuses = { active: "En curso", completed: "Finalizada", cancelled: "Cancelada" };

const zone = "America/La_Paz";
export const day = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
const time = new Intl.DateTimeFormat("es-BO", { timeZone: zone, dateStyle: "short", timeStyle: "short" });
export const stamp = (value: string) => time.format(new Date(value));
export const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

export function duration(row: CaseSummary) {
  if (row.status !== "completed" || !row.finishedAt) return null;
  const ms = Date.parse(row.finishedAt) - Date.parse(row.startedAt);
  return Number.isFinite(ms) && ms >= 0 ? ms / 60000 : null;
}

export function offices(data: Snapshot) {
  const branches = new Map(data.branches.map((b) => [b.id, b.name]));
  return (id: string) => branches.get(id) ?? "Sucursal fuera de alcance";
}

export type Filters = { query: string; office: string; status: string; from: string; to: string };
export const allCases: Filters = { query: "", office: "", status: "", from: "", to: "" };
export function indexCases(cases: CaseSummary[]) {
  return cases.map((row) => ({
    row,
    date: day.format(new Date(row.startedAt)),
    text: normalize(row.reference + " " + row.procedure),
  }));
}
export function summarize(index: ReturnType<typeof indexCases>, filters: Filters) {
  const { query, from, to, status, office } = filters,
    term = normalize(query);
  const invalid = !!(from && to && from > to);
  const counts = new Map<string, number>();
  const workloads = new Map<string, { active: number; total: number }>();
  const rows: CaseSummary[] = [];
  let active = 0,
    completed = 0,
    minutes = 0,
    timed = 0;
  for (const { row, date, text } of index) {
    if (
      (office && row.branchId !== office) ||
      (status && row.status !== status) ||
      (from && date < from) ||
      (to && date > to) ||
      !text.includes(term)
    )
      continue;
    rows.push(row);
    const open = Number(row.status === "active");
    active += open;
    completed += Number(row.status === "completed");
    const elapsed = duration(row);
    if (elapsed !== null) {
      minutes += elapsed;
      timed++;
    }
    counts.set(row.procedure, (counts.get(row.procedure) ?? 0) + 1);
    const staff = workloads.get(row.ownerId) ?? { active: 0, total: 0 };
    staff.active += open;
    staff.total++;
    workloads.set(row.ownerId, staff);
  }
  const mean = timed ? (minutes / timed).toLocaleString("es-BO", { maximumFractionDigits: 1 }) + " min" : "—";
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { rows, active, completed, mean, top, workloads, invalid };
}
export type Activity = ReturnType<typeof summarize>;

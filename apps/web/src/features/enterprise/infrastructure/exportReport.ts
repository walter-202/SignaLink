import type { CaseSummary } from "../types";
import { day, duration, statuses } from "../domain/activity";
// Quote every field and prevent user-entered labels from becoming spreadsheet formulas.
export function csv(rows: string[][]) {
  const field = (s: string) => {
    const safe = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(s) || /^[\t\n\r]/.test(s) ? "'" + s : s;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const text = rows.map((row) => row.map(field).join(",")).join("\r\n");
  return "\uFEFF" + text;
}
export function exportReport(rows: CaseSummary[], scope: (id: string) => string) {
  const text = csv([
    ["Referencia", "Sucursal", "Trámite", "Estado", "Inicio ISO", "Cierre ISO", "Minutos finalizados"],
    ...rows.map((c) => [
      c.reference,
      scope(c.branchId),
      c.procedure,
      statuses[c.status],
      c.startedAt,
      c.finishedAt ?? "",
      duration(c)?.toFixed(2) ?? "",
    ]),
  ]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = "SignaLink-atenciones-" + day.format(new Date()) + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

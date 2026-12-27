// Compare the local filter + aggregate pass with the algorithm in 9dd1798.
// Does not include React, DOM work, Supabase or network time.
import assert from "node:assert/strict";
import { build } from "esbuild";
const {
  outputFiles: [file],
} = await build({
  entryPoints: ["src/features/enterprise/domain/activity.ts"],
  write: false,
  bundle: true,
  format: "esm",
});
const { allCases, indexCases, summarize, duration, normalize, day } = await import(
  "data:text/javascript;base64," + Buffer.from(file.contents).toString("base64")
);
const cases = Array.from({ length: 500 }, (_, i) => ({
  reference: "AT-" + (1000 + i),
  procedure: ["Reposición", "Turno", "Licencia", "Servicio"][i % 4],
  ownerId: String(i % 17),
  branchId: String(i % 3),
  status: i % 5 ? "completed" : "active",
  startedAt: "2026-12-27T10:00:00Z",
  finishedAt: i % 5 ? "2026-12-27T10:08:00Z" : null,
}));
const inputs = Array.from({ length: 80 }, (_, i) => ({
  ...allCases,
  query: ["", "rep", "reposicion", "t", "turno", "AT-11", "lic", "x"][i % 8],
}));
function previous(data, { query, office, status, from, to }) {
  const section = "supervision";
  const term = normalize(query);
  const rows = data.cases.filter((c) => {
    const date = day.format(new Date(c.startedAt));
    return (
      (!office || c.branchId === office) &&
      (!status || c.status === status) &&
      (!from || date >= from) &&
      (!to || date <= to) &&
      normalize(c.reference + " " + c.procedure).includes(term)
    );
  });
  const completed = rows.filter((c) => c.status === "completed");
  const minutes = completed.map(duration).filter((value) => value !== null);
  const mean = minutes.length
    ? (minutes.reduce((a, b) => a + b, 0) / minutes.length).toFixed(1) + " min"
    : "—";
  const active = rows.filter((c) => c.status === "active").length;
  const counts = new Map();
  for (const c of rows) counts.set(c.procedure, (counts.get(c.procedure) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const workloads = new Map();
  if (section === "supervision") {
    for (const row of rows) {
      const entry = workloads.get(row.ownerId) ?? { total: 0, active: 0 };
      entry.total++;
      if (row.status === "active") entry.active++;
      workloads.set(row.ownerId, entry);
    }
  }

  return [rows.length, completed.length, active, top, workloads, parseFloat(mean)];
}
const baseline = () => inputs.map((f) => previous({ cases }, f));
function current() {
  const index = indexCases(cases);
  return inputs.map((f) => {
    const { rows, completed, active, top, workloads, mean } = summarize(index, f);
    return [rows.length, completed, active, top, workloads, parseFloat(mean)];
  });
}
assert.deepEqual(current(), baseline());
function time(fn) {
  const start = performance.now();
  fn();
  return performance.now() - start;
}
const old = [],
  now = [];
for (let i = 0; i < 11; i++) {
  if (i % 2) {
    old.push(time(baseline));
    now.push(time(current));
  } else {
    now.push(time(current));
    old.push(time(baseline));
  }
}
const median = (arr) => Number(arr.sort((a, b) => a - b)[5].toFixed(2));
console.log(
  JSON.stringify({
    node: process.version,
    cases: cases.length,
    queries: inputs.length,
    runs: 11,
    oldMs: median(old),
    newMs: median(now),
  }),
);

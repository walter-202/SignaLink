// Run from apps/web with Node and esbuild. No database or application server.
import assert from "node:assert/strict";
import { build } from "esbuild";
const {
  outputFiles: [bundle],
} = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
 export * from "./src/features/enterprise/domain/activity";
 export * from "./src/features/enterprise/domain/catalog";
 export {csv} from "./src/features/enterprise/infrastructure/exportReport";
 export {canOpen} from "./src/features/enterprise/types";
 `,
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
});
const { indexCases, allCases, summarize, editSettings, upsert, csv, validUrl, canOpen } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.contents).toString("base64")
);
const base = {
  branchId: "sur",
  ownerId: "a",
  procedure: "Reposición",
  reference: "AT-01",
  status: "completed",
  startedAt: "2026-12-28T03:59:00Z",
  finishedAt: "2026-12-28T04:02:00Z",
};
const rows = indexCases([
  base,
  { ...base, branchId: "centro", status: "active", startedAt: "2026-12-28T04:00:00Z" },
  { ...base, procedure: "Otro", ownerId: "b", status: "cancelled" },
]);
const run = (patch) => summarize(rows, { ...allCases, ...patch });
assert.equal(run().mean, "3 min");
assert.equal(run().active, 1);
assert.equal(run().completed, 1);
assert.equal(run().workloads.get("a").total, 2);
assert.deepEqual(run().top, [
  ["Reposición", 2],
  ["Otro", 1],
]);
assert.equal(run({ query: " REPOSICION ", from: "2026-12-27", to: "2026-12-27" }).rows.length, 1);
assert.equal(run({ query: "at-01", office: "sur", status: "active" }).rows.length, 0);
assert.equal(run({ from: "2026-12-28" }).rows.length, 1);
assert(run({ from: "2026-12-29", to: "2026-12-28" }).invalid);
assert.equal(run({ status: "cancelled" }).mean, "—");
assert.equal(summarize(indexCases([{ ...base, finishedAt: base.startedAt }]), allCases).mean, "0 min");
assert.equal(csv([["=1", 'a"b', "a,b"]]), '\uFEFF"\'=1","a""b","a,b"');
const before = [{ id: "1", active: true }];
assert.deepEqual(upsert(before, { id: "1", active: false }), [{ id: "1", active: false }]);
assert.equal(upsert(before, { id: "2", active: true }).length, 2);
assert(before[0].active);
assert(validUrl("https://example.org/tramites"));
assert(!validUrl("http://example.org"));
const current = { serviceUrl: "https://example.org", hours: "8–16", recognitionEnabled: true };
const next = editSettings("canales", current, () => "");
assert.deepEqual(JSON.parse(JSON.stringify(next)), { hours: "8–16", recognitionEnabled: false });
assert(current.recognitionEnabled);
assert.equal(canOpen("/configuracion", "auditor"), false);
assert.equal(canOpen("/reportes", "agent"), false);
assert.equal(canOpen("/supervision", "supervisor"), true);
console.log("OK · actividad, fechas de Bolivia, CSV, configuración, roles y edición inmutable");

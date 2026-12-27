// Run from apps/web with Node and esbuild. No account or model download needed.
import assert from "node:assert/strict";
import { build } from "esbuild";
const { outputFiles } = await build({
  entryPoints: ["src/features/model-lab/training-delivery.ts"],
  write: false, platform: "node", format: "esm", bundle: true,
});
const { levels, levelIds, planDelivery, deliveryProfiles } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
);
const labels = level => levels[level].labels.filter(label => label !== " ");
const fixture = { labels: labels("general"), modelBytes: 24000, memoryBytes: 19_000_000, p95Ms: 0.2 };
const plan = (level, change = {}, device = {}, share = 100, bucket = 0) =>
  planDelivery(level, { ...fixture, ...change }, device, share, bucket);
const stopped = result => {
  assert.equal(result.eligible, false);
  assert.equal(result.level, null);
  assert.ok(result.reason);
};

assert.deepEqual(levelIds.map(level => labels(level).length), [42, 48, 54, 51, 57]);
for (const level of levelIds) {
  const exact = plan(level, {labels: labels(level).reverse()});
  assert.equal(exact.level, level);
  assert.deepEqual(exact.missing, []);
  for (const basic of labels("basic")) {
    const result = plan(level, {labels: fixture.labels.filter(l => l !== basic)});
    stopped(result);
    assert.deepEqual(result.missing, [basic]);
  }
}
const partial = { labels: [...labels("basic"), "YO", "NOMBRE"] };
assert.equal(plan("basic", partial).level, "basic");
assert.equal(plan("daily", partial).level, "basic");
assert.deepEqual(plan("daily", partial).missing, ["ES", "MI", "TRABAJO", "VIVO"]);
assert.equal(plan("places", {labels: labels("jobs")}).level, "daily");
assert.equal(plan("jobs", {labels: labels("places")}).level, "daily");
assert.equal(plan("general", {labels: labels("places")}).level, "daily");
stopped(plan("unknown"));
for (const label of ["HOLA", " ", "hola", null]) stopped(plan("basic", {labels: [...fixture.labels, label]}));
for (const props of [
  {modelBytes: 0}, {modelBytes: 1.5}, {memoryBytes: 200}, {memoryBytes: NaN},
  {p95Ms: NaN}, {p95Ms: Infinity}, {p95Ms: -1}
]) stopped(plan("basic", props));

const high = { cores: 8, memoryGiB: 8 };
for (const [device, profile] of [
  [{}, "economy"], [{cores: 8}, "economy"], [{...high, saveData: true}, "economy"],
  [{...high, memoryGiB: 2}, "economy"], [{...high, cores: 2}, "economy"],
  [{...high, cores: 4}, "standard"], [{...high, memoryGiB: 4}, "standard"], [high, "high"],
]) {
  const budget = deliveryProfiles[profile];
  const atLimit = plan("general", budget, device);
  assert.equal(atLimit.profile, profile);
  assert.equal(atLimit.level, "general");
  for (const key of ["modelBytes", "memoryBytes", "p95Ms"])
    stopped(plan("basic", {[key]: budget[key]+1}, device));
}
for (const device of [{online:false}, {wasm:false}]) stopped(plan("basic", {}, device));

for (const [share, bucket] of [[-1, 0], [101, 0], [2.5, 0], [100, 100], [100, -1], [100, NaN]])
  stopped(plan("basic", {}, {}, share, bucket));
for (let bucket = 0; bucket < 100; bucket++) {
  for (let share = 0; share <= 100; share++) {
    assert.equal(plan("basic", {}, {}, share, bucket).eligible, bucket < share);
  }
}
console.log("OK · 5 niveles, 210 pérdidas básicas, 3 presupuestos, 10 100 asignaciones, pausa y desconexión.");

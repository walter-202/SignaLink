// Run from apps/web with node qa/camera-lifecycle.mjs.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { setImmediate as tick } from "node:timers/promises";
const built = await build({
  entryPoints: ["src/features/sign-recognition/application/prepare-classifier.ts"],
  write: false,
  format: "esm",
  bundle: true,
});
const { prepareClassifier } = await import(
  "data:text/javascript;base64," + Buffer.from(built.outputFiles[0].contents).toString("base64")
);
for (const stage of ["create", "initialize", "failure", "success"]) {
  const events = [];
  const pending = Promise.withResolvers();
  const stop = prepareClassifier(
    async () => {
      if (stage === "create") await pending.promise;
      return {
        initialize: async (progress) => {
          if (stage === "initialize") await pending.promise;
          progress("init");
          if (stage === "failure") throw new Error("error");
        },
        close: () => events.push("close"),
      };
    },
    (msg) => events.push(msg),
    () => events.push("ready"),
    (err) => events.push(err.message),
  );
  await tick();
  stop();
  stop();
  pending.resolve();
  await tick();
  assert.deepEqual(
    events,
    stage === "failure"
      ? ["init", "close", "error"]
      : stage === "success"
        ? ["init", "ready", "close"]
        : ["close"],
    stage,
  );
}
console.log("OK · modelo tardío, cancelación durante initialize, fallo y cierre único");

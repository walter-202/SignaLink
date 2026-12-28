// Browser QA with real Three.js/V5, simulated identity and in-memory writes.
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { b, css } from "./desk-fixture.mjs";
const path = "/avatars/signalink_avatar_v5_refined.glb",
  glb = readFileSync("public" + path);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
assert.equal(hash(glb), "5969f25243f2d282fc7c6cf9608d4b7160f46c786ce2013aea4aa91269202a79");
const out = process.env.SIGNALINK_EVIDENCE_DIR;
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  for (const width of [1440, 390]) {
    const p = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 900 },
      isMobile: width === 390,
      hasTouch: width === 390,
      reducedMotion: "reduce",
      locale: "es-BO",
      timezoneId: "America/La_Paz",
    });
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message.slice(0, 180));
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 180));
    });
    let requests = 0;
    await p.route("**/*", (r) => {
      const url = new URL(r.request().url());
      if (url.origin !== "http://localhost") return r.abort();
      if (url.pathname === path) {
        requests++;
        return r.fulfill({ body: glb, contentType: "model/gltf-binary" });
      }
      if (url.pathname === "/atender")
        return r.fulfill({
          contentType: "text/html",
          body: '<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Atención · SignaLink</title><style>main{padding:clamp(10px,2vw,28px)}button{cursor:pointer;font-family:inherit}</style><main id="root"></main></html>',
        });
      return r.abort();
    });
    await p.goto("http://localhost/atender");
    await p.addStyleTag({ content: css });
    await p.addScriptTag({ content: b.outputFiles.find((f) => f.path.endsWith(".js")).text });
    if (process.env.AXE_PATH) await p.addScriptTag({ path: process.env.AXE_PATH });
    const button = (name) => p.getByRole("button", { name, exact: true }),
      click = (name) => button(name).click();
    const dialog = p.getByRole("dialog");
    const handBack = async () => {
      await dialog.getByRole("heading", { name: "Devuelva la pantalla al personal" }).waitFor();
      assert.ok(await dialog.locator("h2:focus").count());
      assert.equal(await dialog.locator("canvas").count(), 0);
      await click("Personal · Volver a la atención");
    };
    const shot = async (name, focus) => {
      if (focus) await focus.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name);
      if (await dialog.count()) {
        assert.ok(
          await dialog
            .first()
            .evaluate((d) => d.scrollWidth <= d.clientWidth + 1 && d.contains(document.activeElement)),
          name,
        );
      }
      if (out)
        await p.screenshot({
          path: join(out, name + "-" + width + ".jpg"),
          quality: 90,
          animations: "disabled",
        });
      console.log(width, name);
    };
    const audit = async () => {
      if (!process.env.AXE_PATH) return;
      const violations = await p.evaluate(async () =>
        (
          await window.axe.run(document.querySelector("dialog[open]"), {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
          })
        ).violations.map((v) => [v.id, v.nodes[0]?.target]),
      );
      assert.deepEqual(violations, []);
    };
    await button("Iniciar atención").waitFor();
    await shot("01");
    await click("Iniciar atención");
    await button("Elegir canal").waitFor();
    await shot("02");
    await click("Elegir canal");
    await shot("03");
    await audit();
    await dialog.getByRole("button", { name: /Escribir mi consulta/ }).click();
    const query = p.getByRole("textbox", { name: "Mi consulta", exact: true });
    await query.fill("¿Dónde puedo recoger mi tarjeta?");
    await shot("04");
    await p.keyboard.press("Escape");
    await shot("05");
    await click("Seguir escribiendo");
    await click("Mostrar al personal");
    await click("Corregir consulta");
    await query.fill("¿Qué necesito para recoger mi tarjeta?");
    await click("Mostrar al personal");
    await shot("06");
    await click("Borrar y preparar respuesta");
    const draft = p.getByLabel("Respuesta para la conversación");
    assert.equal(await p.evaluate(() => window.qa.messages.length), 0);
    await draft.fill("Hola");
    assert.equal(await button("Mostrar al ciudadano").count(), 0);
    await shot("07", draft);
    await click("Enviar respuesta");
    const show = button("Mostrar al ciudadano");
    await show.waitFor();
    await shot("08", show);
    await show.click();
    await shot("09");
    await audit();
    assert.ok(await dialog.locator("h2:focus").count());
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    await handBack();
    await show.click();
    await p.evaluate(() => {
      window.originalGL = window.WebGL2RenderingContext;
      window.WebGL2RenderingContext = undefined;
    });
    await click("Ver saludo animado");
    await dialog.getByRole("alert").waitFor();
    await shot("09b");
    await audit();
    await click("Volver con el personal");
    await handBack();
    await p.evaluate(() => {
      window.WebGL2RenderingContext = window.originalGL;
      delete window.originalGL;
    });
    await show.click();
    assert.equal(requests, 0);
    await click("Ver saludo animado");
    await button("Reproducir").waitFor({ timeout: 30000 });
    assert.equal(requests, 1);
    const canvas = dialog.locator("canvas");
    await canvas.waitFor();
    const frame = async () => hash(await canvas.screenshot());
    const rest = await frame();
    await click("Más lento");
    await click("Reproducir");
    await p.waitForTimeout(1250);
    await click("Pausar");
    await p.waitForTimeout(180);
    const paused = await frame();
    assert.notEqual(rest, paused);
    await shot("10");
    await audit();
    assert.equal(paused, await frame());
    await click("Reproducir");
    await button("Repetir").waitFor();
    await shot("11");
    await click("Repetir");
    await button("Pausar").waitFor();
    await click("Sí, entendí");
    await shot("11b");
    await audit();
    await handBack();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await p.locator("canvas").count(), 0);
    await draft.fill("Hola. Para recoger su tarjeta, presente su documento de identidad en la ventanilla 3.");
    await click("Enviar respuesta");
    await show.click();
    assert.equal(await button("Ver saludo animado").count(), 0);
    assert.ok(!(await dialog.innerText()).includes("QA-001"));
    await click("Ampliar texto");
    await shot("12");
    await audit();
    await click("Explícamelo de otra forma");
    await handBack();
    await p.locator("#response-draft:focus").waitFor();
    await shot("13", draft);
    await draft.fill("Lleve su documento de identidad a la ventanilla 3.");
    await click("Enviar respuesta");
    await show.click();
    await shot("14");
    await click("Pedir intérprete");
    await handBack();
    await p.getByText(/Aún no se envió una solicitud/).waitFor();
    await shot("15", show);
    await show.click();
    await click("Sí, entendí");
    await handBack();
    assert.equal(await p.evaluate(() => window.qa.messages.length), 3);
    await click("Finalizar atención");
    await button("Sí, finalizar").waitFor();
    await shot("16");
    await click("Sí, finalizar");
    await button("Iniciar nueva atención").waitFor();
    assert.equal(await show.count(), 0);
    assert.ok(!(await p.evaluate(() => JSON.stringify(window.qa))).includes("¿Qué necesito"));
    await shot("17", button("Iniciar nueva atención"));
    await click("Iniciar nueva atención");
    await draft.fill("Respuesta demorada");
    await click("Enviar respuesta");
    await p.waitForFunction(() => !!window.release);
    await p.evaluate(() => {
      window.switchSession();
      window.release();
    });
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(await show.count(), 0);
    assert.equal(await p.getByText("Respuesta demorada", { exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    console.log(width, "OK · carga única, movimiento, pausa estable, reinicio, privacidad y sesión");
    await p.close();
  }
} finally {
  await browser.close();
}

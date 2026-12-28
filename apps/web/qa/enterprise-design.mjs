// Isolated deterministic regression check. Run in apps/web with CHROMIUM set.
import { deflateSync, inflateSync } from "node:zlib";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const out = process.env.SIGNALINK_EVIDENCE_DIR;
if (out) mkdirSync(out, { recursive: true });
const baseline = "qa/enterprise-design.json";
const update = process.argv.includes("--update");
const reference = update ? {} : JSON.parse(readFileSync(baseline, "utf8"));
const ui = await build({
  stdin: {
    loader: "tsx",
    resolveDir: process.cwd(),
    contents: `
 import {createRoot} from "react-dom/client";
 import {useState} from "react";
 import Audit from "./src/features/enterprise/presentation/Audit";
 import {ActivityFilters} from "./src/features/enterprise/presentation/ActivityFilters";
 import {CatalogForm} from "./src/features/enterprise/presentation/CatalogForm";
 import {useActivity} from "./src/features/enterprise/application/useActivity";
 import "./src/features/enterprise/enterprise.css";
 import "./src/features/enterprise/management.css";
 function Demo(){
  const {filters,change,reset,result}=useActivity([]);
  const [dirty,edit]=useState(false);
  if(location.hash==="#form")return <div className="em">
   <h1>Trámites y contenidos</h1>
   <article className="em-card"><h2>Nuevo trámite</h2>
    <CatalogForm tab="tramites" data={{branches:[],userId:"qa"}} editor={{draft:{active:true},dirty,edit,report:()=>{},submit:e=>e.preventDefault()}}/>
   </article></div>;
  if(location.hash==="#filters")return <div className="ops"><h1>Seguimiento</h1>
    <ActivityFilters {...{filters,change,reset}} branches={[{id:"1",name:"Central"},{id:"2",name:"Sur"}]} invalid={result.invalid}/></div>;
  return <Audit/>;
 }
 createRoot(document.querySelector("main")).render(<Demo/>);
 `,
  },
  jsx: "automatic",
  bundle: true,
  write: false,
  outfile: "test.js",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "demo",
      setup(build) {
        build.onResolve({ filter: /^\.\.\/context$/ }, () => ({ path: "context", namespace: "mock" }));
        build.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: `
    const members=["María","Andrés","Lucía"].map((name,i)=>({name,userId:String(i)}));
    const events=Array.from({length:12},(_,i)=>({actor:String(i%3),action:["setup","resolve","catalog","member"][i%4],at:new Date(Date.UTC(2026,5,30-i,15,30)).toISOString()}));
    export const useEnterprise=()=>({data:{members,events},busy:false,refresh:()=>{}});
  `,
        }));
      },
    },
  ],
});
const css =
  readFileSync("src/design-system/tokens.css", "utf8") +
  readFileSync("src/app/globals.css", "utf8").replace(/^@import.*$/gm, "") +
  ui.outputFiles.find((f) => f.path.endsWith(".css")).text;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const failures = [];
try {
  for (const width of [1440, 768, 390, 320]) {
    const p = await browser.newPage({
      viewport: { width, height: width <= 390 ? 844 : 900 },
      isMobile: width <= 390,
      hasTouch: width <= 390,
      reducedMotion: "reduce",
      locale: "es-BO",
      timezoneId: "America/La_Paz",
    });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => failures.push(e.message));
    await p.route("**/*", (r) =>
      r.request().isNavigationRequest()
        ? r.fulfill({
            contentType: "text/html",
            body: '<!DOCTYPE html><html lang="es"><meta charset="utf-8"><title>SignaLink QA</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>main{padding:16px}</style><main class="ent-shell"></main></html>',
          })
        : r.abort(),
    );
    const open = async (id) => {
      await p.goto("http://localhost/" + id + "#" + id);
      await p.addStyleTag({ content: css });
      await p.addScriptTag({ content: ui.outputFiles.find((f) => f.path.endsWith(".js")).text });
      await p.locator("h1").waitFor();
      if (process.env.AXE_PATH) await p.addScriptTag({ path: process.env.AXE_PATH });
    };
    const button = (name) => p.getByRole("button", { name, exact: true });
    const shot = async (name) => {
      const key = name + "-" + width;
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), key);
      if (process.env.AXE_PATH) {
        const errors = await p.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
            })
          ).violations.map((v) => [v.id, v.nodes[0]?.target]),
        );
        if (errors.length) failures.push([key, errors]);
      }
      const png = await p.screenshot({ animations: "disabled", caret: "hide", fullPage: true });
      if (out) writeFileSync(join(out, key + ".png"), png);
      // Small RGB thumbnail, insensitive to single-pixel anti-aliasing differences.
      const { pixels, height } = await p.evaluate(async (data) => {
        const img = new Image();
        img.src = "data:image/png;base64," + data;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = 24;
        c.height = 32;
        const ctx = c.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, 24, 32);
        return {
          height: img.height,
          pixels: Array.from(ctx.getImageData(0, 0, 24, 32).data).filter((_, i) => i % 4 !== 3),
        };
      }, png.toString("base64"));
      if (update) reference[key] = { height, rgb: deflateSync(Buffer.from(pixels)).toString("base64") };
      else {
        const expected = reference[key],
          before = inflateSync(Buffer.from(expected.rgb, "base64"));
        assert.equal(before.length, pixels.length);
        const changed = pixels.filter((v, i) => Math.abs(v - before[i]) > 12).length / pixels.length;
        if (changed > 0.02 || Math.abs(height - expected.height) > 4)
          failures.push({ key, changed, height, expected: expected.height });
      }
    };
    await open("audit");
    const grid = p.getByRole("table", { name: "Actividad administrativa" });
    await grid.waitFor();
    await shot("audit");
    await button("Siguiente").click();
    assert.ok(await grid.evaluate((el) => el === document.activeElement));
    assert.equal(await grid.locator("tbody tr").count(), 2);
    if (await p.getByLabel("Ordenar por").isVisible()) {
      await p.getByLabel("Ordenar por").selectOption("person");
    } else await button("Responsable").press("Enter");
    assert.equal(await grid.locator("tbody tr").count(), 10);
    assert.ok((await grid.locator("tbody tr").first().innerText()).includes("Andrés"));
    const input = p.getByRole("searchbox");
    await input.fill("maria");
    assert.equal(await grid.locator("tbody tr").count(), 4);
    await input.fill("sin resultados");
    await p.getByText(/Sin coincidencias/).waitFor();
    await shot("empty");
    await button("Borrar búsqueda").press("Enter");
    assert.ok(await input.evaluate((el) => el === document.activeElement));
    await open("filters");
    await button("Filtros").press("Enter");
    await p.getByLabel("Desde").fill("2026-06-10");
    await p.getByLabel("Hasta").fill("2026-06-09");
    const alert = p.getByRole("alert");
    await alert.waitFor();
    for (const label of ["Desde", "Hasta"])
      assert.equal(
        await p.getByLabel(label).getAttribute("aria-describedby"),
        await alert.getAttribute("id"),
      );
    await shot("dates");
    await button("Limpiar filtros").press("Enter");
    assert.equal(await alert.count(), 0);
    assert.ok(await p.getByRole("searchbox").evaluate((el) => el === document.activeElement));
    await open("form");
    await p.getByLabel("Nombre", { exact: true }).fill("Reposición de tarjeta");
    await p.getByLabel("Requisitos", { exact: true }).fill("Cédula de identidad");
    await p.getByText("19 / 1000 caracteres").waitFor();
    assert.ok(await p.getByLabel("Activo", { exact: true }).isEnabled());
    await shot("form");
    await p.close();
    console.log(width, "OK · orden, página, búsqueda, foco, fechas y formulario");
  }
  assert.deepEqual(failures, []);
  if (update) writeFileSync(baseline, JSON.stringify(reference, null, 2) + "\n");
  console.log(
    update ? "Referencia generada" : "16 comparaciones visuales OK",
    process.env.AXE_PATH ? "con axe" : "sin axe",
  );
} finally {
  await browser.close();
}

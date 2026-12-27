// Component QA only. All reads are synthetic and the browser cannot reach a remote service.
import assert from "node:assert/strict";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname} from "node:path";
const resolve=createRequire(import.meta.url).resolve;
// Resolve one React instance for the component and its UI dependencies.
const alias=Object.fromEntries(["react","react-dom"].map(name=>[name,dirname(resolve(name))]));

const mock=`
export const useOffline=()=>false;
const data={version:3,synthetic:true,samples:Array.from({length:8},(_,i)=>({
 gloss:"AYUDA",participant:"P-00"+Math.floor(i/2),split:i<4?"train":i<6?"validation":"test",
 region:i%2?"LP":"CB",variant:i%2?"A":"B"
}))};
const model={version:3,revision:2,synthetic:true,metrics:{labels:["AYUDA","NO"],f1_by_label:[.75,.9],
 active:{policy:"validation/v1",classes:[{label:"AYUDA",confused_with:"NO"}]}}};
export function createClient(){
 return {
  from(table){
   if(!["studio_takes","studio_versions","studio_nn_jobs"].includes(table))throw Error(table);
   return {select(){return this},eq(){return this},is(){return this},order(){
    return table==="studio_versions"?{data:[{version:3},{version:2}]}:this;
   },async limit(){return {data:[model]}},async range(){return {data:[]}}};
  },
  async rpc(name,args){
   if(name!=="studio_training_summary")throw Error(name);
   return args.p_version===3?{data}:{data:null,error:true};
  }
 };
}`;
const result=await build({
 alias,external:["@mediapipe/tasks-vision","onnxruntime-web/wasm"],
 stdin:{contents:'import {createRoot} from "react-dom/client";import Lab from "./src/features/model-lab/Lab";createRoot(document.getElementById("root")).render(<Lab studioEnabled={location.pathname==="/studio"}/>);',resolveDir:process.cwd(),loader:"tsx"},
 write:false,bundle:true,outfile:"app.js",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
 plugins:[{name:"synthetic",setup(ctx){
  ctx.onResolve({filter:/^@\/(lib\/supabase\/client|components\/Pwa)$/},()=>({path:"client",namespace:"qa"}));
  ctx.onLoad({filter:/.*/,namespace:"qa"},()=>({contents:mock}));
 }}]
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
  const errors=[];
  page.setDefaultTimeout(4500);
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>route.request().url().startsWith("http://localhost/")?
   route.fulfill({contentType:"text/html",body:'<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{background:#f5f8fb;margin:0;padding:8px}</style><main id="root"></main></html>'}):route.abort());
  async function mount(path){
   await page.goto("http://localhost/"+path);
   await page.addStyleTag({content:result.outputFiles.find(f=>f.path.endsWith(".css")).text});
   await page.addScriptTag({content:result.outputFiles.find(f=>f.path.endsWith(".js")).text});
   await page.getByText("Laboratorio de señas").waitFor();
  }
  const btn=name=>page.getByRole("button",{name,exact:true});
  await mount("limited");
  assert.equal(await btn("Catálogo").count(),0);
  await btn("Plan LSB").click();
  const boxes=page.locator(".intent input");assert.equal(await boxes.count(),20);
  for(let i=0;i<5;i++)await boxes.nth(i).uncheck();
  const batch=btn("Guardar lote en el plan");assert(await batch.isDisabled());
  await boxes.nth(0).check(); await boxes.nth(1).check();
  const people=page.getByLabel("Participantes previstos"), reps=page.getByLabel("Repeticiones por intención y persona");
  for(const [field,max,correct] of [[people,500,3],[reps,100,4]]){
   for(const value of ["","0","1.5",String(max+1)]){await field.fill(value);assert(await batch.isDisabled())}
   for(const value of ["1",String(max),String(correct)]){await field.fill(value);assert(await batch.isEnabled())}
  }
  assert.equal(await page.locator(".target strong").innerText(),"24");
  await batch.click();await btn("Editar próximo lote").click();
  assert(await boxes.nth(0).isDisabled());assert(await boxes.nth(1).isDisabled());
  assert(await batch.isDisabled());
  for(const value of ["{"," ".repeat(32001)]){
    await page.locator("input[type=file]").setInputFiles({name:"error.json",mimeType:"application/json",buffer:Buffer.from(value)});
    await page.getByText(/Se conservó el plan actual/).waitFor();
    assert(await boxes.nth(0).isDisabled())
  }
  console.log(width,"Plan, lotes, límites, bloqueo de duplicados y archivo inválido OK");
  await mount("studio");
  await btn("Catálogo").click();
  await page.getByText("75.0 %",{exact:true}).waitFor();
  assert(await page.getByText("Simulación · Datos sintéticos",{exact:false}).isVisible());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(process.env.SIGNALINK_CAPTURE)await page.screenshot({path:"SignaLink-Catalogo-"+width+".png",fullPage:true});
  const target=btn("Preparar objetivo AYUDA");
  assert.match(await target.innerText(),/8 tomas · 4 personas/);
  await page.getByLabel("Versión para comparar").selectOption("2");
  await page.getByRole("alert").waitFor();
  assert.doesNotMatch(await target.innerText(),/8 tomas/);
  assert.equal(await page.getByText("75.0 %").count(),0);
  await page.getByLabel("Versión para comparar").selectOption("3");
  await page.getByText("75.0 %").waitFor();
  await page.getByText("Editar ficha de planificación").click();
  assert(await page.getByRole("combobox",{name:"Prioridad",exact:true}).isDisabled());
  await page.getByLabel("Movimiento").selectOption("Dinámico");
  const d=page.waitForEvent("download");
  await btn("Exportar plan").click();
  const path=await (await d).path();
  const plan=JSON.parse(readFileSync(path,"utf8"));
  assert.equal(plan.edits.AYUDA.movement,"Dinámico");
  assert.deepEqual(Object.keys(plan.edits.AYUDA).sort(),["face","hands","movement","priority","region"]);
  await page.getByLabel("Movimiento").selectOption("Estático");
  page.once("dialog",dialog=>dialog.accept());
  await page.locator(".ac input[type=file]").setInputFiles(path);
  await page.getByText("Plan de trabajo importado.").waitFor();
  assert.equal(await page.getByLabel("Movimiento").inputValue(),"Dinámico");
  const search=page.getByLabel("Buscar término o trámite");
  await search.fill("hola");
  await page.getByText("Clip de demostración").waitFor();
  await btn("Preparar objetivo TURNO").click();
  assert(await page.getByRole("heading",{name:"TURNO",exact:true}).isVisible());
  await btn("Preparar objetivo SÍ").click();
  await page.getByText(/Referencia del módulo 1, pág. 58/).waitFor();
  await page.getByLabel("Contexto para preparar").selectOption("7");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await btn("Preparar toma").click();
  await page.getByRole("note").filter({hasText:"SÍ"}).waitFor();
  assert.equal(await page.getByLabel("Intención",{exact:true}).inputValue(),"7");
  assert(await btn("Activar cámara").isDisabled());
  page.once("dialog",dialog=>dialog.accept());
  await btn("Catálogo").click();
  await search.fill("pedir ayuda");
  await btn("Preparar toma").click();
  assert.equal(await page.getByLabel("Intención",{exact:true}).inputValue(),"4");
  assert(await btn("Activar cámara").isDisabled());
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(width,"OK");
 }
}finally{await browser.close()}

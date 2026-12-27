// Local history UI with simulated records, server filters and state conflicts.
import { observe, shellPlugin, styles } from "./capture-steps.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {dirname} from "node:path";
import {build} from "esbuild";
import {chromium} from "playwright-core";
const resolve=createRequire(import.meta.url).resolve;
const alias=Object.fromEntries(["react","react-dom"].map(name=>[name,dirname(resolve(name))]));
const fixture=`
const who=location.pathname.slice(1);
const state=window.qa={writes:0,queries:[]};
export const usePathname=()=>"/historial";export const useRouter=()=>({push(path){state.path=path}});
const midnight=new Date();midnight.setHours(0,0,0,0);
const rows=Array.from({length:who==="A"?13:1},(_,i)=>{
 const reference=who+"-"+(i+1);
 const time=new Date(+midnight-(i===0?0:i===1?1:(i===12?31:i)*86400000)).toISOString();
 const messages=Array.from({length:6},(_,j)=>({
  id:reference+"-"+j,attention_id:reference,created_at:time,body:(j===0?"primero ":"frase ")+reference+" "+j,
  sender:"staff",source:"typed",state:"sent"
 }));
 return {id:reference,reference,procedure_type:i===2?"Renovación":"Registro",started_at:time,
 session_started_at:time,notes:"Nota "+reference,notes_revision:0,duration_minutes:4,
 status:i===0?"active":i===2?"cancelled":"completed",message_count:messages.length,messages};
});
export function createClient(){
 return {
  async rpc(name,p){
   if(name!=="attention_history_page")throw Error(name);
   state.queries.push(p);
   if(state.fail){state.fail=false;return {error:true}}
   const all=rows.filter(r=>
    (!p.p_reference||r.reference===p.p_reference)&&(!p.p_status||r.status===p.p_status)&&
    (!p.p_from||r.started_at>=p.p_from)&&(!p.p_until||r.started_at<p.p_until)&&
    [r.procedure_type,r.reference,...r.messages.map(m=>m.body)].some(s=>s.toLowerCase().includes(p.p_query.toLowerCase())));
   const start=(p.p_page-1)*p.p_page_size;
   const items=all.slice(start,start+p.p_page_size).map(r=>({...r,messages:r.messages.slice(-4)}));
   return {data:{snapshot:p.p_snapshot||new Date().toISOString(),page:p.p_page,page_size:p.p_page_size,total:all.length,items}};
  },
  from(table){
   const fields={};
   return {
    select(){return this},order(){return this},eq(k,v){fields[k]=v;return this},update(v){this.status=v.status;return this},
    async range(start,end){
     if(table!=="attention_messages")throw Error(table);
     const m=rows.find(r=>r.id===fields.attention_id).messages;
     return {data:m.slice(start,end+1),count:m.length,error:null}
    },
    async maybeSingle(){
     const row=rows.find(r=>r.reference===fields.reference&&r.session_started_at===fields.session_started_at&&r.status===fields.status);
     if(table!=="attentions"||!row||this.status!=="active"||rows.some(r=>r.status==="active"))return {error:true};
     row.status="active";state.writes++;return {data:row}
    }
   }
  }
 }
}
state.finishPrevious=()=>{rows[0].status="completed"};
`;
const bundle=await build({
 alias,stdin:{contents:`
 import AppShell from "./src/components/layout/AppShell";
 import {createRoot} from "react-dom/client";
 import {HistoryWorkspace} from "./src/features/procedure-history/presentation/HistoryWorkspace";
 import {useAttentionStore} from "./src/features/attention/application/attention-store";
 window.current=()=>useAttentionStore.getState().activeRecordId;
 createRoot(document.getElementById("root")).render(<AppShell><HistoryWorkspace/></AppShell>);
 `,resolveDir:process.cwd(),loader:"tsx"},
 bundle:true,write:false,jsx:"automatic",define:{"process.env.NODE_ENV":'"production"',"process.env.NEXT_PUBLIC_SIGNALINK_HISTORY_RPC":'"1"'},
 plugins:[shellPlugin,{name:"isolated",setup(ctx){
  ctx.onResolve({filter:/^(next\/navigation|@\/lib\/supabase\/client)$/},()=>({namespace:"qa",path:"adapter"}));
  ctx.onLoad({filter:/.*/,namespace:"qa"},()=>({contents:fixture}));
 }}]
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [390,1440]){
  const mobile=width===390;
  const page=await browser.newPage({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,timezoneId:"America/La_Paz",reducedMotion:"reduce"});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/*",r=>r.request().url().startsWith("http://localhost/")?
   r.fulfill({contentType:"text/html",body:'<!doctype html><html lang="es"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div></html>'}):r.abort());
  async function mount(owner){
   await page.goto("http://localhost/"+owner);
   await page.addStyleTag({content:styles()});
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.locator(".results-count").waitFor();
  }
  const { evidence, finish } = observe(page, "H", 7, "capturas-history-fields");
  const button=name=>page.getByRole("button",{name,exact:true});
  const click=name=>button(name).click();
  const count=n=>page.locator(".results-count").filter({hasText:new RegExp("^"+n+" resultados$")}).waitFor();
  const search=page.getByRole("searchbox");
  const clear=page.locator(".history-filters").getByRole("button",{name:"Limpiar filtros"});
  async function choose(id,name){
   await page.locator("#history-"+id).click();
   await page.getByRole("option",{name,exact:true}).click();
  }
  await mount("A");await count(12);
  await evidence("H01",search,"Personal","Localizar una atención","Abre Historial e introduce una referencia, trámite o parte del mensaje.","La lista se ajusta a la búsqueda y al periodo seleccionado.");
  await click("Página siguiente");
  await page.getByText("Nota A-11",{exact:true}).waitFor();
  for(const value of [" A-12 ","Renovación","primero A-2 0"]){
   await search.fill(value);await count(1);
   assert.equal(await button("Página anterior").isDisabled(),true);
  }
  await search.fill("x".repeat(499)+"👋");
  await count(0);
  assert.equal(await page.evaluate(()=>Array.from(window.qa.queries.at(-1).p_query).length),500);
  await search.fill("a".repeat(501));
  await page.getByText("Solo se buscarán los primeros 500 caracteres.").waitFor();
  assert.equal((await search.inputValue()).length,500);
  await count(0);
  await clear.click();await count(12);
  assert(await search.evaluate(e=>e===document.activeElement));
  await choose("date","Hoy");await count(1);
  await choose("date","Últimos 7 días");await count(7);
  await choose("date","Todas las fechas");await count(13);
  await choose("status","En atención");await count(1);
  await choose("status","Finalizada");await count(11);
  await evidence("H02",page.locator("#history-status"),"Personal","Acotar por estado","En Estado elige Finalizada y revisa el selector de fechas.","Se muestran únicamente casos finalizados del periodo actual.");
  await choose("status","Cancelada");await count(1);
  assert.equal(await button("Reabrir atención").count(),0);
  await clear.click();await count(12);
  await page.evaluate(()=>{window.qa.fail=true});
  await click("Actualizar historial");
  await evidence("H03",button("Reintentar carga"),"Personal","Recuperar el historial","Tras una interrupción simulada, pulsa Reintentar carga.","El listado vuelve a cargar sin modificar registros.");
  await click("Reintentar carga");await count(12);
  if(mobile)await page.locator(".history-mobile-card").nth(1).click();
  else await click("Ver detalle de A-2");
  await page.getByText("Nota A-2",{exact:true}).waitFor();
  assert.equal(await page.locator(".latest-message p").innerText(),"frase A-2 5");
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const dialog=page.getByRole("dialog");
  await evidence("H04",button("Ver conversación"),"Personal","Consultar el detalle","Selecciona el caso A-2 y pulsa Ver conversación.","Se abre el intercambio completo del caso elegido.");
  await click("Ver conversación");
  await dialog.getByText("primero A-2 0").waitFor();
  assert.equal(await dialog.getByRole("listitem").count(),6);
  await evidence("H05",dialog.getByText("primero A-2 0"),"Personal","Leer la conversación","Comprueba los seis mensajes del registro sintético. Cierra el diálogo para volver al detalle.","El caso conserva su estado hasta que confirmes la reapertura.");
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  await click("Reabrir atención");
  await evidence("H06",dialog.getByRole("button",{name:"Reabrir atención"}),"Personal","Confirmar la reapertura","Revisa la referencia. Cancela si no corresponde o confirma Reabrir atención.","Si existe otra atención activa, la operación se bloquea.");
  await click("Cancelar");
  const reopen=async()=>{
   await click("Reabrir atención");
   await dialog.getByRole("button",{name:"Reabrir atención"}).click();
  };
  await reopen();
  await page.getByRole("alert").filter({hasText:"No se pudo cambiar el estado"}).waitFor();
  assert.equal(await page.evaluate(()=>window.qa.writes),0);
  await evidence("H07",page.getByRole("alert").filter({hasText:"No se pudo cambiar el estado"}),"Personal","Resolver un conflicto","Finaliza el caso que sigue abierto, actualiza el historial y reintenta.","No se creó una segunda atención activa. La prueba confirma la reapertura después de resolver el conflicto.");
  await page.evaluate(()=>window.qa.finishPrevious());
  await click("Actualizar historial");await count(12);
  await reopen();
  await page.waitForFunction(()=>window.qa.path==="/atender");
  assert.deepEqual(await page.evaluate(()=>[window.current(),window.qa.writes]),["A-2",1]);
  await mount("B");await count(1);
  await page.getByText("Nota B-1",{exact:true}).waitFor();
  await search.fill("A-2");await count(0);
  assert.deepEqual(errors,[]);
  console.log(width,"OK · H01-H07 búsqueda, calendario, filtros, detalle, reintento, conflicto, reapertura y cambio de datos simulados");
  finish();
  await page.close();
 }
}finally{await browser.close()}

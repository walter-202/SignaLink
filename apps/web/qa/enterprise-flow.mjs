// Run in apps/web. Real app components and migrations, in-memory PostgreSQL.
// Simulates identities, Next routing and the PostgREST transport, never a production connection.
import {setupCollaboration} from "./collaboration-db.mjs";
import {chromium} from "playwright-core";
import {build} from "esbuild";
import assert from "node:assert/strict";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {randomUUID} from "node:crypto";

const out=process.env.SIGNALINK_EVIDENCE_DIR;
if(out)mkdirSync(out,{recursive:true});
const adapter=`
export default function Link({prefetch,...props}){return <a {...props}/>}
export function usePathname(){return location.pathname}
export const useRouter=()=>({push:p=>location.assign(p),replace:p=>location.replace(p),refresh:()=>{}});
export const useOffline=()=>false;
export const InstallApp=()=>null;
export const createClient=()=>({
 rpc:(name,{p_action,p_data})=>window.rpc(name,p_action,p_data),
 from(table){
  const data={table,filters:{}};
  function submit(){return window.repo(data)}
  return {
   select(){return this},order(){return this},range:submit,single:submit,maybeSingle:submit,
   insert(o){data.insert=o;return this},update(o){data.update=o;return this},
   eq(field,value){data.filters[field]=value;return this}
  }
 }
});`;
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
import {createRoot} from "react-dom/client";
import AppShell from "./src/components/layout/AppShell";
import {EnterpriseProvider,EnterpriseGate} from "./src/features/enterprise/context";
import Welcome from "./src/features/enterprise/Welcome";
import Operations from "./src/features/enterprise/Operations";
import Requests from "./src/app/(workspace)/solicitudes/page";
import Audit from "./src/app/(workspace)/auditoria/page";
import Management from "./src/features/enterprise/Management";
import {AttentionWorkspace} from "./src/features/attention/presentation/AttentionWorkspace";
import {AttentionDataBootstrap} from "./src/features/attention/presentation/AttentionDataBootstrap";
import {HistoryWorkspace} from "./src/features/procedure-history/presentation/HistoryWorkspace";
import {CameraProvider} from "./src/features/camera";
import {SignRecognitionProvider} from "./src/features/sign-recognition";
import {SpeechRecognitionProvider} from "./src/features/communication";
const s=location.pathname.slice(1);
const content=s==="solicitudes"?<Requests/>:s==="auditoria"?<Audit/>:s==="inicio"?<Welcome/>:s==="atender"?<AttentionWorkspace/>:s==="historial"?<HistoryWorkspace/>:
 ["administracion","configuracion","catalogos"].includes(s)?<Management section={s}/>:<Operations section={s}/>;
createRoot(document.getElementById("root")).render(
 <SpeechRecognitionProvider><CameraProvider><SignRecognitionProvider><EnterpriseProvider userId={window.uid}>
 <AppShell><EnterpriseGate><AttentionDataBootstrap>{content}</AttentionDataBootstrap></EnterpriseGate></AppShell>
 </EnterpriseProvider></SignRecognitionProvider></CameraProvider></SpeechRecognitionProvider>);
`},write:false,minify:true,bundle:true,jsx:"automatic",outfile:"app.js",external:["@mediapipe/tasks-vision","onnxruntime-web/wasm"],
define:{"process.env.NODE_ENV":'"production"',"process.env":"{}"},
plugins:[{name:"offline",setup(ctx){
 ctx.onResolve({filter:/^(next\/(navigation|link|dynamic)|@\/lib\/supabase\/client|@\/components\/Pwa)$/},({path})=>({namespace:"adapter",path}));
 ctx.onResolve({filter:/\/AvatarScene$/},()=>({namespace:"adapter",path:"empty"}));
 ctx.onLoad({filter:/.*/,namespace:"adapter"},({path})=>({loader:"tsx",resolveDir:process.cwd(),contents:path==="next/dynamic"?"export default ()=>()=>null":path==="empty"?"export default ()=>null":adapter}));
}}]});
const css=readFileSync("src/design-system/tokens.css","utf8")+readFileSync("src/app/globals.css","utf8").replace(/^@import.*$/gm,"")+bundle.outputFiles.find(f=>f.path.endsWith("css")).text;
const js=bundle.outputFiles.find(f=>f.path.endsWith(".js")).contents;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
const by=(page,name)=>page.getByRole("button",{name,exact:true});
const click=(page,name)=>by(page,name).click();
const txt=(p,s)=>p.getByText(s,{exact:true}).first();
try{
 for(const width of [1440,390]){
  const {db,users,act}=await setupCollaboration({clips:[]});
  const contexts=[],errors=[],steps=[];
  const rpc=async (who,action="read",args={})=>
   (await act(who,"select public.enterprise_qa($1,$2) payload",[action,args]))[0].payload;
  const open=async(who,path)=>{
   const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390,locale:"es-BO",timezoneId:"America/La_Paz",reducedMotion:"reduce"});
   contexts.push(ctx);
   const p=await ctx.newPage();p.setDefaultTimeout(10000);
   p.on("pageerror",e=>{errors.push(e.message);console.error(e.message.slice(0,160))});
   p.on("dialog",d=>d.accept());
   await p.exposeFunction("rpc",async(name,action,args)=>{
    assert.equal(name,"enterprise_qa");
    try{return {data:await rpc(who,action,args)}}catch(e){console.error(action,e.message);return {error:{message:e.message}}}
   });
   await p.exposeFunction("repo",async({table,insert,update,filters})=>{
    assert(["attentions","attention_messages"].includes(table));
    const args=[];
    const key=k=>{assert(/^[a-z_]+$/.test(k));return k};
    const param=v=>"$"+args.push(v);
    try{
     if(insert){
      const keys=Object.keys(insert).map(key);
      const query="insert into "+table+"("+keys.join(",")+") values("+keys.map(k=>param(insert[k])).join(",")+") returning *";
      return {data:(await act(who,query,args))[0]};
     }
     if(update){
      const set=Object.entries(update).map(([k,v])=>key(k)+"="+param(v)).join(",");
      const where=Object.entries(filters).map(([k,v])=>key(k)+"="+param(v)).join(" and ");
      return {data:(await act(who,"update "+table+" set "+set+" where "+where+" returning *",args))[0]};
     }
     const data=await act(who,"select * from "+table);
     return {data,count:data.length};
    }catch(e){errors.push(e.message);return {error:{message:e.message}}}
   });
   await p.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.origin!=="http://localhost")return route.abort();
    if(u.pathname==="/app.js")return route.fulfill({body:Buffer.from(js),contentType:"text/javascript"});
    if(u.pathname==="/app.css")return route.fulfill({body:css,contentType:"text/css"});
    if(!route.request().isNavigationRequest())return route.abort();
    return route.fulfill({body:'<!DOCTYPE html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script>window.uid="'+users[who]+'"</script><script src="/app.js"></script></html>',contentType:"text/html; charset=utf-8"});
   });
   await p.goto("http://localhost/"+path);
   return p;
  };
  const snap=async(p,role,title,loc)=>{
   if(!loc)await p.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
   if(loc)await loc.first().evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
   await p.waitForTimeout(220);
   const id=steps.length+1,path=new URL(p.url()),name=id+"-"+width+".jpg";
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert(overflow<=1,title+" desborda por "+overflow);
   if(out)await p.screenshot({path:join(out,name),quality:80,animations:"disabled"});
   steps.push({id,role,title,name,path:path.pathname+path.hash,focus:loc?await loc.first().boundingBox():null});
   console.log(width,id,title);
  };
  const detail=async(p,name,control)=>{
    await control.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(out)await p.screenshot({path:join(out,name+"-"+width+".jpg"),quality:88,animations:"disabled"});
  };
  const go=async(p,name)=>{
   if(width<500)await click(p,"Abrir navegación");
   await p.getByRole("link",{name,exact:true}).first().click();
   await p.locator("main h1").first().waitFor();
  };
  try{
   users.D=randomUUID();await db.query("insert into auth.users values($1)",[users.D]);
   await db.query("insert into staff_access(user_id) values ($1)",[users.D]);
   const A=await open("A","inicio");
   await click(A,"Registrar institución");
   await A.getByLabel("Institución",{exact:true}).fill("Servicios del Valle");
   await A.getByLabel("Sector").selectOption("private");
   await A.getByLabel("Sucursal principal").fill("Central");
   await A.getByLabel("Nombre del responsable").fill("Administración QA");
   const admin=(title,loc)=>snap(A,"Administración",title,loc);
   await admin("Registrar la institución",by(A,"Crear organización"));
   await click(A,"Crear organización");
   await txt(A,"Servicios del Valle").waitFor();
   await by(A,"Actualizar").first().waitFor();
   await admin("Ver el inicio institucional");
   if(width<500){
    await click(A,"Abrir navegación");
    await A.waitForFunction(()=>document.querySelector("#workspace-menu").contains(document.activeElement));
    await A.keyboard.press("Escape");
    await A.waitForFunction(()=>document.activeElement.getAttribute("aria-label")==="Abrir navegación");
   }else {
    await click(A,"Contraer menú");await click(A,"Expandir menú");
   }
   if(width<500)await click(A,"Abrir navegación");
   await admin("Identificar las secciones del administrador",A.getByRole("link",{name:"Administración",exact:true}));
   await A.getByRole("link",{name:"Administración",exact:true}).click();
   const tab=s=>A.locator(".em nav").getByRole("link",{name:s,exact:true}).click();
   const field=name=>A.locator(".em form").getByLabel(name,{exact:true});
   const add=async(label,name,details=async()=>{})=>{
    await click(A,label);
    if(name)await field("Nombre").fill(name);
    await details();
    await click(A,"Guardar cambios");
    await by(A,label).waitFor();
   };
   await tab("Sucursales");await add("Nueva sucursal","Sur");
   await admin("Comprobar la nueva sucursal",txt(A,"Sur"));
   const org=await rpc("A"),central=org.branchId,south=org.branches.find(b=>b.name==="Sur").id;
   await tab("Departamentos");await add("Nuevo departamento","Atención al cliente");
   await admin("Crear un departamento",txt(A,"Atención al cliente"));
   await tab("Ventanillas");await add("Nueva ventanilla","Ventanilla accesible",()=>field("Sucursal").selectOption(central));
   await admin("Registrar una ventanilla",txt(A,"Ventanilla accesible"));
   await tab("Dispositivos");await add("Nuevo dispositivo","Tableta 01",()=>field("Sucursal").selectOption(central));
   await admin("Asignar un dispositivo",txt(A,"Tableta 01"));
   await tab("Usuarios y roles");
   for(const [key,role,name,branch] of [["B","agent","Operadora QA",central],["C","supervisor","Supervisión Sur",south],["D","auditor","Auditoría QA",""]]){
    await add("Vincular usuario",name,async()=>{
     await field("ID de usuario").fill(users[key]);
     await field("Rol").selectOption(role);
     if(branch)await field("Sucursal").selectOption(branch);
    });
   }
   await admin("Verificar la asignación de roles",txt(A,"Operadora QA"));
   const state=A.getByLabel("Filtrar registros por estado");
   await state.selectOption("inactive");
   await txt(A,"0 registros").waitFor();
   await click(A,"Limpiar");
   const search=A.getByLabel("Buscar en Usuarios y roles");
   await search.fill("supervision");
   await txt(A,"1 registro").waitFor();
   await click(A,"Limpiar");
   await click(A,"Editar Operadora QA");
   await click(A,"Cancelar");
   await A.waitForFunction(()=>document.activeElement.getAttribute("aria-label")==="Editar Operadora QA");
   await go(A,"Configuración institucional");
   await field("Horario de atención").fill("Lunes a viernes de 8 a 16 h");
   await field("Contacto").fill("Mesa de atención");
   await click(A,"Guardar cambios");
   await by(A,"Guardar cambios").evaluate(el=>el.blur());
   await A.waitForFunction(()=>!document.querySelector("[data-edited]"));
   await admin("Guardar identidad y horario",field("Horario de atención"));
   await tab("Modelos y servicios");
   await field("Permitir reconocimiento por cámara").uncheck();
   await field("Portal de trámites HTTPS").fill("https://example.org/turnos");
   await click(A,"Guardar cambios");
   await A.waitForFunction(()=>!document.querySelector("[data-edited]"));
   await admin("Configurar la cámara y el portal",field("Permitir reconocimiento por cámara"));
   await go(A,"Trámites y contenidos");
   const procedure="Reposición de tarjeta",phrase="Le explico cómo solicitar una tarjeta nueva.";
   await add("Nuevo trámite",procedure,async()=>{
     const text="Presentar identificación vigente.";
     await field("Requisitos").fill(text);
     await txt(A,text.length+" / 1000 caracteres").waitFor();
     await detail(A,"form",field("Requisitos"));
   });
   await admin("Publicar un trámite con requisitos",txt(A,procedure));
   await tab("Frases frecuentes");await add("Nueva frase",null,()=>field("Frase").fill(phrase));
   await admin("Configurar la frase de respuesta",txt(A,phrase));
   await tab("Recursos accesibles");
   await add("Nuevo recurso","Guía en lectura fácil",()=>field("Enlace HTTPS").fill("https://example.org/guia"));
   await admin("Añadir un recurso institucional",txt(A,"Guía en lectura fácil"));
   const B=await open("B","inicio"),agent=(title,loc)=>snap(B,"Ventanilla · Central",title,loc);
   await B.getByRole("link",{name:"Ir a Atención"}).waitFor();
   assert.equal(await B.locator('a[href="/administracion"]').count(),0);
   const portal=B.getByRole("link",{name:/Abrir portal de trámites/});
   assert.equal(await portal.getAttribute("href"),"https://example.org/turnos");
   await agent("Revisar el inicio del funcionario",portal);
   await B.getByRole("link",{name:"Ir a Atención"}).click();
   await click(B,"Iniciar atención");
   await agent("Comprobar el canal de texto",B.getByText(/La institución desactivó la cámara/));
   assert.equal(await B.getByRole("button",{name:/Usar señas/}).count(),0);
   assert.equal(await B.locator('a[href="#camera-area"]').count(),0);
   await click(B,"Elegir canal");
   await agent("Elegir canal sin abrir la cámara",B.getByRole("button",{name:/Pedir intérprete/}));
   assert.equal(await B.getByRole("button",{name:/Usar señas/}).count(),0);
   await click(B,"Continuar con el personal");
   await click(B,"Personal · Volver a la atención");
   await click(B,"Guiar solicitud de turno");
   await agent("Verificar el teclado en la guía de turno",by(B,"Salir de la guía"));
   assert.equal(await B.getByRole("button",{name:/Usar señas/}).count(),0);
   await B.reload();
   await B.locator("#procedure-type").click();
   const option=B.getByRole("option",{name:procedure});
   await agent("Seleccionar el trámite publicado",option);
   await option.click();
   await txt(B,"Requisitos de "+procedure).click();
   await agent("Consultar los requisitos",txt(B,"Presentar identificación vigente."));
   await click(B,"Frases frecuentes");await click(B,phrase);
   assert.equal(await B.locator("#response-draft").inputValue(),phrase);
   await agent("Revisar la frase antes de enviarla",B.locator("#response-draft"));
   await click(B,"Enviar respuesta");
   await txt(B,phrase).waitFor();
   await agent("Confirmar la respuesta guardada",txt(B,phrase));
   assert.equal((await rpc("B")).cases[0].procedure,procedure);
   await go(B,"Solicitudes y derivaciones");
   await B.getByLabel("Tipo de apoyo").selectOption("transfer");
   await B.getByLabel("Sucursal de destino").selectOption(south);
   await agent("Elegir la sucursal de destino",by(B,"Enviar solicitud"));
   await click(B,"Enviar solicitud");
   await B.getByText(/Derivación · /).first().waitFor();
   await B.getByLabel("Tipo de apoyo").selectOption("transfer");
   await B.getByLabel("Sucursal de destino").selectOption(south);
   await txt(B,"Esta solicitud ya está abierta.").waitFor();
   assert(await by(B,"Enviar solicitud").isDisabled());
   await agent("Verificar que no se duplique el aviso",txt(B,"Esta solicitud ya está abierta."));
   const C=await open("C","solicitudes");
   await snap(C,"Supervisión · Sur","Recibir la derivación sin la conversación",by(C,"Marcar resuelta"));
   assert(!(await C.locator("body").innerText()).includes(phrase));
   await click(C,"Marcar resuelta");await click(C,"Confirmar resolución");
   await C.waitForFunction(()=>!document.body.innerText.includes("Marcar resuelta"));
   await C.getByLabel("Estado").selectOption("resolved");
   await snap(C,"Supervisión · Sur","Comprobar la resolución",C.getByLabel("Estado"));
   assert.equal((await rpc("B")).requests[0].status,"resolved");
   await go(B,"Atención");await click(B,"Finalizar atención");
   await agent("Revisar el cierre",by(B,"Sí, finalizar"));
   await click(B,"Sí, finalizar");
   await by(B,"Iniciar nueva atención").waitFor();
   await go(B,"Historial");
   await agent("Localizar el caso finalizado",txt(B,procedure));
   await go(A,"Supervisión");
   await admin("Supervisar la actividad por sede",txt(A,"Actividad por funcionario"));
   await go(A,"Seguimiento");
   await admin("Comprobar el seguimiento",A.getByText(new RegExp(procedure)).first());
   await go(A,"Reportes");
   await click(A,"Hoy");
   await click(A,"Filtros (2)");
   await A.getByLabel("Desde",{exact:true}).fill("2032-12-05");
   await A.getByLabel("Hasta",{exact:true}).fill("2032-12-04");
   await A.getByText("La fecha inicial no puede superar la fecha final.").waitFor();
   assert.equal(await by(A,"Exportar CSV").count(),0);
   await detail(A,"dates",A.getByText("La fecha inicial no puede superar la fecha final."));
   await click(A,"Limpiar filtros");
   await A.getByRole("combobox",{name:"Estado",exact:true}).selectOption("cancelled");
   assert(await by(A,"Exportar CSV").isDisabled());
   await click(A,"Limpiar filtros");
   await click(A,"Filtros");
   await A.getByLabel("Referencia o trámite").fill("tarjeta");
   const [d]=await Promise.all([A.waitForEvent("download"),click(A,"Exportar CSV")]);
   const csv=readFileSync(await d.path(),"utf8");
   assert(csv.includes(procedure)&&!csv.includes(phrase));await d.delete();
   await admin("Filtrar y exportar el informe",by(A,"Exportar CSV"));
   const D=await open("D","auditoria");
   await snap(D,"Auditoría","Consultar los eventos de la institución",D.getByText("Solicitud resuelta").first());
   await click(D,"Siguiente");
   const grid=D.getByRole("table",{name:"Actividad administrativa"});
   assert.ok(await grid.evaluate(el=>document.activeElement===el));
   await detail(D,"page",grid);
   if(width===390)await D.getByLabel("Ordenar por").selectOption("person");
   else await click(D,"Responsable");
   assert.equal(await grid.locator("tbody tr").count(),10);
   const query=D.getByRole("searchbox",{name:"Buscar en auditoría"});
   await query.fill("supervision");
   await txt(D,"Solicitud resuelta").waitFor();
   await detail(D,"audit-filter",query);
   await query.fill("xyz-no-existe");
   await D.getByText(/Sin coincidencias/).waitFor();
   await detail(D,"empty",query);
   await click(D,"Borrar búsqueda");
   assert.ok(await query.evaluate(el=>el===document.activeElement));
   await D.goto("http://localhost/administracion");
   await snap(D,"Auditoría","Verificar el bloqueo por rol",txt(D,"Sección restringida"));
   assert.equal(await D.locator(".em form").count(),0);
   await go(A,"Configuración institucional");
   await tab("Modelos y servicios");
   await field("Permitir reconocimiento por cámara").check();
   await click(A,"Guardar cambios");
   await A.waitForFunction(()=>!document.querySelector("[data-edited]"));
   await go(B,"Atención");
   await B.getByRole("button",{name:/Usar señas/}).first().waitFor();
   assert.deepEqual(errors,[]);
   if(out)writeFileSync(join(out,"steps-"+width+".json"),JSON.stringify(steps));
   console.log(width,"OK",steps.length);
  }catch(error){
   console.log("Last completed",steps.at(-1)?.title);
   for(const ctx of contexts){
    const p=ctx.pages().at(-1);
    if(p)console.log(p.url(),(await p.locator("body").innerText().catch(()=>"")).slice(-420));
   }
   throw error;
  }finally{await Promise.all(contexts.map(c=>c.close()));await db.close()}
 }
}finally{await browser.close()}

// Run in apps/web with CHROMIUM and optional SIGNALINK_CAPTURE=1.
// The actual laboratory and shell exercise a private PostgreSQL instance.
// Auth and Storage transport are doubles. No request can reach an external service.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {join} from "node:path";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import {setupCollaboration} from "./collaboration-db.mjs";

const capture=process.env.SIGNALINK_CAPTURE==="1";
const out=process.env.SIGNALINK_EVIDENCE_DIR||".";
if(capture)mkdirSync(out,{recursive:true});
const frames=Array.from({length:4},(_,i)=>execFileSync("ffmpeg",[
 "-loglevel","error","-f","lavfi","-i","color=c=0x142d42:s=640x360:r=12:d=1.8",
 "-vf",[
  "drawbox=x=50:y=80:w=540:h=4:c=0x43d5b6:t=fill",
  "drawtext=text='Vídeo de prueba 0"+(i+1)+"':fontsize=38:fontcolor=white:x=(w-text_w)/2:y=120",
  "drawtext=text='Sin personas · Simulación de QA':fontsize=24:fontcolor=0xb5eae2:x=(w-text_w)/2:y=183",
  "drawtext=text='+':fontsize=26:fontcolor=0x43d5b6:x=52+t*276:y=255"
 ].join(","),"-threads","1","-an","-c:v","libvpx","-deadline","realtime","-f","webm","pipe:1"
]));

const adapter=`
export default function Link(props){return <a {...props}/>}
export const usePathname=()=>"/laboratorio";
export const useRouter=()=>({refresh(){},replace:path=>window.mount(path)});
export const InstallApp=()=>null;
export const useOffline=()=>false;
export const isSupabaseConfigured=()=>true;
export function redirect(){throw Error("Unexpected redirect")}
export function notFound(){throw Error("Unexpected access denial")}
export function createClient(){
 const id=window.viewer.id;
 return {
  auth:{
   async signInWithPassword({email,password}){
    if(email!==window.viewer.email||password!=="solo-fixture")return {error:true};
    window.viewer.authenticated=true;
    return {error:null};
   },
   getClaims:async()=>({data:window.viewer.authenticated?{claims:{sub:id}}:null}),
   getUser:async()=>({data:{user:{id}}})
  },
  from(table){
   const filter={};
   return {
    select(){return this},eq(field,value){filter[field]=value;return this},
    async single(){return {data:{can_review:window.viewer.reviewer,synthetic_qa:true}}},
    order(){return table==="studio_versions"?window.lookup(table):this},
    range(){return window.lookup(table)},
    in(){return window.lookup(table)},
    async maybeSingle(){
     if(filter.user_id!==id)throw Error("Account mismatch");
     if(table==="staff_access"&&filter.is_active)return {data:{user_id:id}};
     if(table==="studio_members")return {data:{user_id:id,can_review:window.viewer.reviewer}};
     throw Error(table);
    }
   };
  },
  async rpc(name,args){
   if(window.loseConnection){window.loseConnection=false;return {error:{message:"QA offline"}}}
   const result=await window.sql(name,args);
   if(!result.error&&args)window.operations.push(args.p_action);
   return result;
  },
  storage:{from(bucket){
   if(bucket!=="signalink-studio-qa")throw Error("Wrong bucket");
   return {async download(path){
    const value=await window.readClip(path);
    if(!value)return {error:{message:"No access"}};
    const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
    if(window.badClip){window.badClip=false;bytes[0]^=1}
    return {data:new Blob([bytes],{type:"video/webm"})};
   }};
  }}
 };
}
`;
const styles=readFileSync("src/design-system/tokens.css","utf8")+
 readFileSync("src/app/globals.css","utf8").replace(/^@import.*$/gm,"");
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const label=(page,name)=>page.getByLabel(name,{exact:true});
const click=(page,name)=>button(page,name).click();
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
let bytes=0;
try{
 for(const width of [1440,390]){
  const mobile=width===390,height=mobile?844:900,errors=[],steps=[],sessions=[];
  const {db,users,takes,rpc,canRead,act}=await setupCollaboration({clips:frames,ownerCanReview:false});
  try{
   const bundle=await build({
    stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
     import {createRoot} from "react-dom/client";
     import Page from "./src/app/(workspace)/laboratorio/page";
     import AppShell from "./src/components/layout/AppShell";
     import Login from "./src/app/login/page";
     window.operations=[];
     const root=createRoot(document.getElementById("root"));
     window.mount=async path=>{
      if(path!=="/laboratorio"||!window.viewer.authenticated)throw Error("Session");
      history.replaceState({},"",path);
      root.render(<AppShell showLab>{await Page()}</AppShell>);
     };
     Login({searchParams:Promise.resolve({redirectTo:"/laboratorio"})}).then(node=>root.render(node));`},
    external:["@mediapipe/tasks-vision"],write:false,bundle:true,jsx:"automatic",outfile:"app.js",
    define:{"process.env.NODE_ENV":'"production"',"process.env.SIGNALINK_LAB_ADMIN_IDS":JSON.stringify([users.A,users.B].join(",")),"process.env":"{}"},
    plugins:[{name:"session",setup(ctx){
     ctx.onResolve({filter:/^(next\/(link|navigation)|@\/lib\/supabase\/(server|config|client)|@\/components\/Pwa)$/},
      ()=>({namespace:"fixture",path:"adapter"}));
     ctx.onLoad({filter:/.*/,namespace:"fixture"},()=>({resolveDir:process.cwd(),loader:"tsx",contents:adapter}));
    }}]
   });
   async function open(role){
    const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
     timezoneId:"America/La_Paz",locale:"es-BO",reducedMotion:"reduce"});
    sessions.push(context);
    await context.exposeFunction("sql",async(name,args)=>{
     assert.ok(["studio_collab","studio_cohort_status"].includes(name));
     const result=await rpc(role,name,args);
     if(result.error)console.log("QA",role,args.p_action,result.error.message);
     return result;
    });
    await context.exposeFunction("lookup",async table=>{
     const query={
      studio_takes:"select * from studio_takes where status='pending' order by created_at desc",
      studio_assessments:"select take_id,revision,run,frames,hands,motion,framing,passed,decision,gloss,reason,synthetic from studio_assessments",
      studio_versions:"select version,created_at,items,withdrawn_at from studio_versions"
     }[table];
     assert.ok(query);
     return {data:await act(role,query)};
    });
    await context.exposeFunction("readClip",async path=>{
     const index=takes.findIndex(t=>t.path===path);
     return index>=0&&await canRead(role,path)?frames[index].toString("base64"):null;
    });
    const page=await context.newPage();
    page.setDefaultTimeout(6500);
    page.on("pageerror",error=>{errors.push(error.message);console.error(error.message)});
    await page.route("**/*",route=>route.request().url()==="http://localhost/login?redirectTo=/laboratorio"?
      route.fulfill({contentType:"text/html; charset=utf-8",body:'<!DOCTYPE html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>'}):route.abort());
    await page.goto("http://localhost/login?redirectTo=/laboratorio");
    await page.evaluate(viewer=>window.viewer=viewer,{id:users[role],reviewer:role==="B",email:role.toLowerCase()+"@example.invalid"});
    await page.addStyleTag({content:styles+"\n"+bundle.outputFiles.find(f=>f.path.endsWith(".css")).text});
    await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js")).text});
    await button(page,"Iniciar sesión").waitFor();
    return page;
   }
   const A=await open("A"),B=await open("B");
   async function login(page){
    await label(page,"Correo electrónico").fill((page===A?"a":"b")+"@example.invalid");
    await label(page,"Contraseña").fill("solo-fixture");
    await click(page,"Iniciar sesión");
    await page.waitForURL("http://localhost/laboratorio");
    await button(page,"Calidad").or(button(page,"Revisión")).waitFor();
   }
   async function shot(page,focus,title,action,outcome){
    await focus.waitFor();
    await focus.evaluate(el=>{
     const box=el.getBoundingClientRect();
     if(box.top<75||box.bottom>innerHeight-25)el.scrollIntoView({block:"center",behavior:"instant"});
    });
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),title+" overflows");
    const box=await focus.boundingBox();
    assert.ok(box&&box.x>=-1&&box.y>=0&&box.y+box.height<=height+1,title+" outside viewport");
    console.log(width,steps.length+1,title);
    const id=String(steps.length+1).padStart(2,"0"),file="E2E-"+id+"-"+width+".png";
    const role=page===A?"Captura":"Revisión";
    steps.push({id,file,role,title,action,outcome,width,height,focus:{
     x:Math.round(box.x),y:Math.round(box.y),w:Math.round(box.width),h:Math.round(box.height)
    }});
    if(capture){
     await page.mouse.move(width-1,height-1);
     const png=await page.screenshot({animations:"disabled"});
     writeFileSync(join(out,file),png,{flag:"wx"});
     bytes+=png.length;
    }
   }
   await shot(A,label(A,"Correo electrónico"),"Ingresar con una cuenta de captura",
    "Abre /laboratorio, introduce tu correo y contraseña y pulsa Iniciar sesión.",
    "La aplicación vuelve al Laboratorio si la cuenta está habilitada.");
   await login(A);
   await shot(A,button(A,"Calidad"),"Comprobar la toma guardada",
    "En Laboratorio abre Calidad. Si ves Revisión, tienes permiso adicional.",
    "Verás las tomas que pertenecen a tu cuenta.");
   await click(A,"Calidad");
   await click(A,"P-001 · Solicitar turno");
   await A.getByText("SHA-256 verificado").waitFor();
   await shot(A,A.getByText("Calidad suficiente"),"Verificar el resultado técnico",
    "Comprueba la visibilidad de manos y el encuadre de la toma.",
    "El análisis de prueba permite asignar esta toma. Todavía falta revisión lingüística.");
   await login(B);
   async function expectRPC(page,name,fn){
    const count=await page.evaluate(n=>window.operations.filter(op=>op===n).length,name);
    await fn();
    await page.waitForFunction(([n,c])=>window.operations.filter(op=>op===n).length>c,[name,count]);
   }
   async function list(role){
    const {data,error}=await rpc(role,"studio_collab",{p_action:"list",p_input:{}});
    assert.equal(error,null);
    return data;
   }
   const refresh=page=>expectRPC(page,"list",()=>click(page,"Actualizar"));
   const tasks=page=>expectRPC(page,"list",()=>click(page,"Tareas"));
   const share=label(A,"Autorizo la revisión externa"),train=label(A,"Autorizo el entrenamiento");
   const take=label(A,"Toma para revisión"),recipient=label(A,"Código del revisor");
   const approve=button(B,"Aprobar glosa"),reviewed=label(B,"He revisado la toma");
   const enroll=button(A,"Asignar tarea");
   const notes=label(B,"Observación"),gloss=label(B,"Glosa LSB");
   const inbox=button(B,"Abrir toma");
   const attach=async(i,training)=>{
    await click(A,"Asignar toma");
    await take.selectOption(takes[i].id);
    await recipient.fill(code);
    assert.ok(!await share.isChecked());
    assert.ok(!await train.isChecked());
    assert.ok(await enroll.isDisabled());
    await share.check();
    if(training)await train.check();
   };
   const send=async i=>{
    await expectRPC(A,"assign",()=>enroll.click());
    const outgoing=(await list("A")).sent.find(t=>t.take_id===takes[i].id);
    assert.equal(outgoing.status,"pending");
    assert.equal(outgoing.training,i===0);
    assert.ok(await canRead("B",takes[i].path));
    assert.ok(!await canRead("C",takes[i].path));
    return outgoing.id;
   };
   const read=async()=>{
    await refresh(B);
    await expectRPC(B,"clip",()=>inbox.click());
    await reviewed.waitFor();
    assert.ok(await reviewed.isDisabled());
    const video=B.locator("main video");
    await video.evaluate(v=>v.play());
    await B.waitForFunction(()=>document.querySelector("main video").ended);
    assert.ok(await reviewed.isEnabled());
    await reviewed.check();
   };
   async function saveDecision(id,status,index){
    await expectRPC(B,"decide",()=>click(B,"Confirmar decisión"));
    assert.equal((await list("A")).sent.find(t=>t.id===id).status,status);
    assert.ok(!await canRead("B",takes[index].path));
    await refresh(A);
   }

   await shot(B,button(B,"Tareas"),"Abrir Tareas con otra cuenta",
    "La persona revisora inicia sesión en otro navegador y entra en Laboratorio → Tareas.",
    "Se abre su bandeja de revisión. Todavía no tiene acceso a ninguna toma.");
   await tasks(B);
   await shot(B,button(B,"Mostrar código"),"Obtener el código de revisión",
    "En Recibidas, pulsa Mostrar código. Compártelo por un canal privado con quien grabó la toma.",
    "Este código identifica la cuenta de revisión. No es la contraseña ni el consentimiento.");
   await click(B,"Mostrar código");
   const code=await B.getByTestId("review-code").innerText();
   assert.match(code,/^[a-f0-9-]{36}$/i);
   assert.notEqual(code,users.B);
   await shot(A,button(A,"Ir a Tareas"),"Volver a la cuenta que grabó",
    "En Calidad, pulsa Ir a Tareas para compartir una toma verificada.",
    "Aparecen las tomas aptas de la cuenta y la pestaña Enviadas.");
   await expectRPC(A,"list",()=>click(A,"Ir a Tareas"));
   assert.equal(await button(A,"Recibidas").count(),0);
   await take.selectOption(takes[0].id);
   await recipient.fill("incompleto");
   assert.ok(await enroll.isDisabled());
   await recipient.fill(code);
   assert.ok(await enroll.isDisabled());
   assert.ok(!await share.isChecked());
   assert.ok(!await train.isChecked());
   await shot(A,share,"Verificar el alcance del consentimiento",
    "Elige la toma, pega el código y comprueba el permiso para que otra cuenta vea el vídeo.",
    "Hasta confirmar el permiso de revisión externa, la cuenta de revisión no puede acceder al vídeo.");
   assert.ok(!await canRead("B",takes[0].path));
   await share.check();await train.check();
   await share.uncheck();
   assert.ok(!await train.isChecked());
   assert.ok(await train.isDisabled());
   await share.check();await train.check();
   await shot(A,enroll,"Asignar con permiso para entrenamiento",
    "Marca el segundo permiso solo si está documentado. Pulsa Asignar tarea.",
    "La toma queda pendiente para una sola persona. En este ensayo todos los vídeos son ficticios.");
   const id=await send(0);
   await shot(A,button(A,"Enviadas"),"Confirmar el envío",
    "En Enviadas comprueba el estado de la tarea antes de volver a enviarla.",
    "La persona revisora puede recibirla. Una tercera cuenta permanece sin acceso.");
   await refresh(B);
   const received=(await list("B")).inbox.find(x=>x.id===id);
   for(const key of ["participant","consent_ref","take_id","owner_id"])assert.ok(!Object.hasOwn(received,key));
   assert.doesNotMatch(await B.locator("main").innerText(),/P-001|C-001/);
   await shot(B,inbox,"Recibir la tarea",
    "En la cuenta de revisión, pulsa Actualizar y abre la toma asignada.",
    "La bandeja no expone los códigos de participante ni de consentimiento.");
   await expectRPC(B,"clip",()=>inbox.click());
   await reviewed.waitFor();
   assert.ok(await reviewed.isDisabled());
   const video=B.locator("main video");
   await B.waitForFunction(()=>document.querySelector("main video").readyState>=2);
   await shot(B,video,"Reproducir el vídeo privado",
    "Reproduce la toma completa. Comprueba la configuración de las manos, orientación, movimiento y expresión.",
    "El panel comprueba los bytes y la huella del vídeo. Se habilita la confirmación tras finalizar la reproducción.");
   await video.evaluate(v=>v.play());
   await B.waitForFunction(()=>document.querySelector("main video").ended);
   await reviewed.check();
   await gloss.fill("   ");assert.ok(await approve.isDisabled());
   await gloss.fill("TURNO");
   await notes.fill("Ejemplo sintético para comprobar el circuito de aprobación.");
   await shot(B,approve,"Introducir una glosa de prueba",
    "Introduce la glosa y una observación, confirma que revisaste la toma y pulsa Aprobar glosa.",
    "Se solicita una última confirmación. Esta simulación no valida una seña en LSB.");
   await approve.click();
   await shot(B,button(B,"Confirmar decisión"),"Confirmar una decisión independiente",
    "Revisa la decisión y pulsa Confirmar decisión.",
    "El servidor guarda el resultado y revoca la lectura del vídeo a la cuenta de revisión.");
   await saveDecision(id,"approved",0);
   await shot(A,A.getByText(/Aprobad/).first(),"Comprobar la aprobación",
    "En la cuenta de captura actualiza Enviadas y comprueba la glosa.",
    "La aprobación queda asociada a esta revisión de la toma. Las muestras sintéticas no se usan en producción.");

   // A connection failure before assignment must leave the transfer uncommitted.
   await attach(1,false);
   await A.evaluate(()=>window.loseConnection=true);
   await enroll.click();
   await A.getByText(/No se pudo confirmar la asignación/).waitFor();
   assert.equal((await list("A")).sent.length,1);
   assert.ok(!await canRead("B",takes[1].path));
   const repeatId=await send(1);
   // A video with the right size but a different hash must never be shown.
   await refresh(B);
   await B.evaluate(()=>window.badClip=true);
   await expectRPC(B,"clip",()=>inbox.click());
   await B.getByText(/No se pudo verificar o reproducir el vídeo/).waitFor();
   assert.equal(await B.locator("main video").count(),0);
   assert.equal(await reviewed.count(),0);
   await read();
   await label(B,"Motivo").selectOption("framing");
   await notes.fill("Repetir con ambas manos dentro del encuadre.");
   await shot(B,button(B,"Solicitar otra toma"),"Pedir una corrección",
    "En otra tarea, elige Encuadre, escribe la observación y pulsa Solicitar otra toma.",
    "Tras confirmar, la persona que grabó recibe el motivo para repetir la grabación.");
   await click(B,"Solicitar otra toma");
   await saveDecision(repeatId,"repeat",1);
   await shot(A,A.getByText(/Repetir con ambas/).first(),"Recibir observaciones",
    "Consulta Enviadas y regresa al Estudio para preparar una grabación nueva.",
    "La toma devuelta no se incorpora al entrenamiento.");

   await attach(2,false);const rejectedId=await send(2);await read();
   await label(B,"Motivo").selectOption("meaning");
   await notes.fill("La intención propuesta no corresponde a la muestra de prueba.");
   await shot(B,button(B,"Rechazar"),"Rechazar una toma",
    "En una tercera tarea, elige el motivo, describe la discrepancia y pulsa Rechazar.",
    "Confirma la decisión para excluir la toma. No se concede permiso de entrenamiento.");
   await click(B,"Rechazar");
   await saveDecision(rejectedId,"rejected",2);

   // Leave the reviewer at the confirmation step, then withdraw from the other account.
   await attach(3,false);const revokedId=await send(3);await read();
   await gloss.fill("PAGO");
   await approve.click();
   await button(B,"Confirmar decisión").waitFor();
   const revoke=button(A,"Retirar consentimiento").first();
   await revoke.click();
   await shot(A,button(A,"Confirmar retiro"),"Retirar el consentimiento",
    "En Enviadas localiza la tarea pendiente y pulsa Retirar consentimiento. Revisa el aviso y confirma el retiro.",
    "Se interrumpen las nuevas lecturas del vídeo. La persona revisora no podrá aprobar la tarea.");
   await expectRPC(A,"revoke",()=>click(A,"Confirmar retiro"));
   assert.equal((await list("A")).sent.find(t=>t.id===revokedId).status,"revoked");
   assert.ok(!await canRead("B",takes[3].path));
   await click(B,"Confirmar decisión");
   await B.getByText(/No se pudo confirmar la operación/).waitFor();
   assert.equal((await list("A")).sent.find(t=>t.id===revokedId).status,"revoked");
   await refresh(B);
   assert.equal(await inbox.count(),0);
   await B.getByText("Bandeja actualizada.").waitFor();
   await shot(B,button(B,"Actualizar"),"Comprobar la retirada",
    "Si la cuenta retiró el permiso antes de confirmar, la decisión se rechaza. Pulsa Actualizar en Recibidas.",
    "El acceso a la toma retirada está cerrado y el historial conserva las decisiones anteriores.");
   assert.deepEqual(errors,[]);
   if(capture)writeFileSync(join(out,"E2E-"+width+".json"),JSON.stringify(steps,null,2),{flag:"wx"});
   console.log(width,"OK · cuentas independientes, consentimiento, asignación, revisión y retirada",steps.length);
  }catch(e){
   for(const context of sessions)for(const page of context.pages())
    console.error((await page.locator("main").innerText()).slice(-650));
   throw e;
  }finally{
   for(const context of sessions)await context.close();
   await db.close();
  }
 }
}finally{await browser.close()}
if(capture)console.log("MiB en capturas",(bytes/1048576).toFixed(2));

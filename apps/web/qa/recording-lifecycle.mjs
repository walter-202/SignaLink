// Run in apps/web after copy:onnxruntime-wasm with CHROMIUM and optional SIGNALINK_CAPTURE=1.
// MediaRecorder, quality gates, SQL, version export and reference classifiers run locally.
// Synthetic video and landmark fixtures do not demonstrate sign-language accuracy.
// The actual laboratory and shell exercise a private PostgreSQL instance.
// Auth and Storage transport are doubles. No request can reach an external service.
import {exercise} from "./recording-worker.mjs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import {setupCollaboration} from "./collaboration-db.mjs";

const capture=process.env.SIGNALINK_CAPTURE==="1";
const out=process.env.SIGNALINK_EVIDENCE_DIR||".";
if(capture)mkdirSync(out,{recursive:true});
// Only the detector is simulated. Decode the actual submitted WebM and
// derive a reproducible test pose from the colour of each frame.
const fakeDetector=`
export class BrowserLandmarkDetector {
 async initialize(){}
 close(){}
 async detect(video,timestampMs){
  const c=document.createElement("canvas");
  const ctx=c.getContext("2d");
  ctx.drawImage(video,0,0,1,1);
  const [r,g,b]=ctx.getImageData(0,0,1,1).data;
  if(Math.abs(r-b)<20)throw Error("Missing test signal");
  const pose=Array.from({length:33},(_,i)=>({x:.5+(i%3)*.05,y:.3+i/100,z:0,visibility:1}));
  const rightHand=Array.from({length:21},(_,i)=>({x:(r>b?.23:.63)+.02*(i%5),y:.45+.01*i,z:0}));
  return {pose,rightHand,leftHand:null,timestampMs};
 }
}`;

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
    is(){return this},lt(){return this},limit(){return {data:[]}},
    insert(input){filter.add=input;return this},update(input){filter.edit=input;return this},
    async single(){
     if(table==="studio_takes")return window.writeTake(filter);
     if(table==="studio_versions")return window.snapshot(filter.version);
     return {data:{can_review:window.viewer.reviewer,synthetic_qa:true}}},
    order(){return table==="studio_versions"?window.lookup(table):this},
    range(){return window.lookup(table)},
    in(){return window.lookup(table)},
    async maybeSingle(){
     if(table==="studio_takes")return {data:null};
     if(filter.user_id!==id)throw Error("Account mismatch");
     if(table==="staff_access"&&filter.is_active)return {data:{user_id:id}};
     if(table==="studio_members")return {data:{user_id:id,can_review:window.viewer.reviewer}};
     throw Error(table);
    }
   };
  },
  async rpc(name,args){
   const result=await window.sql(name,args);
   return result;
  },
  storage:{from(bucket){
   if(bucket!=="signalink-studio-qa")throw Error("Wrong bucket");
   return {async upload(path,blob,options){
    if(options.upsert)throw Error("Expected a new object");
    return window.storeClip(path,btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()))));
   },async download(path){
    const value=await window.readClip(path);
    if(!value)return {error:{message:"No access"}};
    const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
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

try{
 for(const width of [1440,390]){
  const mobile=width===390,height=mobile?844:900,errors=[],steps=[],sessions=[];
  const {db,users,takes,rpc,canRead,act}=await setupCollaboration({clips:[],ownerCanReview:true});
  try{
   const media=new Map();
   const bundle=await build({
    stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
     import {createRoot} from "react-dom/client";
     import Page from "./src/app/(workspace)/laboratorio/page";
     import AppShell from "./src/components/layout/AppShell";
     import Login from "./src/app/login/page";
     import {resample} from "./src/features/model-lab/training-inference";
     import {planDelivery} from "./src/features/model-lab/training-delivery";
     Object.assign(window,{resample,planDelivery});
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
     ctx.onResolve({filter:/\/browser-landmark-detector$/},()=>({namespace:"fixture",path:"synthetic"}));
     ctx.onResolve({filter:/^(next\/(link|navigation)|@\/lib\/supabase\/(server|config|client)|@\/components\/Pwa)$/},
      ()=>({namespace:"fixture",path:"adapter"}));
     ctx.onLoad({filter:/.*/,namespace:"fixture"},({path})=>({resolveDir:process.cwd(),loader:"tsx",contents:path==="adapter"?adapter:fakeDetector}));
    }}]
   });
   async function open(role){
    const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
     timezoneId:"America/La_Paz",locale:"es-BO",reducedMotion:"reduce"});
    sessions.push(context);
    await context.exposeFunction("writeTake",async ({add,edit,id,revision})=>{
     assert.equal(role,"A");
     if(add){
      const {participant,consent_ref,consent_confirmed,intent,batch,region,mime,bytes,duration_ms,sha256}=add;
      const [data]=await act(role,"insert into studio_takes(id,participant,consent_ref,consent_confirmed,intent,batch,region,mime,bytes,duration_ms,sha256) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *",
        [add.id,participant,consent_ref,consent_confirmed,intent,batch,region,mime,bytes,duration_ms,sha256]);
      return {data};
     }
     const [data]=await act(role,"update studio_takes set revision=$1,status=$2,intent=$3,region=$4 where id=$5 and revision=$6 returning *",
       [edit.revision,edit.status,edit.intent,edit.region,id,revision]);
     assert(data);takes.push({...data,path:users.A+"/"+data.id+".webm"});
     return {data};
    });
    await context.exposeFunction("storeClip",async(path,encoded)=>{
      assert(!media.has(path));
      await act(role,"insert into storage.objects(bucket_id,name) values ('signalink-studio-qa',$1)",[path]);
      media.set(path,encoded);
      return {};
    });
    await context.exposeFunction("snapshot",async version=>{
     const [data]=await act(role,"select payload from studio_versions where version=$1 and withdrawn_at is null",[version]);
     return {data};
    });
    await context.exposeFunction("sql",async(name,args)=>{
     assert.ok(["studio_collab","studio_cohort_status","studio_freeze_v2","studio_sample_page","studio_training_summary","studio_analyze_v2","studio_nn_enqueue","studio_nn_cancel","studio_nn_download"].includes(name));
     if(args?.p_features)args.p_features=JSON.stringify(args.p_features);
     const result=await rpc(role,name,args);
     if(result.error)console.log("QA",role,name,result.error.code);
     return result;
    });
    await context.exposeFunction("lookup",async table=>{
     const query={
      studio_takes:"select * from studio_takes where status='pending' order by created_at desc",
      studio_assessments:"select take_id,revision,run,frames,hands,motion,framing,passed,decision,gloss,reason,synthetic from studio_assessments",
      studio_nn_jobs:"select id,version,revision,synthetic,epochs,status,created_at,metrics,model_sha256,error,parent_id from studio_nn_jobs order by revision desc",
      studio_versions:"select version,created_at,items,withdrawn_at from studio_versions"
     }[table];
     assert.ok(query);
     return {data:await act(role,query)};
    });
    await context.exposeFunction("readClip",async path=>{
     return media.has(path)&&await canRead(role,path)?media.get(path):null;
    });
    const page=await context.newPage();
    page.setDefaultTimeout(6500);
    page.on("pageerror",error=>{errors.push(error.message);console.error(error.message)});
    await page.route("**/*",route=>{
     const url=new URL(route.request().url());
     if(url.origin==="http://localhost"&&["ort.wasm.min.mjs","ort-wasm-simd-threaded.mjs","ort-wasm-simd-threaded.wasm"].some(f=>url.pathname==="/onnxruntime/wasm/"+f))return route.fulfill({path:"public"+url.pathname,contentType:url.pathname.endsWith(".wasm")?"application/wasm":"text/javascript"});
     return route.request().url()==="http://localhost/login?redirectTo=/laboratorio"?
      route.fulfill({contentType:"text/html; charset=utf-8",body:'<!DOCTYPE html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>'}):route.abort();
    });
    await page.goto("http://localhost/login?redirectTo=/laboratorio");
    await page.evaluate(viewer=>window.viewer=viewer,{id:users[role],reviewer:true,email:role.toLowerCase()+"@example.invalid"});
    page.on("dialog",d=>d.accept());
    await page.evaluate(()=>{
     Object.defineProperty(navigator,"mediaDevices",{value:{async getUserMedia(options){
      if(options.audio!==false)throw Error("Audio forbidden");
      const c=document.createElement("canvas");
      c.width=480;c.height=270;
      const ctx=c.getContext("2d");let n=0;
      function draw(){
        ctx.fillStyle=window.number%2?"#164878":"#933d24";ctx.fillRect(0,0,480,270);
        ctx.fillStyle="white";ctx.font="bold 26px Arial";
        ctx.fillText("QA   /   TOMA "+(window.number+1),45,105);
        ctx.font="20px Arial";ctx.fillText("Señal sintética sin audio",45,148);
        ctx.fillRect(45,180,5*(n++%70)+5,6);
      }
      draw();
      const stream=c.captureStream(15);
      const t=setInterval(()=>stream.active?draw():clearInterval(t),70);
      return stream;
     }}});
    });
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
   const save=async(page,id,loc)=>{
    if(!capture)return;
    if(typeof loc==="string")loc=button(page,loc);
    await loc.first().evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    await page.waitForTimeout(180);
    const rect=await loc.first().boundingBox();
    assert(rect&&rect.y<height&&rect.y+rect.height>0);
    const name=id+"-"+width+".jpg";
    await page.screenshot({path:join(out,name),quality:72,animations:"disabled"});
    steps.push({id,name,focus:rect,role:page===A?"A":"B"});
   };
   const participants=await db.query(`select distinct on (split) participant,split from (
     select participant,case when bucket<80 then 'train' when bucket<90 then 'validation' else 'test' end split
     from (select participant,(('x'||substr(md5('lsb-v1/'||participant),1,6))::bit(24)::int%100) bucket
       from (select 'P-'||n as participant from generate_series(100,300)n) a) b
     ) c order by split,participant`);
   const ids=["train","validation","test"].map(split=>participants.rows.find(x=>x.split===split).participant);
   await login(A);await login(B);
   await click(B,"Tareas");
   await save(B,"01","Mostrar código");
   await click(B,"Mostrar código");
   const code=await B.getByTestId("review-code").innerText();
   await click(B,"Ocultar código");
   const share=label(A,"Autorizo la revisión externa"),train=label(A,"Autorizo el entrenamiento");
   const reviewed=label(B,"He revisado la toma");
   for(let i=0;i<6;i++){
    const snap=(p,id,l)=>i===0?save(p,id,l):Promise.resolve();
    await A.evaluate(n=>window.number=n,i);
    await click(A,"Estudio");
    await label(A,"Intención").selectOption(String(i%2));
    await label(A,"Participante").fill(ids[Math.floor(i/2)]);
    await label(A,"Consentimiento").fill("C-"+(500+i));
    await label(A,"Autorización registrada").check();
    await snap(A,"02",label(A,"Autorización registrada"));
    await click(A,"Activar cámara");
    await click(A,"Grabar");
    await A.waitForTimeout(920);
    await snap(A,"03","Detener");
    await click(A,"Detener");
    await snap(A,"04","Guardar en QA");
    await click(A,"Guardar en QA");
    await A.getByText(/Toma guardada en QA/).first().waitFor();
    const t=takes[i];
    assert.equal(t.status,"pending");
    assert.equal(createHash("sha256").update(Buffer.from(media.get(t.path),"base64")).digest("hex"),t.sha256);
    await snap(A,"05",A.getByTestId("studio-row"));
    await click(A,"Revisión");
    await snap(A,"06","Analizar con MediaPipe");
    await click(A,"Analizar con MediaPipe");
    await button(A,"Ir a Tareas").waitFor();
    await snap(A,"07",A.getByText("Calidad suficiente"));
    const [q]=await act("A","select frames,hands,framing,passed from studio_assessments where take_id=$1",[t.id]);
    assert(q.passed&&q.frames>=5);
    assert(!await canRead("B",t.path));
    await click(A,"Ir a Tareas");
    await click(A,"Asignar toma");
    await label(A,"Toma para revisión").selectOption(t.id);
    await snap(A,"08",label(A,"Toma para revisión"));
    await label(A,"Código del revisor").fill(code);
    assert(await button(A,"Asignar tarea").isDisabled());
    await share.check();await train.check();
    await snap(A,"09","Asignar tarea");
    await click(A,"Asignar tarea");
    await A.getByText(/Tarea asignada/).first().waitFor();
    await snap(A,"10",A.getByText(/Tarea asignada/));
    assert(await canRead("B",t.path));
    assert(!await canRead("C",t.path));
    await click(B,"Actualizar");
    await snap(B,"11","Abrir toma");
    await click(B,"Abrir toma");
    const video=B.locator("main video");
    await video.waitFor();assert(await reviewed.isDisabled());
    await video.evaluate(v=>v.play());
    await snap(B,"12",video);
    await B.waitForFunction(()=>document.querySelector("main video")?.ended);
    await reviewed.check();
    await label(B,"Glosa LSB").fill(i%2?"QA-AZUL":"QA-ROJO");
    await snap(B,"13","Aprobar glosa");
    await click(B,"Aprobar glosa");
    await snap(B,"14","Confirmar decisión");
    await click(B,"Confirmar decisión");
    await B.getByText(/Decisión guardada/).first().waitFor();
    assert(!await canRead("B",t.path));
    await click(A,"Actualizar");
    await A.getByText(/Aprobad/).first().waitFor();
    await snap(A,"15",A.getByText(/Aprobad/));
    console.log(width,"approved",i+1,q.frames);
   }
   await click(A,"Datasets");
   await A.getByText("6 tomas aptas",{exact:true}).waitFor();
   await save(A,"16","Crear versión");
   await click(A,"Crear versión");
   await button(A,"Descargar v1").waitFor();
   await save(A,"17","Descargar v1");
   const [download]=await Promise.all([A.waitForEvent("download"),click(A,"Descargar v1")]);
   const version=JSON.parse(readFileSync(await download.path(),"utf8"));
   await download.delete();
   assert(version.synthetic&&!version.trainingAllowed);
   assert.equal(version.samples.length,6);
   const digest=version.samples.map(x=>x.sha256).sort();
   assert.deepEqual(digest,takes.map(t=>t.sha256).sort());
   assert.equal(new Set(digest).size,6);
   const samples=version.samples.map(s=>{
     const n=takes.findIndex(t=>t.sha256===s.sha256);
     assert.equal(s.split,["train","validation","test"][Math.floor(n/2)]);
     assert.equal(s.gloss,n%2?"QA-AZUL":"QA-ROJO");
     assert.equal(s.timeMs.length,s.frames);
     assert.equal(s.features.length,s.frames);
     assert(s.features.every(row=>row.length===138&&row.every(Number.isFinite)));
     return {number:n+1,split:s.split,frames:s.frames,sha256:s.sha256,gloss:s.gloss};
   }).sort((a,b)=>a.number-b.number);
   await click(A,"Entrenamiento");
   await save(A,"18",label(A,"Dataset"));
   await click(A,"Participantes");
   await save(A,"19",A.getByText(ids[0],{exact:true}));
   await click(A,"Modelos");
   await click(A,"Comparar modelos");
   const results=A.getByTestId("results");
   await results.waitFor();
   assert.equal(await A.getByTestId("model-score").count(),2);
   await A.getByTestId("temporal-score").waitFor();
   await save(A,"20",results);
   const scores=await results.innerText();
   await click(A,"Red neuronal");
   await A.getByText("Sin trabajos en esta página.").waitFor();
   const objective=A.getByLabel("Objetivo de entrenamiento");
   await objective.selectOption("pilot");
   assert(await button(A,"Poner en cola").isDisabled());
   await save(A,"20b",A.getByText(/Piloto pendiente/));
   await objective.selectOption("experiment");
   assert(await button(A,"Poner en cola").isEnabled());
   await save(A,"21","Poner en cola");
   await click(A,"Poner en cola");
   await button(A,"Cancelar trabajo").waitFor();
   const [job]=await act("A","select id,status,version,synthetic from studio_nn_jobs");
   assert(job.synthetic&&job.version===1&&job.status==="queued");
   await save(A,"22","Cancelar trabajo");
   const trained=await exercise({page:A,rpc,job,version,save,act});
   console.log(width,trained.sha,trained.bytes,trained.metrics.parity_max_abs);
   await click(A,"Tareas");
   await click(A,"Enviadas");
   await button(A,"Retirar consentimiento").first().click();
   await save(A,"23","Confirmar retiro");
   await click(A,"Confirmar retiro");
   await A.getByText(/Consentimiento retirado/).first().waitFor();
   await click(A,"Datasets");
   await A.getByText("Retirada",{exact:true}).waitFor();
   await save(A,"24",A.getByText("Retirada",{exact:true}));
   assert.equal(await button(A,"Descargar v1").count(),0);
   const [old]=await act("A","select withdrawn_at is not null as retired from studio_versions where version=1");
   assert(old.retired);
   const [withdrawn]=await act("A","select status from studio_nn_jobs where id=$1",[job.id]);
   assert.equal(withdrawn.status,"withdrawn");
   assert((await rpc("A","studio_nn_download",{p_id:job.id})).error);
   assert.equal((await db.query("select job_id from studio_nn_models where job_id=$1",[job.id])).rows.length,0);
   const reread=await rpc("A","studio_sample_page",{p_version:1,p_offset:0,p_limit:32});
   assert(reread.error);
   assert.deepEqual(errors,[]);
   if(capture)writeFileSync(join(out,"trace-"+width+".json"),JSON.stringify({steps,samples,scores,trained,retired:true,job:withdrawn.status,pilotBlocked:true}));
   console.log(width,"OK",scores);
  }catch(error){
    console.error("Lifecycle check failed",width,steps.at(-1)?.id);
    throw error;
  }finally{
    await Promise.all(sessions.map(c=>c.close()));
    await db.close();
  }
 }
}finally{await browser.close()}

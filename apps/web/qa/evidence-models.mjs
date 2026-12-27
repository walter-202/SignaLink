// Local QA. Run from apps/web after copy:onnxruntime-wasm. Registry RPC runs in PGlite. Other Supabase data and auth are simulated.
import {setupRegistry} from "./registry-permissions.mjs";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import { observe, styles } from "./capture-steps.mjs";
import assert from "node:assert/strict";

// Three deterministic ONNX graphs, opset 13. ReduceMean over time then MatMul.
// Encoding this tiny fixture directly keeps PyTorch and ONNX tooling out of web QA.
function graph(columns,second,corrected=false){
 const cat=(...args)=>Buffer.concat(args);
 const vint=n=>Buffer.from(n<128?[n]:[128+(n%128),...vint(Math.floor(n/128))]);
 const num=(k,n)=>cat(vint(k*8),vint(n));
 const buf=(k,x)=>{const b=Buffer.from(x);return cat(vint(k*8+2),vint(b.length),b)};
 const info=(name,shape)=>cat(buf(1,name),buf(2,buf(1,cat(num(1,1),
  buf(2,cat(...shape.map(n=>buf(1,num(1,n)))))))));
 const weights=Buffer.alloc(138*columns*4);
 for(let i=0;i<columns;i++)weights.writeFloatLE(corrected&&i<42?3:1,4*(i*columns+(second?columns-1-i:i)));
 const W=cat(num(1,138),num(1,columns),num(2,1),buf(8,"W"),buf(9,weights));
 const reduce=cat(buf(1,"input"),buf(2,"mean"),buf(4,"ReduceMean"),
  buf(5,cat(buf(1,"axes"),num(8,1),num(20,7))),
  buf(5,cat(buf(1,"keepdims"),num(3,0),num(20,2))));
 const project=cat(buf(1,"mean"),buf(1,"W"),buf(2,"logits"),buf(4,"MatMul"));
 return cat(num(1,9),buf(7,cat(buf(1,reduce),buf(1,project),buf(2,"synthetic"),
  buf(5,W),buf(11,info("input",[1,30,138])),buf(12,info("logits",[1,columns])))),buf(8,num(2,13)));
}
const models=[graph(42,false),graph(44,true),graph(44,true,true)].map(bytes=>({
 sha:createHash("sha256").update(bytes).digest("hex"),encoded:bytes.toString("base64")
}));
const mock=`
export const useOffline=()=>false;
export default function Link(props){return <a {...props}/>}
export const usePathname=()=>"/laboratorio";
export const useRouter=()=>({refresh(){}});
import {basic} from "./src/features/model-lab/training-bank";
const labels=[...basic,"YO","TURNO"];
const samples=[];
for(const [p,region] of ["LP","CB","SC"].entries())for(const [i,gloss] of labels.entries()){
 const vector=Array(138).fill(0);
 vector[i]=1;
 // Force one previously correct basic sign to become TURNO in the new model.
 if(p===0&&gloss==="HOLA")vector[43]=2;
 samples.push({participant:"P-99"+p,region,gloss,sha256:(samples.length+1).toString(16).padStart(64,"0"),
  split:"test",features:Array(5).fill(vector),timeMs:[0,25,60,90,120]});
}
const source=["train","validation"].map((split,i)=>({...samples[i],split,participant:"P-00"+i,sha256:String(i+5).repeat(64)}));
samples.push(...source);
const state=window.qa={requests:0};
const raw=window.models;
const jobs=[0,1,2].map(i=>({id:"01000000-0000-4000-8000-00000000000"+i,revision:i+5,version:i?2:1,synthetic:true,parent_id:i?"01000000-0000-4000-8000-000000000000":null,
 model_sha256:raw[i].sha,metrics:{architecture:"temporal-conv-16/v1",labels:i?[...labels].reverse():basic,
 ...(i?{parent_revision:5,parent_sha256:raw[0].sha}:{})}}));
function rows(version){return structuredClone(version===3?samples:source)}
export function createClient(){
 return {
  auth:{async getUser(){return {data:{user:{id:"01000000-0000-4000-8000-000000000008"}}}}},
  from(table){
   const where={};
   return {
    select(){return this},eq(k,v){where[k]=v;return this},is(){return this},
    order(){return table==="studio_versions"?Promise.resolve({data:[{version:3}]}):this},
    async limit(){return {data:[...jobs].reverse()}},
    async maybeSingle(){
     return {data:jobs.find(j=>j.id===where.id)};
    },
    async single(){return {data:{payload:{schema:"signalink-lsb-138/v2",version:3,synthetic:true,
      samples:rows(3).map(({features,...r})=>r)}}}}
   }
  },
  async rpc(name,p){
   if(name==="studio_registry_qa")return window.registryCall(p);
   if(name==="studio_training_summary")return {data:{version:p.p_version,synthetic:true,
    samples:rows(p.p_version).map(({features,...r})=>r)}};
   if(name==="studio_sample_page")return {data:rows(3).slice(p.p_offset,p.p_offset+p.p_limit)};
   if(name==="studio_nn_download"){
    state.requests++;
    return {data:raw[Number(p.p_id.slice(-1))].encoded};
   }
   throw Error(name);
  }
 };
}
`;
const bundle=await build({
 stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
 import {createRoot} from "react-dom/client";
 import Lab from "./src/features/model-lab/Lab";
 import AppShell from "./src/components/layout/AppShell";
 createRoot(document.getElementById("root")).render(<AppShell showLab><Lab studioEnabled canReview/></AppShell>);`},
 external:["@mediapipe/tasks-vision"],bundle:true,write:false,outfile:"app.js",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"',"process.env":"{}"},
 plugins:[{name:"qa",setup(ctx){
  ctx.onResolve({filter:/^(next\/(navigation|link)|@\/lib\/supabase\/client|@\/components\/Pwa)$/},()=>({path:"client",namespace:"qa"}));
  ctx.onLoad({filter:/.*/,namespace:"qa"},()=>({resolveDir:process.cwd(),loader:"tsx",contents:mock}));
 }}]
});
const db=await setupRegistry();
const owner="01000000-0000-4000-8000-000000000008";
async function seed(){
 await db.exec("reset role");
 const labels=[..."ABCDEFGHIJKL","LL",..."MNÑOPQRSTUVWXYZ123456789","10","HOLA","BUENOS DIAS","GRACIAS","POR FAVOR"];
 const all=[...labels,"YO","TURNO"];
  await db.query("insert into studio_members values ($1,true,true)",[owner]);
  await db.query("insert into staff_access values ($1,true)",[owner]);
  for(const version of [1,2,3]){
   const samples=version===3?all.flatMap(gloss=>[0,1,2].map(i=>({participant:"P-99"+i,gloss,split:"test"}))):[{split:"train"}];
   const payload={version,schema:"signalink-lsb-138/v2",trainingAllowed:false,synthetic:true,samples};
   await db.query("insert into studio_versions values ($1,$2,null,$3,$4,true)",[owner,version,samples.length,payload]);
  }
 for(const [i,m] of models.entries()){
  const job="01000000-0000-4000-8000-00000000000"+i;
  await db.query("insert into studio_nn_jobs(id,owner_id,version,revision,synthetic,epochs,status,metrics,model_sha256) values ($1,$2,$3,$4,true,1,'succeeded',$5,$6)",
    [job,owner,i?2:1,i+5,{architecture:"temporal-conv-16/v1",labels:i?[...all].reverse():labels},m.sha]);
  await db.query("insert into studio_nn_models values($1,decode($2,'base64'))",[job,m.encoded]);
 }
}
await seed();
async function registryCall(p){
 try{
  assert.equal(p.p_account,owner);
  return await db.transaction(async tx=>{
   await tx.exec("set local role authenticated");
   await tx.query("select set_config('test.uid', $1, true)", [owner]);
   const r=await tx.query("select studio_registry_qa($1,$2,$3,$4) as result",[p.p_account,p.p_seal,p.p_expected,p.p_change]);
   return {data:r.rows[0].result};
  });
 }catch(e){if(e.message!=="Registry conflict")console.error(e.message);return {error:{message:e.message}}}
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const height=width===1440?900:844;
  const context=await browser.newContext({viewport:{width,height},isMobile:width===390,hasTouch:width===390,timezoneId:"America/La_Paz",locale:"es-BO",reducedMotion:"reduce"});
  await db.exec("truncate studio_training_registry"); // private in-memory database only
  await context.exposeFunction("registryCall",registryCall);
  const page=await context.newPage();
  const errors=[];
  page.setDefaultTimeout(12000);
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  page.on("console",e=>{if(e.type()==="error")console.error(e.text().slice(0,170))});
  await page.context().route("**/*",route=>{
   const url=new URL(route.request().url());
   if(url.origin!=="http://localhost")return route.abort();
   if(url.pathname==="/")return route.fulfill({contentType:"text/html; charset=utf-8",body:
   '<!DOCTYPE html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>'});
   if(!["/evaluation-worker-v2.mjs","/evaluation-runtime-v1.mjs",...["ort.wasm.min.mjs","ort-wasm-simd-threaded.mjs","ort-wasm-simd-threaded.wasm"].map(f=>"/onnxruntime/wasm/"+f)].includes(url.pathname))return route.abort();
   return route.fulfill({path:"public"+url.pathname,contentType:url.pathname.endsWith(".wasm")?"application/wasm":"text/javascript"});
  });
  await page.goto("http://localhost/");
  await page.evaluate(m=>window.models=m,models);
  await page.addStyleTag({content:styles(bundle)});
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js")).text});
  await page.getByRole("button",{name:"Entrenamiento",exact:true}).click();
  const button=name=>page.getByRole("button",{name,exact:true});
  const { evidence, finish } = observe(page, "M", 9, "E2E-modelos", { viewportOnly: true });
  await evidence("M01",button("Banco LSB"),"Revisión","Abrir Banco LSB","En Laboratorio → Entrenamiento verifica el dataset seleccionado y pulsa Banco LSB.","El banco reúne las tomas reservadas para medir las dos revisiones con los mismos ejemplos.");
  await button("Banco LSB").click();
  await evidence("M02",button("Fijar banco"),"Revisión","Fijar el banco","Pulsa Fijar banco y guarda el manifiesto para repetir el ensayo.","Se comprueban las 132 tomas de prueba y se calcula su huella. No se descarga ningún vídeo.");
  await button("Fijar banco").click();
  const pair=async index=>{
   await page.getByLabel("Base",{exact:true}).selectOption("01000000-0000-4000-8000-000000000000");
   await page.getByLabel("Candidata",{exact:true}).selectOption("01000000-0000-4000-8000-00000000000"+index);
  };
  await pair(1);
  await button("Guardar manifiesto").waitFor();
  const registry=page.getByTestId("registry");
  await evidence("M03",button("Comparar modelos"),"Revisión","Comparar r5 y r6","Elige r5 como Base y r6 como Candidata. Pulsa Comparar modelos.","Se verifican los pesos de ambos modelos y se ejecutan las inferencias ONNX en el navegador.");
  await button("Comparar modelos").click();
  await registry.getByText(/pérdidas básicas en HOLA/).waitFor();
  assert.ok(await button("Promover r6 en QA").isDisabled());
  await evidence("M04",registry.getByText(/pérdidas básicas en HOLA/),"Revisión","Detectar la pérdida de HOLA","Comprueba por qué la candidata está bloqueada. Vuelve al selector y elige r7 para repetir la comparación.","Aunque r6 subió de 126 a 131 aciertos, perdió un HOLA. Se conserva la base.");
  await pair(2);
  await button("Comparar modelos").click();
  await button("Promover r7 en QA").click();
  await evidence("M05",button("Confirmar promoción"),"Revisión","Promover r7","Tras revisar la cobertura y las medidas, pulsa Promover r7 en QA y confirma la promoción.","En el ensayo sintético r7 llega a 132 aciertos y conserva lo básico. Se inicia la prueba en el 10 % de los navegadores de la cuenta.");
  await button("Confirmar promoción").click();
  await registry.getByText("Referencia central · r7").waitFor();
  await evidence("M06",button("Ampliar al 50 %"),"Revisión","Ampliar o pausar la prueba","Comprueba la etapa y confirma cada ampliación. Puedes pausar la distribución y reanudarla al 10 %.","Solo participan los navegadores del grupo seleccionado. No se cambia el modelo de Atención.");
  async function stage(name,caption){
   await button(name).click();await button("Confirmar etapa").click();
   await registry.getByRole("heading",{name:"Distribución de prueba · "+caption}).waitFor();
  }
  await stage("Ampliar al 50 %","50 %");
  await stage("Pausar distribución","Pausada");
  assert.equal(await button("Probar en este dispositivo").count(),0);
  await stage("Reanudar al 10 %","10 %");
  await stage("Ampliar al 50 %","50 %");
  await stage("Ampliar al 100 %","100 %");
  await page.getByLabel("Nivel de prueba").selectOption("jobs");
  await registry.getByText(/Cobertura parcial/).waitFor();
  const count=await page.evaluate(()=>window.qa.requests);
  await button("Probar en este dispositivo").click();
  await registry.getByText(/Prueba completada · 1 · Básico/).waitFor();
  assert.equal(await page.evaluate(()=>window.qa.requests),count+1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await evidence("M07",button("Probar en este dispositivo"),"Revisión","Probar el nivel solicitado","Al llegar al 100 % de la prueba, elige Profesiones y pulsa Probar en este dispositivo. Revisa el nivel resultante y las mediciones locales.","Esta revisión solo cubre Básico. Faltan once señas para Profesiones. El resultado corresponde al navegador de QA.");
  await button("Volver a r5").click();
  await evidence("M08",button("Confirmar reversión"),"Revisión","Volver a r5","Pulsa Volver a r5. Antes de confirmar comprueba que deseas recuperar esa versión.","Se comprueba que r5 sigue disponible y se detienen las pruebas nuevas.");
  await button("Confirmar reversión").click();
  await registry.getByText("Referencia central · r5").waitFor();
  await registry.locator("summary").filter({hasText:"Historial central"}).click();
  await evidence("M09",button("Descargar historial"),"Revisión","Consultar el historial","Abre Historial central y pulsa Descargar historial para guardar la evidencia de los cambios.","El registro muestra la promoción, las etapas, la pausa y la reversión. La última referencia vuelve a ser r5.");
  const [f]=await Promise.all([page.waitForEvent("download"),button("Descargar historial").click()]);
  const history=JSON.parse(readFileSync(await f.path(),"utf8"));
  assert.deepEqual(history.events.map(e=>e.share),[10,50,0,10,50,100,0]);
  assert.equal(history.events[0].evidence.after,132);
  assert.ok(!JSON.stringify(history).includes("P-99"));
  assert.deepEqual(errors,[]);
  finish();
  await context.close();
 }
}finally{await browser.close();await db.close()}

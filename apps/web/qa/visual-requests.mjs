// Offline integration test. Synthetic vectors exercise the actual local classifier.
// Simulate the real-cohort permission branch ONLY in memory. No network or real camera.
import assert from "node:assert/strict";
import {build} from "esbuild";
import {chromium} from "playwright-core";

const mock=`
import {levels} from "./src/features/sign-recognition/application/recognition-levels";
const basic=levels.basic.labels.filter(x=>x!==" ");
const labels=[...basic,"TURNO"];
const samples=[];
function sample(gloss,split,x,participant,intent){
 samples.push({gloss,split,participant,intent,region:"LP",sha256:(samples.length+1).toString(16).padStart(64,"0"),
   features:[Array(138).fill(x),Array(138).fill(x)],timeMs:[0,40]});
}
const versions={};
function seal(version){versions[version]={version,schema:"signalink-lsb-138/v1",trainingAllowed:true,synthetic:false,samples:[...samples]}}
for(const [i,g] of basic.entries()){
 sample(g,"train",i*4,"P-001",4);
 sample(g,"validation",i*4+.25,"P-002",1);
 sample(g,"test",i*4+.25,"P-003",2);
}
seal(1);
const x=basic.indexOf("HOLA")*4;
sample("TURNO","train",x+.25,"P-001",0);
sample("TURNO","validation",x+.8,"P-002",0);
sample("TURNO","test",x+.8,"P-003",0);
seal(2);
sample("TURNO","train",x+1.35,"P-004",0);
seal(3);
const classes=labels.map(label=>({label,n:1,errors:label==="TURNO"?1:0,
 uncertainty:label==="HOLA"?.8:.01,priority:label==="TURNO"?.6535:label==="HOLA"?.28:.0035,
 confused_with:label==="TURNO"?"HOLA":null}));
const job={id:"r9",revision:9,status:"succeeded",version:3,epochs:10,synthetic:false,
 created_at:"2026-12-27T00:00:00Z",model_sha256:"a".repeat(64),parent_id:null,
 metrics:{labels,active:{policy:"validation/v1",classes},validation:labels.length,test:labels.length,
 train:labels.length+1,accuracy:.95,loss:.1,macro_f1:.94,parity_max_abs:1e-7}};
window.state={calls:0,uploads:0,retired:false,synthetic:false,stale:false,saved:null};
export function createClient(){
 const state=window.state;
 return {
  async rpc(name,{p_version}){
    if(name!=="studio_training_summary")throw Error(name);
    const payload=versions[p_version];
    return {data:state.retired?null:{...payload,synthetic:state.synthetic,
      samples:payload.samples.map(({features,timeMs,...meta})=>meta)}};
  },
  storage:{from:()=>({upload:async(path,blob)=>{
    if(!blob.size||!blob.type.startsWith("video/"))throw Error("missing video");
    state.uploads++;return {};
  }})},
  from(table){
    let filter={},input={};
    return {
      select(){return this},is(){return this},eq(k,v){filter[k]=v;return this},lt(){return this},
      order(){return table==="studio_versions"?Promise.resolve({data:[3,2,1].map(version=>({version}))}):this},
      in(k,ids){return {is:async()=>({data:ids.map(version=>({version}))})}},
      async range(){return {data:table==="studio_nn_jobs"?[{...job,synthetic:state.synthetic}]:[]}},
      async limit(){return {data:[]}},
      async maybeSingle(){
       if(table==="studio_takes")return {data:null};
       return {data:state.stale?null:job};
      },
      insert(row){input={...row,status:"uploading",revision:1,owner_id:"test",created_at:new Date().toISOString()};return this},
      update(row){input={...state.saved,...row};return this},
      async single(){
       if(table==="studio_versions")return {data:{payload:versions[filter.version]}};
       state.saved=input;return {data:input};
      }
    }
  }
 };
}
`;
const bundle=await build({
 stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
 import {createRoot} from "react-dom/client";
 import Lab from "./src/features/model-lab/Lab";
 import {learningRun} from "./src/features/model-lab/training-learning";
 import {requests,basicCheck} from "./src/features/model-lab/training-requests";
 window.helpers={learningRun,requests,basicCheck};
 createRoot(document.getElementById("root")).render(<Lab studioEnabled canReview/>);`},
 bundle:true,write:false,outfile:"app.js",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
 plugins:[{name:"isolated",setup(ctx){
  ctx.onResolve({filter:/^@\/lib\/supabase\/client$|^@\/components\/Pwa$|^\.\/quality$/},args=>({path:args.path,namespace:"qa"}));
  ctx.onLoad({filter:/.*/,namespace:"qa"},args=>({resolveDir:process.cwd(),contents:
   args.path.endsWith("client")?mock:args.path.endsWith("Pwa")?"export const useOffline=()=>false":
   "export async function analyze(){throw Error('Outside this test')}" }));
 }}]
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  page.on("dialog",dialog=>dialog.accept());
  page.setDefaultTimeout(5500);
  await page.route("**/*",route=>route.request().url()==="http://localhost/"?
    route.fulfill({contentType:"text/html; charset=utf-8",body:'<meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;padding:12px;font:15px Arial;color:#17334a}button,select,input{font:inherit}header{padding:10px;background:#fff2db;text-align:center}main{max-width:1190px;margin:auto}</style><header>QA aislada · Datos y cámara simulados</header><main id="root"></main>'}):route.abort());
  await page.goto("http://localhost/");
  await page.evaluate(()=>{
   Object.defineProperty(navigator,"mediaDevices",{value:{async getUserMedia(opts){
    if(opts.audio!==false)throw Error("audio");
    window.state.calls++;
    const canvas=document.createElement("canvas");
    canvas.width=320;canvas.height=240;
    const ctx=canvas.getContext("2d");
    const stream=canvas.captureStream(20);
    const timer=setInterval(()=>{
      if(!stream.active){clearInterval(timer);return}
      ctx.fillStyle="#164360";ctx.fillRect(0,0,320,240);
      ctx.fillStyle="white";ctx.fillText("QA "+performance.now(),80,100);
    },50);
    return stream;
   }}});
  });
  await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".css")).text});
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js")).text});
  const button=name=>page.getByRole("button",{name,exact:true});
  const label=name=>page.getByLabel(name,{exact:!["Seña por reforzar","Situación para grabar"].includes(name)});
  const req=page.getByRole("region",{name:"Solicitud de nuevas tomas"});
  const shot=async name=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+" overflow");
    if(process.env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:name+"-"+width+".png",fullPage:true});
  };
  const camera=button("Activar cámara"),open=button("Preparar en el estudio");
  await button("Entrenamiento").click();
  const hiddenLoss=await page.evaluate(()=>{
   const {learningRun,requests}=window.helpers;
   // One old hit replaced by a different one. The total stays at 1/2.
   const rows=[["train","HOLA",0],["train","A",4],["validation","HOLA",1],
     ["validation","HOLA",6],["train","HOLA",12]].map(([split,gloss,x],i)=>({
       split,gloss,participant:"P-00"+i,sha256:String(i).padStart(64,"0"),features:[Array(138).fill(x)]
     }));
   const run=learningRun(rows,rows.slice(0,4));
   run.append(rows);
   const item=run.finish(1).priorities.find(p=>p.label==="HOLA");
   const result=requests([{split:"test",gloss:"A",intent:1}],
     [{label:" ",errors:1,n:1,priority:1},{label:"A",errors:1,n:1,priority:1}]);
   return [item.before,item.after,item.lost,item.regression,result.length,result[0].options.length];
  });
  assert.deepEqual(hiddenLoss,[1,1,1,true,1,0]);
  await button("Aprendizaje").click();
  await label("Dataset").selectOption("2");
  await button("Calcular prioridades").click();
  const report=page.getByTestId("basic-report");
  await report.getByText(/Se perdieron aciertos en HOLA/).waitFor();
  assert.match(await report.innerText(),/42 de 42/);

  assert.equal(await label("Seña por reforzar").inputValue(),"HOLA");
  assert.deepEqual(await label("Situación para grabar").locator("option").allTextContents(),["Selecciona la situación","Pedir ayuda"]);
  await label("Dataset").selectOption("3");
  await button("Calcular prioridades").click();
  await report.getByText(/Sin caídas detectadas/).waitFor();
  assert.match(await report.innerText(),/42 de 42/);
  assert.equal(await req.count(),0);
  await button("Red neuronal").click();
  await req.waitFor();
  assert.equal(await label("Seña por reforzar").inputValue(),"HOLA");
  assert.ok(await open.isDisabled());
  await label("Situación para grabar").selectOption("4");
  await label("Seña por reforzar").selectOption("TURNO");
  assert.ok(await open.isDisabled());
  await label("Situación para grabar").selectOption("0");
  assert.match(await req.innerText(),/1 error en 1 validación/);
  await shot("Visual");
  if(process.env.SIGNALINK_CAPTURE==="1")await req.screenshot({path:"Solicitud-"+width+".png"});
  await open.click();
  await camera.waitFor();
  assert.equal(await label("Intención").inputValue(),"0");
  assert.ok(await label("Intención").isDisabled());
  assert.equal(await page.evaluate(()=>window.state.calls),0);
  await label("Participante").fill("P-002");
  await label("Consentimiento").fill("C-099");
  assert.ok(await camera.isDisabled());
  await label("Autorización registrada").check();
  await camera.click();
  await page.getByText(/reservado para validación/).waitFor();
  await label("Participante").fill("P-099");
  assert.ok(await camera.isDisabled());
  await label("Autorización registrada").check();
  await page.evaluate(()=>window.state.stale=true);
  await camera.click();
  await page.getByText(/verificar la solicitud/).waitFor();
  assert.equal(await page.evaluate(()=>window.state.calls),0);
  await page.evaluate(()=>window.state.stale=false);
  await camera.click();
  await button("Grabar").click();
  await page.getByText(/Grabando.*00:01/).waitFor();
  await button("Detener").click();
  await button("Guardar en QA").waitFor();
  await page.evaluate(()=>window.state.retired=true);
  await button("Guardar en QA").click();
  await page.getByText(/verificar la solicitud/).waitFor();
  assert.equal(await page.evaluate(()=>window.state.uploads),0);
  await page.evaluate(()=>window.state.retired=false);
  await button("Guardar en QA").click();
  await page.getByTestId("studio-row").waitFor();
  const state=await page.evaluate(()=>window.state);
  assert.equal(state.uploads,1);
  assert.equal(state.saved.status,"pending");
  assert.equal(state.saved.intent,0);
  assert.equal(state.saved.consent_confirmed,true);
  assert.equal(state.saved.gloss,undefined);
  assert.doesNotMatch(await page.getByTestId("studio-row").innerText(),/Invalid Date/);
  await shot("Estudio");
  await page.evaluate(()=>window.state.synthetic=true);
  await button("Entrenamiento").click();
  await button("Red neuronal").click();
  await label("Situación para grabar").selectOption("4");
  assert.ok(await open.isDisabled());
  assert.deepEqual(errors,[]);
  console.log(width,"OK · 42 básicas, retroceso y recuperación, consentimiento, retiro, vídeo sintético pendiente, aislamiento");
  await page.close();
 }
}finally{await browser.close()}

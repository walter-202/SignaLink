// Local QA. Run from apps/web after copy:onnxruntime-wasm. Registry RPC runs in PGlite. Other Supabase data and auth are simulated.
import {setupRegistry} from "./registry-permissions.mjs";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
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
const state=window.qa={mode:"",requests:0};
const raw=window.models;
const jobs=[0,1,2].map(i=>({id:"01000000-0000-4000-8000-00000000000"+i,revision:i+5,version:i?2:1,synthetic:true,parent_id:i?"01000000-0000-4000-8000-000000000000":null,
 model_sha256:raw[i].sha,metrics:{architecture:"temporal-conv-16/v1",labels:i?[...labels].reverse():basic,
 ...(i?{parent_revision:5,parent_sha256:raw[0].sha}:{})}}));
function rows(version){
 const values=structuredClone(version===3?samples:source);
 if(version===1&&state.mode==="person")values[0].participant="p-990 ";
 if(version===2&&state.mode==="hash")values[1].sha256=samples[0].sha256;
 if(version===3&&state.mode==="drift")values[0].features[0][0]=5;
 if(version===3&&state.mode==="order")values.reverse();
 return values;
}
export function createClient(){
 return {
  auth:{async getUser(){return {data:{user:{id:state.mode==="other"?"01000000-0000-4000-8000-000000000009":"01000000-0000-4000-8000-000000000008"}}}}},
  from(table){
   const where={};
   return {
    select(){return this},eq(k,v){where[k]=v;return this},is(){return this},
    order(){return table==="studio_versions"?Promise.resolve({data:[{version:3}]}):this},
    async limit(){return {data:[...jobs].reverse()}},
    async maybeSingle(){
     if(state.mode==="withdrawn"&&where.id==="01000000-0000-4000-8000-000000000002"||state.mode==="noBase"&&where.id==="01000000-0000-4000-8000-000000000000")return {data:null};
     if(state.mode==="stale"&&state.requests>=2)return {data:null};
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
    return {data:state.mode==="bytes"?"YWJj":raw[Number(p.p_id.slice(-1))].encoded};
   }
   throw Error(name);
  }
 };
}
`;
const bundle=await build({
 stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
 import {createRoot} from "react-dom/client";
 import Training from "./src/features/model-lab/Training";
 import {inspect,summarize,independent} from "./src/features/model-lab/training-bank";
 import {assess,loadLedger} from "./src/features/model-lab/training-registry";
 window.checks={inspect,summarize,independent,assess,loadLedger};
 createRoot(document.getElementById("root")).render(<Training/>);`},
 bundle:true,write:false,outfile:"app.js",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
 plugins:[{name:"qa",setup(ctx){
  ctx.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:"client",namespace:"qa"}));
  ctx.onLoad({filter:/.*/,namespace:"qa"},()=>({resolveDir:process.cwd(),contents:mock}));
 }}]
});
const db=await setupRegistry();
const owner="01000000-0000-4000-8000-000000000008",other="01000000-0000-4000-8000-000000000009";
async function seed(){
 await db.exec("reset role");
 const labels=[..."ABCDEFGHIJKL","LL",..."MNÑOPQRSTUVWXYZ123456789","10","HOLA","BUENOS DIAS","GRACIAS","POR FAVOR"];
 const all=[...labels,"YO","TURNO"];
 for(const id of [owner,other]){
  await db.query("insert into studio_members values ($1,true,true)",[id]);
  await db.query("insert into staff_access values ($1,true)",[id]);
  for(const version of [1,2,3]){
   const samples=version===3?all.flatMap(gloss=>[0,1,2].map(i=>({participant:"P-99"+i,gloss,split:"test"}))):[{split:"train"}];
   const payload={version,schema:"signalink-lsb-138/v2",trainingAllowed:false,synthetic:true,samples};
   await db.query("insert into studio_versions values ($1,$2,null,$3,$4,true)",[id,version,samples.length,payload]);
  }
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
  const uid=p.p_account===owner?owner:other;
  return await db.transaction(async tx=>{
   await tx.exec("set local role authenticated; set local test.uid='"+uid+"'");
   const r=await tx.query("select studio_registry_qa($1,$2,$3,$4) as result",[p.p_account,p.p_seal,p.p_expected,p.p_change]);
   return {data:r.rows[0].result};
  });
 }catch(e){if(e.message!=="Registry conflict")console.error(e.message);return {error:{message:e.message}}}
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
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
   '<meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;padding:clamp(8px,2vw,24px);font:14px Arial;color:#14314a;--line:#d6e4e8;--ink:#14314a}main{max-width:1150px;margin:auto}button,select{font:inherit}</style><main class="slab" id="root"></main>'});
   if(!["/evaluation-worker-v2.mjs","/evaluation-runtime-v1.mjs",...["ort.wasm.min.mjs","ort-wasm-simd-threaded.mjs","ort-wasm-simd-threaded.wasm"].map(f=>"/onnxruntime/wasm/"+f)].includes(url.pathname))return route.abort();
   return route.fulfill({path:"public"+url.pathname,contentType:url.pathname.endsWith(".wasm")?"application/wasm":"text/javascript"});
  });
  async function mount(page){
  await page.goto("http://localhost/");
  await page.evaluate(m=>window.models=m,models);
  await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".css")).text});
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js")).text});
  }
  const flow=[];
  const checkpoint=async (id,loc)=>{
   if(!process.env.SIGNALINK_EVIDENCE_DIR)return;
   await loc.first().evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
   await page.waitForTimeout(150);
   const focus=await loc.first().boundingBox();
   assert(focus&&focus.y<844&&focus.y+focus.height>0);
   const name=id+"-"+width+".jpg";
   await loc.page().screenshot({path:process.env.SIGNALINK_EVIDENCE_DIR+"/"+name,quality:72,animations:"disabled"});
   flow.push({id,name,focus,role:"A"});
  };
  await mount(page);
  const button=name=>page.getByRole("button",{name,exact:true});
  const save=async name=>{
   const [f]=await Promise.all([page.waitForEvent("download"),button(name).click()]);
   return JSON.parse(readFileSync(await f.path(),"utf8"));
  };
  const load=manifest=>page.locator('input[type="file"]').setInputFiles({
   name:"bank.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(manifest))
  });
  const compare=button("Comparar modelos");
  const result=page.getByTestId("bank-result");
  const edge=await page.evaluate(()=>{
   const {inspect,summarize}=window.checks;
   const row={participant:"Q",split:"test",region:"LP",gloss:"HOLA",sha256:"0".repeat(64)};
   const errors=[];
   for(const other of [row,{...row,sha256:"1".repeat(64),split:"train"},{...row,sha256:"x"}]){
    try{inspect({version:1,synthetic:true,samples:[row,other]})}catch{errors.push(true)}
   }
   const r=summarize([row,{...row,participant:"Q2"}],["HOLA","A"],["A","HOLA"],["HOLA","A"],["HOLA","A"]);
   return [errors.length,r.total.before,r.total.after,r.total.lost,r.drops,r.missing.length];
  });
  assert.deepEqual(edge,[3,1,1,1,["HOLA"],41]);
  await button("Banco LSB").click();
  const pick=(tab,which,id)=>tab.getByLabel(which,{exact:true}).selectOption(id);
  await button("Fijar banco").click();
  await pick(page,"Base","01000000-0000-4000-8000-000000000000");
  await pick(page,"Candidata","01000000-0000-4000-8000-000000000001");
  await checkpoint("D01",compare);
  const seal=await save("Guardar manifiesto");
  assert.deepEqual(Object.keys(seal).sort(),["schema","sha256","synthetic","total","version"]);
  assert.equal(seal.total,132);
  await compare.click();
  await result.or(page.locator(".bk>p[role=status]").filter({hasText:/No se|retirada|incompatible/})).first().waitFor();
  if(!await result.count())throw Error(await page.locator(".bk").innerText());
  const report=await save("Descargar comparación");
  const registry=page.getByTestId("registry");
  await checkpoint("D02",button("Promover r6 en QA"));
  assert.ok(await button("Promover r6 en QA").isDisabled());
  assert.match(await registry.innerText(),/pérdidas básicas en HOLA/);
  if(process.env.SIGNALINK_CAPTURE==="1")await registry.screenshot({path:"Registro-bloqueo-"+width+".png"});
  console.log(width,report.performance);
  assert.ok(report.performance.every(p=>p.count===132&&p.wasmBytes>0&&p.modelBytes>0&&p.p95Ms>=p.p50Ms));
  assert.deepEqual(report.drops,["HOLA"]);
  assert.deepEqual(report.coverage.map(g=>[g.name,g.before,g.after,g.n]),[["Comunes",126,125,126],["Nuevas",0,6,6]]);
  if(process.env.SIGNALINK_CAPTURE==="1"&&width===1440){
   writeFileSync("Banco-LSB-ejemplo.json",JSON.stringify(report,null,2)+"\n");
  }
  assert.deepEqual([report.total.n,report.total.before,report.total.after,report.total.lost,report.total.gained],[132,126,131,1,6]);
  assert.equal(JSON.stringify(report).includes("P-99"),false);
  for(const [name,count] of [["Participante",3],["Departamento",3],["Seña",44],["Nivel",3]]){
   await page.getByLabel("Agrupar resultados").selectOption(name);
   assert.equal(report.groups[name].length,count);
   assert.equal(await page.locator(".bk-row").count(),Math.min(10,count));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  if(process.env.SIGNALINK_CAPTURE==="1"){
   await page.screenshot({path:"Banco-LSB-"+width+".png",fullPage:true});
   await page.getByLabel("Agrupar resultados").selectOption("Departamento");
   await result.screenshot({path:"Banco-Regiones-"+width+".png"});
  }
  await page.getByLabel("Candidata",{exact:true}).selectOption("01000000-0000-4000-8000-000000000000");
  assert.ok(await compare.isDisabled());
  assert.equal(await result.count(),0);
  await page.getByLabel("Candidata",{exact:true}).selectOption("01000000-0000-4000-8000-000000000001");
  await load({...seal,sha256:"a".repeat(64)});
  await page.getByText(/no coincide con el manifiesto/).waitFor();
  assert.ok(await compare.isDisabled());
  const mode=value=>page.evaluate(v=>{window.qa.mode=v;window.qa.requests=0},value);
  await mode("order");
  await load(seal);
  await button("Guardar manifiesto").waitFor();
  await compare.click();
  await result.waitFor();
  assert.deepEqual((await save("Descargar comparación")).total,report.total);
  for(const value of ["person","hash","drift","bytes","stale"]){
   await mode("");
   await load(seal);
   await button("Guardar manifiesto").waitFor();
   await page.waitForFunction(()=>!document.querySelector(".bk .bk-controls button").disabled);
   await mode(value);
   await compare.click();
   await button("Fijar banco").waitFor();
   assert.equal(await result.count(),0);
   if(["person","hash","drift"].includes(value))assert.equal(await page.evaluate(()=>window.qa.requests),0);
   else assert.equal(await page.evaluate(()=>window.qa.requests),value==="bytes"?1:2);
  }
  await mode("");
  await load(seal);
  await button("Guardar manifiesto").waitFor();
  await pick(page,"Candidata","01000000-0000-4000-8000-000000000002");
  const promote=button("Promover r7 en QA");
  const confirm=button("Confirmar promoción");
  await compare.click();
  await promote.waitFor();
  const passed=await save("Descargar comparación");
  assert.equal(passed.total.after,132);
  assert.equal(passed.total.lost,0);
  assert.deepEqual(await page.evaluate(r=>{
    const reject=patch=>{
     const sample=structuredClone(r);
     patch(sample);
     return window.checks.assess(sample).reasons.length>0;
    };
    return [reject(()=>{}),reject(r=>r.performance[1].p95Ms=34),
     reject(r=>r.performance[1].wasmBytes=null),
     reject(r=>r.performance[1].wasmBytes=65*1024*1024),
     reject(r=>r.groups.Seña[0].people=1),reject(r=>r.absent.push("HOLA")),
     reject(r=>r.total.lost=1),reject(r=>r.total.after=r.total.before)];
   },passed),[false,true,true,true,true,true,true,true]);
  if(process.env.SIGNALINK_CAPTURE==="1"){
   await registry.screenshot({path:"Registro-apta-"+width+".png"});
   writeFileSync("Registro-mediciones-"+width+".json",JSON.stringify({blocked:report.performance,passed:passed.performance},null,2));
  }
  await checkpoint('D03',promote);
  await promote.click();
  await mode("withdrawn");
  await confirm.click();
  await page.getByText(/Revisión retirada o incompatible/).waitFor();
  assert.equal(await page.evaluate(async s=>(await window.checks.loadLedger(s)).events.length,seal),0);
  await mode("");
  await button("Actualizar banco").click();
  await registry.waitFor();
  await compare.click();
  await promote.waitFor();
  const second=await page.context().newPage();
  second.setDefaultTimeout(12000);
  const click2=name=>second.getByRole("button",{name,exact:true}).click();
  await mount(second);
  await click2("Banco LSB");await click2("Fijar banco");
  await pick(second,"Base","01000000-0000-4000-8000-000000000000");await pick(second,"Candidata","01000000-0000-4000-8000-000000000002");
  await click2("Comparar modelos");await click2("Promover r7 en QA");
  await promote.click();await confirm.click();
  await registry.getByText("Referencia central · r7").waitFor();
  await checkpoint("D04",registry.getByText("Referencia central · r7"));
  await click2("Confirmar promoción");
  await second.getByText(/Otra pestaña o dispositivo actualizó/).waitFor();
  await checkpoint("D05",second.getByText(/Otra pestaña o dispositivo actualizó/));
  await second.close();
  await mode("other");
  assert.equal(await page.evaluate(async s=>(await window.checks.loadLedger(s)).events.length,seal),0);
  await mode("");
  await mount(page);
  await button("Banco LSB").click();
  await load(seal);
  await registry.getByText("Referencia central · r7").waitFor();
  assert.equal(await page.getByLabel("Base",{exact:true}).inputValue(),"01000000-0000-4000-8000-000000000002");
  let phase=5;
  async function stage(name,caption){
   await button(name).click();await button("Confirmar etapa").click();
   const heading=registry.getByRole("heading",{name:"Distribución de prueba · "+caption});
   await heading.waitFor();
   await checkpoint("D"+String(++phase).padStart(2,"0"),heading);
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
  if(process.env.SIGNALINK_CAPTURE==="1")await registry.screenshot({path:"Distribucion-"+width+".png"});
  await checkpoint("D11",registry.getByText(/Prueba completada · 1 · Básico/));
  await mode("noBase");
  await button("Volver a r5").click();await button("Confirmar reversión").click();
  await page.getByText(/revisión anterior se retiró/).waitFor();
  assert.equal(await page.evaluate(async s=>(await window.checks.loadLedger(s)).events.length,seal),6);
  await mode("");await button("Actualizar banco").click();await registry.waitFor();
  await mode("withdrawn");
  await button("Volver a r5").click();await button("Confirmar reversión").click();
  await registry.getByText("Referencia central · r5").waitFor();
  assert.equal(await page.getByLabel("Base",{exact:true}).inputValue(),"01000000-0000-4000-8000-000000000000");
  await registry.locator("summary").filter({hasText:"Historial central"}).click();
  await checkpoint("D12",registry.getByText("Referencia central · r5"));
  const history=await save("Descargar historial");
  assert.deepEqual(history.events.filter(e=>e.kind!=='stage').map(e=>[e.kind,e.from.revision,e.to.revision]),[["promote",5,7],["rollback",7,5]]);
  assert.deepEqual(history.events.map(e=>e.share),[10,50,0,10,50,100,0]);
  assert.ok(!JSON.stringify(history).includes("P-99"));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.SIGNALINK_CAPTURE==="1"){
   await page.screenshot({path:"Registro-historial-"+width+".png",fullPage:true});
   writeFileSync("Registro-historial-"+width+".json",JSON.stringify(history,null,2));
  }
  if(process.env.SIGNALINK_EVIDENCE_DIR)writeFileSync(process.env.SIGNALINK_EVIDENCE_DIR+"/bank-"+width+".json",JSON.stringify({flow,history,report,passed}));
  console.log(width,"OK · bloqueo, límites, vigencia, sesión, conflicto entre pestañas, persistencia y reversión");
  assert.deepEqual(errors,[]);
  console.log({width,seal:seal.sha256,counts:report.total,negativeChecks:7});
  await context.close();
 }
}finally{await browser.close();await db.close()}

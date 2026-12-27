// Isolated component test. Pass SIGNALINK_NEURAL_RESULTS to replay an actual trainer output directory.
import {build} from "esbuild";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
const temp=mkdtempSync(join(tmpdir(),"nn-panel-"));
const folder=process.env.SIGNALINK_NEURAL_RESULTS;
const metrics=folder?JSON.parse(readFileSync(join(folder,"metrics.json"),"utf8")):{
 accuracy:.75,macro_f1:.733,loss:.42,parity_max_abs:5e-7,
 labels:["QA-A","QA-B"],train:24,validation:8,test:8, best_epoch:2, f1_by_label:[.8,.667],
 history:[{epoch:1,train_loss:.9,val_loss:.8},{epoch:2,train_loss:.4,val_loss:.42}]
};
const bytes=folder?readFileSync(join(folder,"model.onnx")):Buffer.from("fixture for the SHA-256 check only");
const sha=createHash("sha256").update(bytes).digest("hex");
// Replay only synthetic participant metadata. Raw frames are never sent to the browser.
const fixturePath=process.env.SIGNALINK_NEURAL_FIXTURE;
const fixture=fixturePath?JSON.parse(readFileSync(fixturePath,"utf8")):null;
if(fixture){
 assert.equal(fixture.synthetic,true);
 assert.equal(fixture.trainingAllowed,false);
 assert.equal(fixture.version,1);
 for(const split of ["train","validation","test"])assert.equal(fixture.samples.filter(s=>s.split===split).length,metrics[split]);
 assert.deepEqual([...new Set(fixture.samples.map(s=>s.gloss))].sort(),[...metrics.labels].sort());
}
const sampleMeta=fixture?.samples.map(({participant,gloss,split,region})=>({participant,gloss,split,region}));
const mock=`
const metrics=${JSON.stringify(metrics)};
const fixture=${JSON.stringify(sampleMeta??null)};
const samples=fixture??["train","validation","test"].flatMap(split=>Array.from({length:metrics[split]},(_,i)=>({
 gloss:metrics.labels[i%metrics.labels.length],participant:split+"-"+i,split,region:"LP"
})));
const basic=[..."ABCDEFGHIJKLMNÑOPQRSTUVWXYZ","LL",...Array.from({length:10},(_,i)=>String(i+1)),
 "HOLA","BUENOS DIAS","GRACIAS","POR FAVOR"];
const full={version:4,synthetic:true,samples:[...basic,"TURNO","AYUDA","SÍ","NO"].flatMap(gloss=>
 Array.from({length:10},(_,i)=>({gloss,region:"LP",participant:"P-00"+i,split:i<6?"train":i<8?"validation":"test"})))};
const current={version:1,synthetic:true,samples};
const next={...current,version:3,samples:[...samples,...["train","validation","test","test"].map((split,i)=>({
 gloss:"QA-NUEVA",participant:"QA-N-"+split+i,split,region:"LP"
}))]};
const incomplete={version:2,synthetic:true,samples:samples.filter(r=>r.split!=="test")};
const jobs=window.jobs=[];
const make=epochs=>({id:"job"+jobs.length,synthetic:true,epochs,version:1,status:"queued",
 revision:jobs.length+1,created_at:new Date().toISOString()});
window.finish=()=>Object.assign(jobs[0],{status:"succeeded",metrics:{...metrics,architecture:"temporal-conv-16/v1"},model_sha256:"${sha}"});
export function createClient(){
 return {
  from(table){
   if(table==="studio_versions")return {select(){return this},is(){return this},
    async order(){return {data:[{version:2},{version:1},{version:3},{version:4}]}}};
   if(table!=="studio_nn_jobs")throw Error(table);
   const filter={};
   return {select(){return this},eq(k,v){filter[k]=v;return this},order(){return this},
    lt(k,v){filter["lt_"+k]=v;return this},
    async limit(n){
     if(window.baseFailure)return {error:true};
     const data=jobs.filter(j=>j.status===filter.status&&j.synthetic===filter.synthetic&&
       j.version<filter.lt_version&&j.metrics?.architecture===filter["metrics->>architecture"]).slice(0,n);
     return {data:structuredClone(data)};
    },
    async range(start,end){
     const data=jobs.filter(j=>j.version===filter.version&&j.synthetic===filter.synthetic).slice(start,end+1);
     return {data:structuredClone(data)};
    }};
  },
  async rpc(name,params){
   if(name==="studio_training_summary")return {data:params.p_version===1?current:params.p_version===3?next:params.p_version===4?full:incomplete};
   if(name==="studio_nn_enqueue"&&params.p_version===1){
    jobs.unshift(make(params.p_epochs));
    return {data:jobs[0].id};
   }
   if(name==="studio_nn_enqueue_replay"&&params.p_version===3&&params.p_parent_id==="job1"&&params.p_epochs===10&&params.p_limit===2){
    jobs.unshift({...make(params.p_epochs),version:3,parent_id:params.p_parent_id,replay_limit:params.p_limit});
    return {data:jobs[0].id};
   }
   if(name==="studio_nn_enqueue_incremental"&&params.p_version===3&&params.p_parent_id==="job1"&&params.p_epochs===10){
    jobs.unshift({...make(params.p_epochs),version:3,parent_id:params.p_parent_id});
    return {data:jobs[0].id};
   }
   if(name==="studio_nn_cancel"&&params.p_id===jobs[0].id){jobs[0].status="cancelled";return {}}
   if(name==="studio_nn_download"&&params.p_id===jobs[0].id)
    return {data:window.corrupt?"QUJD":window.payload};
   throw Error(name);
  }
 };
}`;
await build({
 stdin:{contents:'import {classify,classifyContext} from "./src/features/model-lab/training-intent";window.checkIntent=classify;window.checkContext=classifyContext;import {createRoot} from "react-dom/client";import Training from "./src/features/model-lab/Training";createRoot(document.getElementById("root")).render(<Training/>);',resolveDir:process.cwd(),loader:"tsx"},
 bundle:true,outfile:join(temp,"app.js"),jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
 plugins:[{name:"synthetic-qa",setup(ctx){
   ctx.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:"client",namespace:"qa"}));
   ctx.onLoad({filter:/.*/,namespace:"qa"},()=>({contents:mock}));
 }}]
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
  const errors=[];
  page.setDefaultTimeout(7000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("http://localhost/**",route=>route.fulfill({contentType:"text/html",body:
    '<meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;padding:clamp(8px,2vw,24px);font:14px Arial;color:#14314a;--line:#d6e4e8;--ink:#14314a}main{max-width:1150px;margin:auto}button,select{font:inherit}</style><main id="root" class="slab"></main>'}));
  await page.goto("http://localhost/");
  await page.evaluate(b=>{window.payload=b},bytes.toString("base64"));
  await page.addStyleTag({path:join(temp,"app.css")});
  await page.addScriptTag({path:join(temp,"app.js")});
  const btn=name=>page.getByRole("button",{name,exact:true});
  const queue=btn("Poner en cola");
  const history=page.getByLabel("Historial");
  const refresh=btn("Actualizar trabajos");
  await page.getByTestId("panel-ready").waitFor();
  if(process.env.SIGNALINK_INTENT_PARITY){
    const cases=JSON.parse(readFileSync(process.env.SIGNALINK_INTENT_PARITY,"utf8"));
    assert.equal(cases.length,94);
    const predictions=await page.evaluate(rows=>rows.map(r=>window.checkIntent(r.text,r.context)),cases);
    predictions.forEach((guess,i)=>{
      assert.equal(guess.label,cases[i].label);
      if(cases[i].score===null)assert.equal(guess.score,null);
      else assert(guess.score!==null && Math.abs(guess.score-cases[i].score)<1e-6);
    });
    console.log(width,"intent parity",cases.length);
  }
  if(process.env.SIGNALINK_CONTEXT_PARITY){
    const cases=JSON.parse(readFileSync(process.env.SIGNALINK_CONTEXT_PARITY,"utf8"));
    assert.equal(cases.length,168);
    const outputs=await page.evaluate(rows=>rows.map(r=>window.checkContext(r.text,r.context)),cases);
    outputs.forEach((out,i)=>{
      assert.equal(out.label,cases[i].label);
      assert.equal(out.action,cases[i].action);
      for(const k of ["score","gap"]){
        if(cases[i][k]===null)assert.equal(out[k],null);
        else assert(out[k]!==null && Math.abs(out[k]-cases[i][k])<1e-6);
      }
    });
    console.log(width,"context parity",cases.length);
  }
  await btn("Diálogos").click();
  const topic=page.getByLabel("Pregunta anterior");
  const message=page.getByLabel("Mensaje confirmado de prueba");
  const result=page.locator(".dialogue-result strong");
  await page.getByText("R3 · Usar solo el mensaje").waitFor();
  assert.equal(await result.innerText(),"Consultar el costo");
  assert.equal(await message.inputValue(),"Costo");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(process.env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:"Contexto-R3-"+width+".png",fullPage:true});
  await btn("Documento").click();
  assert.equal(await result.innerText(),"Turno para un documento");
  await topic.selectOption("@REQUISITOS");
  assert.equal(await result.innerText(),"Requisitos de un documento");
  await page.getByText("R3 · Conservar el tema").waitFor();
  await topic.selectOption("@AYUDA");
  assert.equal(await result.innerText(),"Pedir aclaración");
  await btn("Turno o ayuda").click();
  for(const input of ["No quiero turno","Turno o ayuda","XYZ","", "Precio turno", "Por favor"]){
    await message.fill(input);
    assert.equal(await result.innerText(),"Pedir aclaración");
  }
  await page.getByText("Ver métricas y límites del ensayo").click();
  await page.getByText(/Conversaciones con dos mensajes correctos/).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const review=page.getByRole("region",{name:"Revisión de aclaraciones"});
  const pick=id=>review.locator('[data-case="'+id+'"]').click();
  const intent=review.getByLabel("Intención revisada");
  const approve=btn("Aprobar ejemplo");
  const exportReview=btn("Descargar aprobados");
  assert.equal(await review.locator("[data-case]").count(),7);
  assert.ok(await exportReview.isDisabled());
  assert.ok(await approve.isDisabled());
  await intent.selectOption("cost");
  assert.ok(await approve.isDisabled());
  await pick("c3");
  await intent.selectOption("appointment");
  assert.ok(await approve.isDisabled());
  await btn("Excluir").click();
  await pick("a1");
  await intent.selectOption("help");
  await approve.click();
  await pick("a1");
  await btn("Reabrir caso").click();
  assert.ok(await exportReview.isDisabled());
  const decisions={a1:"help",a2:"repeat",b1:"appointment",b2:"cost",c1:"bookingDocument",c2:"requirementsDocument"};
  for(const [id,label] of Object.entries(decisions)){
    await pick(id);
    await intent.selectOption(label);
    if(id==="b1" && process.env.SIGNALINK_CAPTURE==="1")
      await review.screenshot({path:"Aclaraciones-"+width+".png",animations:"disabled"});
    await approve.click();
    if(id==="c1")assert.ok(await exportReview.isDisabled());
  }
  await btn("Red neuronal").click();
  await btn("Diálogos").click();
  await review.getByText("6 aprobados · 0 pendientes · 1 excluido").waitFor();
  const [reviewFile]=await Promise.all([page.waitForEvent("download"),exportReview.click()]);
  const payload=readFileSync(await reviewFile.path(),"utf8");
  const approvedPlan=JSON.parse(payload);
  assert.deepEqual(approvedPlan.approved,Object.entries(decisions).map(([id,label])=>({id,label})));
  assert.equal(approvedPlan.synthetic,true);
  assert.equal(payload.includes("Por favor"),false);
  if(process.env.SIGNALINK_REVIEW_DIR)
    writeFileSync(join(process.env.SIGNALINK_REVIEW_DIR,"plan-"+width+".json"),payload);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log(width,"OK · revisión, exclusión, persistencia en sesión y plan de QA");
  await btn("Red neuronal").click();

  await page.getByText(/Señas incompletas/).waitFor();
  assert.ok(await queue.isDisabled());
  await page.getByLabel("Dataset").selectOption("1");
  await page.getByText("Sin trabajos en esta página.").waitFor();
  for(const number of ["0","31","1.5",""]){
    await page.getByLabel("Épocas").fill(number);
    assert.ok(await queue.isDisabled());
  }
  await page.getByLabel("Épocas").fill("20");
  if(!fixture){
   const objective=page.getByLabel("Objetivo de entrenamiento");
   await objective.selectOption("pilot");
   assert(await queue.isDisabled());
   await page.getByText(/Piloto pendiente/).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   if(process.env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:"piloto-"+width+".png",fullPage:true});
   await page.getByLabel("Dataset").selectOption("4");
   await page.getByText(/Cobertura mínima del piloto completa/).waitFor();
   await page.getByText("Sin trabajos en esta página.").waitFor();
   assert(await queue.isEnabled());
   await page.getByLabel("Dataset").selectOption("1");
   await page.getByText(/Piloto pendiente/).waitFor();
   await page.getByText("Sin trabajos en esta página.").waitFor();
   assert(await queue.isDisabled());
   await objective.selectOption("experiment");
   await page.getByLabel("Épocas").fill("20");
  }
  await queue.evaluate(button=>{ button.click(); button.click() });
  const cancel=btn("Cancelar trabajo");
  await cancel.waitFor();
  assert.equal(await page.evaluate(()=>window.jobs.length),1);
  assert.ok(await queue.isDisabled());
  await cancel.click();
  await page.getByText("Revisión 1 · Cancelado").waitFor({state:"attached"});
  await queue.click();
  await cancel.waitFor();
  await page.evaluate(()=>{window.jobs[0].status="running"});
  await refresh.click();
  await page.getByText("Revisión 2 · En curso").waitFor({state:"attached"});
  await page.evaluate(()=>window.finish());
  await refresh.click();
  const download=btn("Descargar ONNX");
  await download.waitFor();
  await page.getByText("Cobertura del candidato · Solicitud de turno").waitFor();
  if(metrics.history?.length>1)await page.locator(".nn-curve svg").waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:"neural-"+width+".png",fullPage:true});
  await page.evaluate(()=>{window.corrupt=true});
  await download.click();
  await page.getByText(/Se bloqueó la descarga/).waitFor();
  await page.evaluate(()=>{window.corrupt=false});
  const file=async target=>{
    const [dl]=await Promise.all([page.waitForEvent("download"),target.click()]);
    return readFileSync(await dl.path());
  };
  assert.deepEqual(await file(download),bytes);
  const meta=JSON.parse(await file(btn("Etiquetas y métricas JSON")));
  assert.deepEqual(meta.labels,metrics.labels);
  assert.equal(meta.sha256,sha);
  assert.equal(meta.revision,2);
  assert.equal(meta.dataset,1);
  assert.equal(meta.epochs,20);
  await history.selectOption("job0");
  assert.equal(await download.count(),0);
  await history.selectOption("job1");
  if(!folder){
   await page.getByText(/Esta revisión no incluye prioridades/).waitFor();
   const base=page.getByLabel("Pesos iniciales",{exact:true});
   const mode=page.getByLabel("Tomas anteriores",{exact:true});
   const limit=page.getByLabel("Presupuesto por seña",{exact:true});
   assert.equal(await mode.count(),0);
   assert.equal(await base.locator("option").count(),1);
   await page.getByLabel("Dataset").selectOption("3");
   await base.selectOption("job1");
   assert.equal(await base.locator("option").count(),2);
   await page.getByText(/Entrenamiento incremental/).waitFor();
   assert.equal(await mode.inputValue(),"all");
   assert.equal(await limit.count(),0);
   await queue.click();
   await cancel.waitFor();
   const comparison=page.getByTestId("nn-comparison");
   const regression=page.getByTestId("nn-regression");
   const newClasses=page.getByTestId("nn-new-classes");
   await page.evaluate(sha=>{
    // Synthetic edge case: unchanged averages hide one sign with fewer hits.
    const previous=window.jobs[1].metrics;
    const stats={accuracy:.75,macro_f1:.733};
    const rows=[{label:"QA-A",n:4,before:4,after:2},{label:"QA-B",n:4,before:2,after:4}];
    Object.assign(window.jobs[0],{status:"succeeded",model_sha256:sha,metrics:{
     ...previous,parent_revision:2,parent_sha256:sha,train:25,validation:9,test:10,accuracy:.70,macro_f1:.674,labels:["QA-A","QA-B","QA-NUEVA"],f1_by_label:[],
     comparison:{samples:8,before:{...stats},after:{...stats},classes:rows,
      regressions:["QA-A"],regressed:true,new_classes:[{label:"QA-NUEVA",n:2,correct:1}]}
    }});
   },sha);
   await refresh.click();
   await regression.waitFor();
   assert.match(await regression.innerText(),/Señas con menos aciertos: 1/);
   assert.match(await comparison.getByRole("row",{name:/QA-A/}).innerText(),/4\/4\s+2\/4\s+-50 pp/);
   assert.match(await newClasses.innerText(),/QA-NUEVA\s+1\/2\s+50/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(process.env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:"neural-regression-"+width+".png",fullPage:true});
   const incremental=JSON.parse(await file(btn("Etiquetas y métricas JSON")));
   assert.equal(incremental.parent_id,"job1");
   assert.equal(incremental.metrics.parent_revision,2);
   assert.equal(incremental.metrics.parent_sha256,sha);
   await page.evaluate(()=>{
    const c=window.jobs[0].metrics.comparison;
    c.regressions=[];c.regressed=false;c.classes[0].after=4;c.classes[1].after=2;c.after.macro_f1=.5;
   });
   await refresh.click();
   await page.getByText(/Bajó el F1 macro/).waitFor();
   await page.evaluate(()=>{window.jobs[0].metrics.comparison.after.macro_f1=.733});
   await refresh.click();
   await page.getByText(/Sin regresiones/).waitFor();
   assert.equal(await regression.count(),0);
   await page.evaluate(()=>{
    const m=window.jobs[0].metrics;
    m.comparison.new_classes=[];m.labels.pop();m.test=8;
   });
   await refresh.click();
   await page.getByText(/Sin regresiones/).waitFor();
   assert.equal(await newClasses.count(),0);
   await mode.selectOption("replay");
   for(const number of ["0","65","2.5",""]){
    await limit.fill(number);
    assert.ok(await queue.isDisabled());
   }
   for(const number of ["1","64","2"]){
    await limit.fill(number);
    assert.ok(await queue.isEnabled());
   }
   await base.selectOption("");
   assert.equal(await mode.count(),0);
   assert.equal(await limit.count(),0);
   await base.selectOption("job1");
   assert.equal(await mode.inputValue(),"all");
   await mode.selectOption("replay");
   await limit.fill("2");
   await queue.click();
   await cancel.waitFor();
   assert.equal(await page.evaluate(()=>window.jobs[0].replay_limit),2);
   await page.evaluate(sha=>{
    const previous=window.jobs[1].metrics;
    const replay={limit:2,available:24,retained:4,added:1,used:5,selection_sha256:sha};
    const resources={steps:10,train_tensor_bytes:82800,fit_ms:128.5,cpu_ms:170};
    Object.assign(window.jobs[0],{status:"succeeded",model_sha256:sha,metrics:{...previous,replay,resources}});
   },sha);
   await refresh.click();
   const memory=page.getByTestId("nn-replay");
   const usage=page.getByTestId("nn-resources");
   assert.match(await memory.innerText(),/5 de 25/);
   assert.match(await memory.innerText(),/4 de 24/);
   assert.match(await memory.innerText(),/80\s*% menos tomas/);
   await page.getByText(/Entrenamiento disponible · 25/).waitFor();
   assert.match(await usage.innerText(),/170 ms/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(process.env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:"neural-replay-"+width+".png",fullPage:true});
   const exported=JSON.parse(await file(btn("Etiquetas y métricas JSON")));
   assert.equal(exported.metrics.replay.selection_sha256,sha);
   assert.equal(exported.metrics.resources.steps,10);
   const plan=page.getByTestId("nn-plan");
   const allocation=page.getByTestId("nn-allocation");
   const exportPlan=btn("Descargar plan JSON");
   assert.equal(await plan.count(),0);
   await page.evaluate(()=>{
    const m=window.jobs[0].metrics;
    // Synthetic reports only. The current priority ranks can differ from the source revision.
    m.labels=["QA-A","QA-B","QA-NUEVA"];
    m.comparison.new_classes=[{label:"QA-NUEVA",n:2,correct:1}];m.test=10;
    m.active={policy:"validation/v1",classes:[
      {label:"QA-A",n:4,errors:0,uncertainty:.2,priority:.07,confused_with:null},
      {label:"QA-B",n:4,errors:2,uncertainty:.6,priority:.535,confused_with:"QA-A"},
      {label:"QA-NUEVA",n:1,errors:0,uncertainty:.5,priority:.175,confused_with:null}
    ]};
    m.replay.policy="adaptive/v1";
    m.replay.allocation=[{label:"QA-A",available:12,retained:1},{label:"QA-B",available:12,retained:3}];
   });
   await refresh.click();
   await plan.waitFor();
   assert.match(await plan.innerText(),/Empieza por QA-B/);
   assert.ok(await plan.locator(".nn-score strong").evaluateAll(nodes=>nodes.every(n=>n.clientHeight<24)));
   assert.match(await plan.locator("li").first().innerText(),/QA-B[\s\S]+QA-A[\s\S]+2\/4/);
   assert.match(await allocation.innerText(),/QA-B\s+3 de 12/);
   assert.match(await memory.innerText(),/Memoria adaptativa/);
   const request=JSON.parse(await file(exportPlan));
   assert.equal(request.revision,4);
   assert.equal(request.dataset,3);
   assert.equal(request.synthetic,true);
   assert.equal(request.split,"validation");
   assert.deepEqual(request.priorities.map(p=>p.label),["QA-B","QA-NUEVA","QA-A"]);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(process.env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:"neural-active-"+width+".png",fullPage:true});
   await page.evaluate(()=>{
    const m=window.jobs[0].metrics;
    m.active.classes=[m.active.classes[1]];m.active.truncated=true;m.active.total=3;
    m.replay.allocation=[m.replay.allocation[1]];m.replay.truncated=true;m.replay.total=2;
   });
   await refresh.click();
   await page.getByText(/El desglose muestra/).waitFor();
   const partial=JSON.parse(await file(exportPlan));
   assert.equal(partial.truncated,true);
   assert.equal(partial.priorities.length,1);
   await page.evaluate(()=>{
    const m=window.jobs[0].metrics;
    m.active.classes[0].uncertainty=1.1;m.replay.allocation[0].retained=7;
   });
   await refresh.click();
   await page.getByText(/Diagnóstico de validación incompleto/).waitFor();
   await page.getByText(/El reparto adaptativo no coincide/).waitFor();
   assert.equal(await exportPlan.count(),0);
   await history.selectOption("job2");
   assert.equal(await plan.count(),0);
   assert.equal(await memory.count(),0);
   await history.selectOption("job3");
   await page.evaluate(()=>{
    window.jobs[0].metrics.replay.used=4;
    window.jobs[0].metrics.resources.cpu_ms=-1;
    window.jobs[0].metrics.comparison.samples=0;window.baseFailure=true;
   });
   await refresh.click();
   await page.getByText(/Comparación incompleta/).waitFor();
   await page.getByText(/Recuento de memoria inválido/).waitFor();
   assert.equal(await usage.count(),0);
   await page.getByText(/No se pudieron consultar las revisiones/).waitFor();
   assert.ok(await queue.isDisabled());
   await page.evaluate(()=>{window.baseFailure=false;window.jobs.find(j=>j.id==="job1").status="withdrawn"});
   await refresh.click();
   await page.getByText(/La revisión base ya no/).waitFor();
   assert.ok(await queue.isDisabled());
   await base.selectOption("");
   assert.ok(await queue.isEnabled());
   await page.getByLabel("Dataset").selectOption("1");
   await history.selectOption("job1");
  }else{
   await page.evaluate(()=>{window.jobs[0].status="withdrawn"});
  }
  await refresh.click();
  await page.getByText(/Este resultado fue retirado/).waitFor();
  assert.equal(await download.count(),0);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log({width,sha,realFile:Boolean(folder),result:"OK · grupos, épocas, cola, cancelación, métricas, descarga, SHA, historial, retiro"+(folder?"":", base, regresiones, señas nuevas, comparación incompleta, memoria, recursos, prioridades, plan y reparto adaptativo")});
 }
}finally{await browser.close();rmSync(temp,{recursive:true,force:true})}

// Run from apps/web. SIGNALINK_ACTIVE_DIR holds synthetic input/v{1,2}.json and r{1,2}.
// Only the local browser is involved. No Supabase session or remote requests.
import {build} from "esbuild";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync,rmSync,readFileSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const root=process.env.SIGNALINK_ACTIVE_DIR,ortDir=process.env.ORT_DIST;
assert.ok(root&&ortDir);
const input=[],jobs=[],models=[];
for(const v of [1,2]){
 const dir=join(root,"r"+v);
 const data=JSON.parse(readFileSync(join(root,"input","v"+v+".json"),"utf8"));
 const metrics=JSON.parse(readFileSync(join(dir,"metrics.json"),"utf8"));
 const path=join(dir,"model.onnx");
 const bytes=readFileSync(path);
 assert(data.synthetic&&data.trainingAllowed===false&&data.version===v);
 assert(metrics.synthetic&&metrics.training_allowed===false&&metrics.dataset===v&&metrics.revision===v);
 assert.equal(metrics.sha256,createHash("sha256").update(bytes).digest("hex"));
 assert.equal(metrics.active.policy,"validation/v1");
 for(const split of ["train","validation","test"])assert.equal(data.samples.filter(r=>r.split===split).length,metrics[split]);
 input.push(data);
 models.push(bytes.toString("base64"));
 jobs.push({id:"r"+v,synthetic:true,version:v,revision:v,epochs:metrics.epochs,metrics,
   status:"succeeded",model_sha256:metrics.sha256,parent_id:v===2?"r1":null,created_at:statSync(path).mtime.toISOString()});
}
assert.equal(jobs[1].metrics.parent_sha256,jobs[0].model_sha256);
assert.equal(jobs[1].metrics.replay.policy,"adaptive/v1");
assert.equal(jobs[1].metrics.replay.limit,2);
const samples=input.map(({synthetic,version,samples})=>({synthetic,version,
 samples:samples.map(({gloss,participant,split,region})=>({gloss,participant,split,region}))}));
const mock=`
const rows=${JSON.stringify(jobs)};
const input=${JSON.stringify(samples)};
export function createClient(){
 return {
  from(table){
   if(table==="studio_versions")return {select(){return this},is(){return this},
    async order(){return {data:[{version:1},{version:2}]}}};
   if(table!=="studio_nn_jobs")throw Error(table);
   const f={};
   return {select(){return this},eq(k,v){f[k]=v;return this},order(){return this},
    lt(k,v){f["lt_"+k]=v;return this},
    async limit(){return {data:rows.filter(j=>j.version<f.lt_version)}},
    async range(){return {data:rows.filter(j=>j.version===f.version)}}};
  },
  async rpc(name,p){
   if(name==="studio_training_summary")return {data:input[p.p_version-1]};
   if(name==="studio_nn_download")return {data:window.models[rows.findIndex(j=>j.id===p.p_id)]};
   throw Error(name);
  }
 };
}`;
const temp=mkdtempSync(join(tmpdir(),"active-wasm-"));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 await build({
  stdin:{contents:'import {createRoot} from "react-dom/client";import Training from "./src/features/model-lab/Training";createRoot(document.getElementById("root")).render(<Training/>);',resolveDir:process.cwd(),loader:"tsx"},
  bundle:true,outfile:join(temp,"app.js"),jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
  plugins:[{name:"synthetic-qa",setup(ctx){
   ctx.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:"client",namespace:"qa"}));
   ctx.onLoad({filter:/.*/,namespace:"qa"},()=>({contents:mock}));
  }}]
 });
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
  const errors=[];
  page.setDefaultTimeout(12000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
   const url=new URL(route.request().url());
   if(url.origin!=="http://localhost")return route.abort();
   const file=url.pathname.slice(1);
   if(["ort.wasm.min.js","ort-wasm-simd-threaded.mjs","ort-wasm-simd-threaded.wasm"].includes(file))
    return route.fulfill({path:join(ortDir,file),contentType:file.endsWith(".wasm")?"application/wasm":"text/javascript"});
   return route.fulfill({contentType:"text/html",body:
    '<meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;padding:clamp(8px,2vw,24px);font:14px Arial;color:#14314a;--line:#d6e4e8;--ink:#14314a}main{max-width:1150px;margin:auto}button,select{font:inherit}</style><main id="root" class="slab"></main>'});
  });
  await page.goto("http://localhost/");
  await page.addStyleTag({path:join(temp,"app.css")});
  await page.addScriptTag({path:join(temp,"app.js")});
  await page.addScriptTag({url:"http://localhost/ort.wasm.min.js"});
  await page.evaluate(b=>{window.models=b;ort.env.wasm.numThreads=1},models);
  const btn=name=>page.getByRole("button",{name,exact:true});
  await btn("Red neuronal").click();
  const file=async target=>{
   const [dl]=await Promise.all([page.waitForEvent("download"),target.click()]);
   return readFileSync(await dl.path());
  };
  for(const v of [1,2]){
   const m=jobs[v-1].metrics;
   if(v===2){
    await page.getByLabel("Dataset",{exact:true}).selectOption("2");
    await page.getByTestId("nn-allocation").waitFor();
    await page.getByLabel("Pesos iniciales",{exact:true}).selectOption("r1");
    await page.getByLabel("Tomas anteriores",{exact:true}).selectOption("replay");
    await page.getByLabel("Presupuesto por seña",{exact:true}).fill("2");
    for(const r of m.replay.allocation){
     const li=page.getByTestId("nn-allocation").locator("li").filter({hasText:r.label});
     assert.equal(await li.locator("span").innerText(),r.retained+" de "+r.available);
    }
   }
   await page.getByLabel("Épocas",{exact:true}).fill(String(m.epochs));
   const plan=JSON.parse(await file(btn("Descargar plan JSON")));
   assert.equal(plan.split,"validation");
   assert.equal(plan.revision,v);
   assert.equal(plan.dataset,v);
   assert.equal(plan.model_sha256,m.sha256);
   assert.deepEqual(plan.priorities.map(({rank,...row})=>row),m.active.classes);
   const bytes=await file(btn("Descargar ONNX"));
   assert.equal(createHash("sha256").update(bytes).digest("hex"),m.sha256);
   const meta=JSON.parse(await file(btn("Etiquetas y métricas JSON")));
   assert.deepEqual(meta.metrics,m);
   const rows=input[v-1].samples.filter(r=>r.split!=="train");
   // The QA harness alone resamples the synthetic validation/test sequences.
   const predictions=await page.evaluate(async ({rows,encoded})=>{
    const session=await ort.InferenceSession.create(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),{executionProviders:["wasm"]});
    const out=[];
    for(const r of rows){
     const raw=r.features,clock=r.timeMs;
     const data=Float32Array.from({length:30*138},(_,i)=>{
      const t=clock[0]+(clock.at(-1)-clock[0])*Math.floor(i/138)/29;
      let hi=1;while(hi<clock.length-1&&clock[hi]<t)hi++;
      const mix=(t-clock[hi-1])/(clock[hi]-clock[hi-1]);
      return raw[hi-1][i%138]*(1-mix)+raw[hi][i%138]*mix;
     });
     const x=new ort.Tensor("float32",data,[1,30,138]);
     const {logits}=await session.run({input:x});
     const values=Array.from(logits.data);
     const exp=values.map(l=>Math.exp(l-Math.max(...values)));
     const [a,b]=[...exp].sort((x,y)=>y-x);
     out.push({idx:values.indexOf(Math.max(...values)),uncertainty:1-(a-b)/exp.reduce((n,p)=>n+p,0)});
     logits.dispose();x.dispose();
    }
    await session.release();
    return out;
   },{rows,encoded:bytes.toString("base64")});
   const results=rows.map(({split,gloss},i)=>({split,gloss,label:m.labels[predictions[i].idx],u:predictions[i].uncertainty}));
   const test=results.filter(r=>r.split==="test");
   const correct=test.filter(r=>r.gloss===r.label).length;
   assert.equal(correct/test.length,m.accuracy);
   for(const p of plan.priorities){
    const val=results.filter(r=>r.split==="validation"&&r.gloss===p.label);
    const errors=val.filter(r=>r.label!==p.label);
    assert.equal(val.length,p.n);assert.equal(errors.length,p.errors);
    const u=val.reduce((s,r)=>s+r.u,0)/p.n;
    assert(Math.abs(u-p.uncertainty)<.00001);
    assert(Math.abs(.65*p.errors/p.n+.35*u-p.priority)<.00001);
    if(p.confused_with)assert(errors.some(r=>r.label===p.confused_with));
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(process.env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:"active-r"+v+"-"+width+".png",fullPage:true});
   console.log({width,v,correct,test:test.length,validation:m.validation,first:plan.priorities[0].label,sha:m.sha256});
  }
  assert.deepEqual(errors,[]);
  await page.close();
 }
}finally{await browser.close();rmSync(temp,{recursive:true,force:true})}

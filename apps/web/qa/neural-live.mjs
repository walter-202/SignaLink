// Browser integration for a disposable QA reviewer with one synthetic v2 dataset.
// SIGNALINK_INCREMENTAL=1 expects synthetic datasets 1 and 2. SIGNALINK_READ_ONLY=1 replays completed jobs.
// Supply the same public settings as the PWA. Start the Python worker in another terminal.
import {build} from "esbuild";
import {chromium,request} from "playwright-core";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
const temp=mkdtempSync(join(tmpdir(),"nn-live-"));
const env=process.env;
const url=env.NEXT_PUBLIC_SUPABASE_URL;
assert(url&&url===env.SIGNALINK_QA_URL&&/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url));
const entry=`
import {createRoot} from "react-dom/client";
import Training from "./src/features/model-lab/Training";
import {createClient} from "@/lib/supabase/client";
window.login=async (url,key,email,password)=>{
 const {createClient:factory}=await import("@supabase/supabase-js");
 const client=window.testClient=factory(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {error}=await client.auth.signInWithPassword({email,password});
 if(error)return "Auth "+error.status;
 const m=await client.from("studio_members").select("synthetic_qa,can_review").single();
 if(!m.data?.synthetic_qa||!m.data.can_review)return "Not a synthetic reviewer";
 createRoot(document.getElementById("root")).render(<Training/>);
 return "ok";
};
`;
await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:"tsx"},bundle:true,outfile:join(temp,"app.js"),jsx:"automatic",
 define:{"process.env.NODE_ENV":'"production"'},
 plugins:[{name:"qa-client",setup(ctx){
  ctx.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:"client",namespace:"qa"}));
  ctx.onLoad({filter:/.*/,namespace:"qa"},()=>({contents:"export const createClient=()=>window.testClient;"}));
 }}]});
const browser=await chromium.launch({executablePath:env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390});
  page.setDefaultTimeout(35000);
  const net=await request.newContext(env.HTTPS_PROXY?{proxy:{server:env.HTTPS_PROXY}}:{});
  try{
   await page.route(url+"/**",async route=>{
    const req=route.request();
    const path=new URL(req.url()).pathname;
    const retry=req.method()==="GET"||path==="/auth/v1/logout";
    const res=await net.fetch(req,{maxRedirects:0,maxRetries:retry?2:0}).catch(()=>null);
    if(!res){
     // Raw Playwright errors may include authorization headers.
     console.error("QA transport interrupted",req.method(),path);
     return route.abort("failed");
    }
    console.log(req.method(),new URL(req.url()).pathname,res.status());
    await route.fulfill({response:res,headers:{...res.headers(),"access-control-allow-origin":"http://localhost"}});
    await res.dispose();
   });
   await page.route("http://localhost/**",route=>{
    const file=new URL(route.request().url()).pathname.slice(1);
    if(["ort.wasm.min.js","ort-wasm-simd-threaded.mjs","ort-wasm-simd-threaded.wasm"].includes(file))
     return route.fulfill({path:join(env.ORT_DIST,file),contentType:file.endsWith(".wasm")?"application/wasm":"text/javascript"});
    return route.fulfill({contentType:"text/html",body:'<meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;padding:clamp(8px,2vw,24px);font:14px Arial;color:#14314a;--line:#d6e4e8;--ink:#14314a}main{max-width:1150px;margin:auto}button,select{font:inherit}</style><main id="root" class="slab"></main>'});
   });
   await page.goto("http://localhost/");
   await page.addStyleTag({path:join(temp,"app.css")});
   await page.addScriptTag({path:join(temp,"app.js")});
   assert.equal(await page.evaluate(args=>window.login(...args),
     [url,env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,env.SIGNALINK_TRAINER_EMAIL,env.SIGNALINK_TRAINER_PASSWORD]),"ok");
   const btn=name=>page.getByRole("button",{name,exact:true});
   const incremental=env.SIGNALINK_INCREMENTAL==="1";
   const replay=env.SIGNALINK_REPLAY==="1";
   assert(!replay||incremental,"SIGNALINK_REPLAY requires SIGNALINK_INCREMENTAL=1");
   const submit=width===1440&&!env.SIGNALINK_READ_ONLY;
   const dataset=page.getByLabel("Dataset",{exact:true});
   if(incremental)await dataset.selectOption("1");
   await btn("Red neuronal").click();
   await page.addScriptTag({url:"http://localhost/ort.wasm.min.js"});
   const download=btn("Descargar ONNX");
   const refresh=btn("Actualizar trabajos");
   const file=async target=>{
    const [dl]=await Promise.all([page.waitForEvent("download"),target.click()]);
    return readFileSync(await dl.path());
   };
   let parent;
   for(const step of (incremental?[1,2]:[0])){
    const child=step===2;
    const epochs=child?12:20;
    if(child){
     await dataset.selectOption("2");
     await page.getByLabel("Pesos iniciales",{exact:true}).selectOption(parent.id);
     if(replay){
      await page.getByLabel("Tomas anteriores",{exact:true}).selectOption("replay");
      await page.getByLabel("Presupuesto por seña",{exact:true}).fill("2");
     }
    }
    if(submit)await page.getByText("Sin trabajos en esta página.").waitFor();
    if(submit||incremental)await page.getByLabel("Épocas").fill(String(epochs));
    if(submit){
     if(!incremental){
      await btn("Poner en cola").click();
      await btn("Cancelar trabajo").click();
      await page.getByText("Revisión 1 · Cancelado").waitFor({state:"attached"});
     }
     await btn("Poner en cola").click();
     await page.getByLabel("Historial").waitFor();
     console.log("READY_FOR_WORKER",step);
    }
    for(let i=0;i<45&&!await download.count();i++){
     if(await page.getByText(/Falló el trabajo|Este resultado fue retirado/).count())throw Error("Trabajo fallido o retirado");
     await page.waitForTimeout(4000);
     await refresh.click();
     await page.locator(".nn-history select:enabled").waitFor();
    }
    await download.waitFor();
    const bytes=await file(download);
    const meta=JSON.parse(await file(btn("Etiquetas y métricas JSON")));
    assert.equal(meta.sha256,createHash("sha256").update(bytes).digest("hex"));
    const expected=child?["QA-A","QA-B","QA-C","QA-D"]:["QA-A","QA-B","QA-C"];
    const m=meta.metrics;
    assert(meta.synthetic&&meta.epochs===epochs&&m.train===expected.length*6&&m.test===expected.length*2);
    if(incremental){
     assert.equal(meta.dataset,step);assert.equal(meta.revision,step);
     assert.equal(m.validation,m.test);
     assert.deepEqual([...meta.labels].sort(),expected);
     assert.equal(m.architecture,"temporal-conv-16/v1");
     assert([m.accuracy,m.macro_f1].every(v=>Number.isFinite(v)&&v>=0&&v<=1));
     if(child){
      if(replay){
       const r=m.replay;
       assert.deepEqual([r.limit,r.available,r.retained,r.added,r.used],[2,18,6,6,12]);
       assert.match(r.selection_sha256,/^[0-9a-f]{64}$/);
       const summary=page.getByTestId("nn-replay");
       await summary.waitFor();
       assert.match(await summary.innerText(),/12 de 24/);
       const usage=page.getByTestId("nn-resources");
       await usage.waitFor();
       assert(m.resources.fit_ms>=0&&m.resources.cpu_ms>=0&&m.resources.steps===epochs);
      }else assert(!m.replay);
      assert.equal(meta.parent_id,parent.id);
      assert.equal(m.parent_sha256,parent.sha256);assert.equal(m.parent_revision,parent.revision);
      assert.notEqual(meta.sha256,parent.sha256);
      const c=m.comparison;
      assert.equal(c.samples,6);
      assert.deepEqual(c.classes.map(r=>r.label).sort(),expected.slice(0,3));
      assert(c.classes.every(r=>r.n===2));
      assert.equal(c.new_classes.length,1);
      assert.equal(c.new_classes[0].label,"QA-D");assert.equal(c.new_classes[0].n,2);
      assert.equal(c.before.accuracy,parent.metrics.accuracy);
      assert.equal(c.after.accuracy,c.classes.reduce((s,r)=>s+r.after,0)/6);
      assert.equal(c.regressed,c.before.accuracy>c.after.accuracy||c.before.macro_f1>c.after.macro_f1||c.classes.some(r=>r.after<r.before));
      await page.getByTestId("nn-comparison").waitFor();
      await page.getByTestId("nn-new-classes").waitFor();
      assert.equal(await page.getByTestId("nn-regression").count(),Number(c.regressed));
     }else{
      assert(!meta.parent_id);
      parent={...meta,id:await page.getByLabel("Historial").inputValue()};
     }
    }
    const top=await page.evaluate(async ({encoded,num})=>{
     ort.env.wasm.numThreads=1;
     const session=await ort.InferenceSession.create(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),{executionProviders:["wasm"]});
     const guesses=[];
     for(let cls=0;cls<num;cls++){
      const x=Float32Array.from({length:4140},(_,i)=>{
       const frame=Math.floor(i/138)*4/29;
       if(cls===3)return (82-10*frame)/100;
       return Math.floor((i%138)/46)===cls?(60+8*frame)/100:(3+frame)/100;
      });
      const input=new ort.Tensor("float32",x,[1,30,138]);
      const {logits}=await session.run({input});
      guesses.push(logits.data.indexOf(Math.max(...logits.data)));
      logits.dispose();input.dispose();
     }
     await session.release();
     return guesses;
    },{encoded:bytes.toString("base64"),num:expected.length});
    assert.deepEqual(top.map(i=>meta.labels[i]),expected);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(env.SIGNALINK_CAPTURE==="1"){
     const name=child?(replay?"live-replay-":"live-incremental-"):"live-neural-";
     await page.screenshot({path:name+width+".png",fullPage:true});
    }
    console.log({width,sha:meta.sha256,revision:meta.revision,top,regressed:m.comparison?.regressed});
   }
  }finally{
   const closed=await page.evaluate(async()=>!(await window.testClient?.auth.signOut({scope:"local"}))?.error).catch(()=>false);
   await page.close();await net.dispose();
   assert(closed,"No se confirmó el cierre de la sesión de QA");
  }
 }
}finally{await browser.close();rmSync(temp,{recursive:true,force:true})}

// Browser integration for a disposable QA reviewer with one synthetic v2 dataset.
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
    const res=await net.fetch(req,{maxRedirects:0});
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
   await btn("Red neuronal").click();
   const download=btn("Descargar ONNX");
   if(width===1440&&!env.SIGNALINK_READ_ONLY){
    await page.getByText("Sin trabajos en esta página.").waitFor();
    await page.getByLabel("Épocas").fill("20");
    await btn("Poner en cola").click();
    await btn("Cancelar trabajo").click();
    await page.getByText("Revisión 1 · Cancelado").waitFor({state:"attached"});
    await btn("Poner en cola").click();
    await btn("Cancelar trabajo").waitFor();
    console.log("READY_FOR_WORKER");
    for(let i=0;i<45&&!await download.count();i++){
     await page.waitForTimeout(4000);
     await btn("Actualizar trabajos").click();
     await btn("Actualizar trabajos").evaluate(el=>new Promise(resolve=>{
       const ready=()=>el.disabled?setTimeout(ready,100):resolve(true);ready();
     }));
    }
   }
   await download.waitFor();
   const file=async target=>{
    const [dl]=await Promise.all([page.waitForEvent("download"),target.click()]);
    return readFileSync(await dl.path());
   };
   const bytes=await file(download);
   const meta=JSON.parse(await file(btn("Etiquetas y métricas JSON")));
   assert.equal(meta.sha256,createHash("sha256").update(bytes).digest("hex"));
   assert(meta.synthetic&&meta.epochs===20&&meta.metrics.train===18&&meta.metrics.test===6);
   await page.addScriptTag({url:"http://localhost/ort.wasm.min.js"});
   const top=await page.evaluate(async encoded=>{
    ort.env.wasm.numThreads=1;
    const session=await ort.InferenceSession.create(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),{executionProviders:["wasm"]});
    const guesses=[];
    for(let cls=0;cls<3;cls++){
     const x=Float32Array.from({length:4140},(_,i)=>{
      const frame=Math.floor(i/138)*4/29;
      return Math.floor((i%138)/46)===cls?(60+8*frame)/100:(3+frame)/100;
     });
     const input=new ort.Tensor("float32",x,[1,30,138]);
     const {logits}=await session.run({input});
     guesses.push(logits.data.indexOf(Math.max(...logits.data)));
     logits.dispose();input.dispose();
    }
    await session.release();
    return guesses;
   },bytes.toString("base64"));
   assert.deepEqual(top.map(i=>meta.labels[i]),["QA-A","QA-B","QA-C"]);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:"live-neural-"+width+".png",fullPage:true});
   console.log({width,sha:meta.sha256,revision:meta.revision,top});
  }finally{
   await page.evaluate(()=>window.testClient?.auth.signOut({scope:"local"})).catch(()=>{});
   await page.close();await net.dispose();
  }
 }
}finally{await browser.close();rmSync(temp,{recursive:true,force:true})}

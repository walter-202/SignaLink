// Run from apps/web with Chromium, playwright-core and onnxruntime-web installed.
// Only serves the pinned model and local runtime files on loopback.
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {dirname,join} from "node:path";
import {createRequire} from "node:module";
import {chromium} from "playwright-core";
const dist=process.env.ORT_DIST || dirname(createRequire(import.meta.url).resolve("onnxruntime-web"));
const folder="public/models/lsb-reference-v4/";
const card=JSON.parse(readFileSync(folder+"model-card.json","utf8"));
const model=readFileSync(folder+card.name);
if(createHash("sha256").update(model).digest("hex")!==card.sha256)throw Error("Hash distinto");
const server=createServer((req,res)=>{
 const file=req.url.slice(1);
 if(!file){res.setHeader("Content-Type","text/html");return res.end('<script src="/ort.all.min.js"></script>')}
 if(file==="model")return res.end(model);
 if(/^ort[.a-z0-9-]+\.(m?js|wasm)$/.test(file)){
  try {
   res.setHeader("Content-Type",file.endsWith(".wasm")?"application/wasm":"text/javascript");
   return res.end(readFileSync(join(dist,file)));
  } catch { /* Missing runtime */ }
 }
 res.writeHead(404).end();
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 let baseline,wasmMs,choice="wasm";
 for(const provider of ["wasm","webgpu"]){
  const page=await browser.newPage();
  try{
   await page.goto("http://127.0.0.1:"+server.address().port);
   const result=await page.evaluate(async ({provider,card})=>{
    if(provider==="webgpu"&&!(await navigator.gpu?.requestAdapter()))return {skipped:true};
    ort.env.wasm.numThreads=1;
    const bytes=await (await fetch("/model")).arrayBuffer();
    const start=performance.now();
    const session=await ort.InferenceSession.create(bytes,{executionProviders:[provider]});
    const initMs=performance.now()-start;
    const x=new ort.Tensor("float32",Float32Array.from({length:4140},(_,i)=>Math.sin(i/31)),card.input.shape);
    try{
     const times=[];let logits,firstMs;
     for(let i=0;i<35;i++){
      const t=performance.now();
      const out=await session.run({[card.input.name]:x});
      const y=out[session.outputNames[0]];
      logits=Array.from(y.data);
      const ms=performance.now()-t;
      y.dispose();
      if(logits.length!==card.classes||!logits.every(Number.isFinite))throw Error("Invalid logits");
      if(i===0)firstMs=ms;
      if(i>=5)times.push(ms);
     }
     times.sort((a,b)=>a-b);
     return {initMs,firstMs,p50:times[14],p95:times[28],logits};
    }finally{x.dispose();await session.release()}
   },{provider,card});
   const {logits,...metrics}=result;
   if(logits&&baseline){
    metrics.maxAbsDiff=Math.max(...logits.map((v,i)=>Math.abs(v-baseline[i])));
    metrics.sameTop=logits.indexOf(Math.max(...logits))===baseline.indexOf(Math.max(...baseline));
    if(metrics.sameTop && metrics.maxAbsDiff<=0.001 && metrics.p95<0.8*wasmMs)choice="webgpu";
   }
   if(provider==="wasm"){baseline=logits;wasmMs=metrics.p95;}
   console.log(JSON.stringify({provider,chromium:browser.version(),sha:card.sha256,...metrics}));
  }catch(err){
   if(provider==="wasm")throw err;
   console.warn("WebGPU unavailable:",err.message.slice(0,240));
  }finally{await page.close()}
 }
 console.log(JSON.stringify({candidateForFurtherTesting:choice,productionChanged:false}));
}finally{await browser?.close();server.close()}

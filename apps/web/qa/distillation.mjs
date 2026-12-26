// Run from apps/web after benchmark_distill.py and copy-onnxruntime-wasm.mjs.
// Local component harness. Only synthetic fixtures and simulated database reads.
import assert from "node:assert/strict";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import {createServer} from "node:http";
import {join} from "node:path";
import {readFileSync,writeFileSync} from "node:fs";

const root=process.env.SIGNALINK_DISTILL_DIR;
const read=p=>readFileSync(join(root,p));
const fixture=JSON.parse(read("fixture.json"));
assert(fixture.synthetic===true&&fixture.trainingAllowed===false);
const m=JSON.parse(read("126/comparison.json"));
assert(m.synthetic&&m.counts.test===180);
const names=Object.keys(m.models);
const header={...fixture,samples:fixture.samples.map(({features,timeMs,...s})=>s)};
const summary={version:1,synthetic:true,samples:[...header.samples].sort((a,b)=>a.sha256.localeCompare(b.sha256))};
const mock=`
const request=async url=>({data:await fetch(url).then(r=>r.json())});
export function createClient(){
 return {
  from(t){
   if(t!=="studio_versions")throw Error(t);
   return {select(){return this},is(){return this},eq(){return this},
    async order(){return {data:[{version:1}]}},single(){return request("/header")}};
  },
  rpc(name,p){
   if(p.p_version!==1)throw Error();
   if(name==="studio_training_summary")return request("/summary");
   if(name==="studio_sample_page"&&p.p_limit===32)return request("/page/"+p.p_offset);
   throw Error(name);
  }
 };
}`;
const bundle=await build({
 stdin:{contents:'import {createRoot} from "react-dom/client";import Training from "./src/features/model-lab/Training";createRoot(document.getElementById("root")).render(<Training/>);',resolveDir:process.cwd(),loader:"tsx"},
 write:false,bundle:true,outfile:"app.js",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
 plugins:[{name:"synthetic-qa",setup(ctx){
  ctx.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:"client",namespace:"qa"}));
  ctx.onLoad({filter:/.*/,namespace:"qa"},()=>({contents:mock}));
 }}]
});
const assets=new Map(bundle.outputFiles.map(o=>["/"+o.path.split("/").pop(),o.contents]));
for(const file of ["distillation-worker-v1.mjs",...["ort.wasm.min.mjs","ort-wasm-simd-threaded.mjs","ort-wasm-simd-threaded.wasm"].map(s=>"onnxruntime/wasm/"+s)])
 assets.set("/"+file,readFileSync(join("public",file)));
for(const name of names)assets.set("/"+name+".onnx",read("126/"+name+".onnx"));
assets.set("/test.f32",read("test.f32"));
const html='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><style>*{box-sizing:border-box}body{background:#f5f8fb;margin:0;padding:clamp(8px,2vw,24px);font:14px Arial;color:#14314a;--line:#d6e4e8;--ink:#14314a}main{max-width:1150px;margin:auto}button,select{font:inherit}</style><main id="root" class="slab"></main><script src="/app.js"></script></html>';
let withdrawn=false;
const server=createServer(({url},res)=>{
 res.setHeader("Cache-Control","no-store");
 const json=x=>res.end(JSON.stringify(x));
 if(url==="/summary")return json(withdrawn?null:summary);
 if(url==="/header")return json({payload:header});
 if(/^\/page\/\d+$/.test(url)){
  const i=Number(url.slice(6));return json(fixture.samples.slice(i,i+32));
 }
 if(url==="/"||url==="/probe"){res.setHeader("Content-Type","text/html");return res.end(url==="/"?html:"<!doctype html>")}
 if(!assets.has(url)){res.writeHead(404);return res.end()}
 res.setHeader("Content-Type",url.endsWith(".css")?"text/css":url.endsWith(".wasm")?"application/wasm":url.endsWith("js")?"text/javascript":"application/octet-stream");
 res.end(assets.get(url));
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const site="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
const output={chromium:browser.version(),ui:[],resources:[]};
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")console.error(m.text().slice(0,180))});
  await page.goto(site);
  const btn=name=>page.getByRole("button",{name,exact:true});
  await btn("Rendimiento").click();
  const files=["comparison.json",...names.map(n=>n+".onnx")].map(name=>({name,mimeType:name.endsWith("json")?"application/json":"application/octet-stream",buffer:read("126/"+name)}));
  const select=page.getByLabel("Archivos del ensayo");
  const go=btn("Evaluar en este equipo");
  if(width===1440){
   for(const [idx,buffer] of [[0,Buffer.from(JSON.stringify({...m,version:2}))],[1,Buffer.alloc(files[1].buffer.length)]]){
    await select.setInputFiles(files.map((f,i)=>idx===i?{...f,buffer}:f));
    await go.click();
    await page.getByText(/No se pudo evaluar/).waitFor();
   }
  }
  await select.setInputFiles(files);
  if(width===1440){
   await go.click();
   await btn("Cancelar").click();
   await page.getByText("Evaluación cancelada.").waitFor();
   assert.equal(await page.getByTestId("kd-score").count(),0);
  }
  await go.click();
  await page.locator('[data-testid="kd-score"]').first().or(page.getByText(/No se pudo evaluar/)).waitFor();
  assert.equal(await page.getByTestId("kd-score").count(),5,await page.locator(".kd [role=status]").textContent());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors,[]);
  if(process.env.SIGNALINK_CAPTURE)await page.screenshot({path:join(root,"distill-"+width+".png"),fullPage:true});
  const download=page.waitForEvent("download");
  await btn("Descargar informe").click();
  const report=JSON.parse(readFileSync(await (await download).path()));
  assert.equal(report.results.length,5);
  for(const r of report.results){
   const expected=m.models[r.name];
   assert(r.matches&&r.p50>0&&r.p95>=r.p50,r.name);
   assert.deepEqual(r.drops,expected.regressions);
   assert.equal(r.disagreements,expected.disagreements);
  }
  output.ui.push({width,results:report.results});
  console.log(width,report.results.map(r=>[r.name,r.hits,Math.round(1000*r.p50)]));
  withdrawn=true;
  await btn("Descargar informe").click();
  await page.getByText(/No se pudo verificar/).waitFor();
  assert.equal(await page.getByTestId("kd-score").count(),0);
  withdrawn=false;
  await page.close();
 }
 // Compare one candidate per fresh renderer. Include worker and runtime initialization.
 if(process.env.SIGNALINK_RESOURCES){
  const cdp=await browser.newBrowserCDPSession();
  const processes=async()=>(await cdp.send("SystemInfo.getProcessInfo")).processInfo.filter(p=>p.type==="renderer");
  for(let k=0;k<3;k++)for(let j=0;j<names.length;j++){
   const name=names[(j+2*k)%names.length];
   const previous=await processes();
   const page=await browser.newPage();
   await page.goto(site+"/probe");
   await page.evaluate(async name=>{
    const load=async path=>await (await fetch(path)).arrayBuffer();
    window.bytes=new Uint8Array(await load("/"+name+".onnx"));
    window.samples=new Float32Array(await load("/test.f32"));
   },name);
   const fresh=(await processes()).filter(p=>!previous.some(q=>q.id===p.id));
   assert.equal(fresh.length,1);
   const {id,cpuTime}=fresh[0];
   const rss=()=>Number(readFileSync("/proc/"+id+"/status","utf8").match(/VmRSS:\s+(\d+)/)[1]);
   const start=rss();
   let peak=start;
   const timer=setInterval(()=>{peak=Math.max(peak,rss())},5);
   let row;
   try{
    row=await page.evaluate(({truth,labels})=>new Promise((resolve,reject)=>{
     const w=new Worker("/distillation-worker-v1.mjs",{type:"module"});
     w.onerror=()=>reject(Error("worker"));
     w.onmessage=({data})=>{
      if(data.results)resolve(data.results[0]);
      if(data.error)reject(Error("inference"));
     };
     // The first model is the reference for this single-arm probe.
     w.postMessage({models:[{name:"teacher",bytes:window.bytes}],samples:window.samples,truth,labels},[window.bytes.buffer,window.samples.buffer]);
    }),{truth:JSON.parse(read("truth.json")),labels:m.labels});
   }finally{clearInterval(timer)}
   const cpu_ms=1000*((await processes()).find(p=>p.id===id).cpuTime-cpuTime);
   assert.equal(row.hits,m.models[name].hits);
   output.resources.push({name,round:k+1,cpu_ms,rss_start_kib:start,rss_peak_kib:peak,p50_us:row.p50*1000,p95_us:row.p95*1000});
   await page.close();
  }
 }
 writeFileSync(join(root,"browser.json"),JSON.stringify(output,null,2));
}finally{await browser.close();server.close()}

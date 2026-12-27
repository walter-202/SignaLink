// An isolated QA worker. It has no Supabase URL, token, or executable path from the dataset.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";

// Serialize a tiny float32 ONNX graph, opset 17. No native libraries in the JS trainer.
function encode(w,v,center) {
 const cat=(...a)=>Buffer.concat(a);
 const vint=n=>Buffer.from(n<128?[n]:[128+n%128,...vint(Math.floor(n/128))]);
 const num=(k,n)=>cat(vint(k*8),vint(n));
 const buf=(k,x)=>{const b=Buffer.from(x);return cat(vint(k*8+2),vint(b.length),b)};
 const info=(name,shape)=>cat(buf(1,name),buf(2,buf(1,cat(num(1,1),
  buf(2,cat(...shape.map(n=>buf(1,num(1,n)))))))));
 const weights=(name,matrix)=>{
  const data=matrix.flat(),bytes=Buffer.alloc(4*data.length);
  data.forEach((x,i)=>bytes.writeFloatLE(x,4*i));
  return buf(5,cat(num(1,matrix.length),num(1,matrix[0].length),num(2,1),buf(8,name),buf(9,bytes)));
 };
 const node=(op,input,output,...attrs)=>buf(1,cat(...input.map(i=>buf(1,i)),buf(2,output),buf(4,op),...attrs));
 const graph=cat(
  node("ReduceMean",["input"],"mean",buf(5,cat(buf(1,"axes"),num(8,1),num(20,7))),
    buf(5,cat(buf(1,"keepdims"),num(3,0),num(20,2)))),
  node("Sub",["mean","center"],"x"),node("MatMul",["x","W"],"a"),node("Tanh",["a"],"h"),node("MatMul",["h","V"],"logits"),
  buf(2,"QA-only"),weights("center",[center]),weights("W",w),weights("V",v),buf(11,info("input",[1,30,138])),buf(12,info("logits",[1,2])));
 return cat(num(1,9),buf(7,graph),buf(8,num(2,17)));
}

function torch(version,epochs){
 const dir=mkdtempSync(join(tmpdir(),"sl-neural-"));
 try{
  const file=join(dir,"v1.json"),out=join(dir,"result");
  writeFileSync(file,JSON.stringify(version));
  execFileSync("python3",["../../model-lab/neural/worker.py","--simulation","--fixture",file,
   "--out",out,"--epochs",String(epochs)],{timeout:180000});
  return {bytes:readFileSync(join(out,"model.onnx")),metrics:JSON.parse(readFileSync(join(out,"metrics.json")))};
 }finally{rmSync(dir,{recursive:true,force:true})}
}

function tiny(rows,epochs){
 // Two-layer network. Online SGD with softmax cross entropy, trained on the train split only.
 const labels=["QA-AZUL","QA-ROJO"],array=(n,f)=>Array.from({length:n},(_,i)=>f(i));
 const matrix=(n,m)=>array(n,i=>array(m,j=>Math.sin(1+i*m+j)*.07));
 const w=matrix(138,8),v=matrix(8,2);
 const dot=(x,m)=>array(m[0].length,j=>x.reduce((s,t,i)=>s+t*m[i][j],0));
 const batch=rows.map(r=>({...r,y:labels.indexOf(r.gloss),
   x:array(138,i=>array(30,t=>r.values[t*138+i]).reduce((a,b)=>a+b)/30)}));
 for(const split of ["train","validation","test"]){
  assert.deepEqual(batch.filter(r=>r.split===split).map(r=>r.y).sort(),[0,1]);
 }
 // Fit the offset on training rows only and include it in the exported graph.
 const train=batch.filter(row=>row.split==="train");
 const center=array(138,i=>(train[0].x[i]+train[1].x[i])/2);
 for(const row of batch)row.x=row.x.map((x,i)=>x-center[i]);
 function run({x,y},update=false){
  const h=dot(x,w).map(Math.tanh),logits=dot(h,v);
  const probs=logits.map(x=>1/(1+Math.exp(logits[0]+logits[1]-2*x)));
  const loss=-Math.log(probs[y]);
  if(update){
   const delta=probs.map((p,i)=>p-Number(y===i));
   const grad=h.map((a,i)=>(1-a*a)*(v[i][0]*delta[0]+v[i][1]*delta[1]));
   for(let i=0;i<h.length;i++)for(let j=0;j<2;j++)v[i][j]-=.08*h[i]*delta[j];
   for(let i=0;i<x.length;i++)for(let j=0;j<h.length;j++)w[i][j]-=.08*x[i]*grad[j];
  }
  return {logits,loss};
 }
 const group=name=>batch.filter(r=>r.split===name);
 const loss=name=>group(name).reduce((sum,row)=>sum+run(row).loss,0)/2;
 const history=[],start=performance.now(),cpu=process.cpuUsage();
 for(let epoch=1;epoch<=epochs;epoch++){
  for(const row of group("train"))run(row,true);
  history.push({epoch,train_loss:loss("train"),val_loss:loss("validation")});
 }
 const duration=performance.now()-start,used=process.cpuUsage(cpu);
 assert(history.at(-1).train_loss<history[0].train_loss);
 return {bytes:encode(w,v,center),expected:batch.map(row=>run(row).logits),
  metrics:{architecture:"qa-mean-tanh-8/v1",labels,train:2,test:2,validation:2,history,loss:loss("test"),
   resources:{fit_ms:duration,cpu_ms:(used.user+used.system)/1000,steps:epochs*2,train_tensor_bytes:2*4140*4}}};
}

async function infer(page,bytes,rows){
 return page.evaluate(async ({encoded,rows})=>{
  const ort=await import("/onnxruntime/wasm/ort.wasm.min.mjs");
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths=new URL("/onnxruntime/wasm/",location.href).href;
  const session=await ort.InferenceSession.create(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),{executionProviders:["wasm"]});
  const outputs=[];
  try{
   for(const row of rows){
    const input=new ort.Tensor("float32",Float32Array.from(row.values),[1,30,138]);
    const {logits}=await session.run({input});
    if(logits.dims.join()!=="1,2"||!logits.data.every(Number.isFinite))throw Error("ONNX shape");
    outputs.push(Array.from(logits.data));input.dispose();logits.dispose();
   }
   return outputs;
  }finally{await session.release()}
 },{encoded:bytes.toString("base64"),rows});
}

export async function exercise({page,rpc,job,version,save,act}){
 assert(version.synthetic===true&&version.trainingAllowed===false&&job.synthetic&&version.version===job.version);
 assert.equal(version.samples.length,6);
 const call=async(name,args={})=>{
  const result=await rpc("A",name,{p_id:job.id,...args});
  assert(!result.error,result.error?.message);return result.data;
 };
 const claimed=await call("studio_nn_claim");
 assert.equal(claimed.status,"running");
 const click=name=>page.getByRole("button",{name,exact:true}).click();
 await click("Actualizar trabajos");
 await page.locator("option:checked").filter({hasText:/En curso/}).waitFor({state:"attached"});
 await save(page,"N01",page.locator(".nn-history select"));
 const rows=await page.evaluate(samples=>samples.map(r=>{
  const x=new Float32Array(4140);window.resample(x,0,r);
  return {gloss:r.gloss,split:r.split,values:Array.from(x)};
 }),version.samples);
 const result=process.env.SIGNALINK_QA_TRAINER==="torch"?torch(version,claimed.epochs):tiny(rows,claimed.epochs);
 const {bytes,metrics,expected}=result;
 const outputs=await infer(page,bytes,rows);
 const arg=x=>Number(x[1]>x[0]);
 if(expected){
  metrics.parity_max_abs=Math.max(...outputs.flatMap((o,i)=>o.map((x,j)=>Math.abs(x-expected[i][j]))));
  assert.deepEqual(outputs.map(arg),expected.map(arg));
 }
 assert(metrics.parity_max_abs<=.001);
 const tests=rows.flatMap((r,i)=>r.split==="test"?[{truth:r.gloss,prediction:metrics.labels[arg(outputs[i])]}]:[]);
 assert.equal(tests.length,2);
 const accuracy=tests.filter(r=>r.truth===r.prediction).length/tests.length;
 const f1=metrics.labels.map(label=>2*tests.filter(r=>r.truth===label&&r.prediction===label).length/
  (tests.filter(r=>r.truth===label).length+tests.filter(r=>r.prediction===label).length));
 if(expected)Object.assign(metrics,{accuracy,macro_f1:(f1[0]+f1[1])/2,f1_by_label:f1});
 assert.equal(metrics.accuracy,accuracy);
 await call("studio_nn_finish",{p_metrics:JSON.stringify(metrics),p_onnx_base64:bytes.toString("base64"),p_error:null});
 const sha=createHash("sha256").update(bytes).digest("hex");
 const [saved]=await act("A","select status,model_sha256 from studio_nn_jobs where id=$1",[job.id]);
 assert.equal(saved.status,"succeeded");assert.equal(saved.model_sha256,sha);
 assert((await rpc("B","studio_nn_download",{p_id:job.id})).error);
 await click("Actualizar trabajos");
 await save(page,"N02",page.getByText("Diferencia máx. ONNX",{exact:true}));
 await save(page,"N03",page.getByText(/Pérdida por época/));
 const download=async name=>{
  const [file]=await Promise.all([page.waitForEvent("download"),click(name)]);
  const data=readFileSync(await file.path());await file.delete();return data;
 };
 const model=await download("Descargar ONNX");
 assert(model.equals(bytes));
 await save(page,"N04",page.getByText(/ONNX verificado con SHA/));
 const meta=JSON.parse(await download("Etiquetas y métricas JSON"));
 assert.equal(meta.sha256,sha);assert.deepEqual(meta.labels,metrics.labels);
 assert.deepEqual(await infer(page,model,rows),outputs);
 const summary=page.locator("summary").filter({hasText:/Ver SHA-256 y orden/});
 await summary.click();
 await save(page,"N05",page.getByText(sha,{exact:true}));
 const plan=await page.evaluate(labels=>window.planDelivery("basic",
  {labels},{cores:8,memoryGiB:8},100,0),metrics.labels);
 assert(!plan.eligible&&plan.missing.length===42);
 return {sha,bytes:model.length,metrics,outputs,tests,missing:plan.missing,downloadsMatch:true};
}

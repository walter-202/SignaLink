// Each revision has its own disposable worker so retained WASM pages of the
// previous model do not inflate the candidate measurement.
import * as ort from "./onnxruntime/wasm/ort.wasm.min.mjs";
import {linearBytes} from "./evaluation-runtime-v1.mjs";
ort.env.wasm.wasmPaths={
 mjs:new URL("./evaluation-runtime-v1.mjs",self.location.href).href,
 wasm:new URL("./onnxruntime/wasm/ort-wasm-simd-threaded.wasm",self.location.href).href
};
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;

async function predict({bytes,labels},samples){
 const started=performance.now();
 const session=await ort.InferenceSession.create(bytes,{executionProviders:["wasm"]});
 const startupMs=performance.now()-started;
 const input=new ort.Tensor("float32",new Float32Array(4140),[1,30,138]);
 const answers=[],times=[];
 try{
  if(session.inputNames.join()!=="input"||session.outputNames.join()!=="logits")throw Error();
  async function once(offset){
   const start=performance.now();
   input.data.set(samples.subarray(offset,offset+4140));
   const {logits}=await session.run({input});
   try{
    if(logits.type!=="float32"||logits.dims.join()!=="1,"+labels.length)throw Error();
    let best=0;
    for(let k=0;k<labels.length;k++){
     if(!Number.isFinite(logits.data[k]))throw Error();
     if(logits.data[k]>logits.data[best])best=k;
    }
    const elapsed=performance.now()-start;
    return {answer:labels[best],elapsed};
   }finally{logits.dispose()}
  }
  for(let i=0;i<5;i++)await once(0);
  for(let i=0;i<samples.length;i+=4140){
   const {answer,elapsed}=await once(i);
   answers.push(answer);times.push(elapsed);
  }
  times.sort((a,b)=>a-b);
  const perf={modelBytes:bytes.byteLength,wasmBytes:linearBytes(),bankBytes:samples.byteLength,
   ioBytes:input.data.byteLength+4*labels.length,startupMs,count:times.length,
   p50Ms:times[Math.ceil(.5*times.length)-1],p95Ms:times[Math.ceil(.95*times.length)-1]};
  return {answers,perf};
 }finally{input.dispose();await session.release()}
}
self.onmessage=async({data:{samples,model}})=>{
 try{
  const result=await predict(model,samples);
  self.postMessage({...result,samples},[samples.buffer]);
 }catch{self.postMessage({error:true})}
};

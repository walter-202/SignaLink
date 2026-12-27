// Only downloaded, integrity-checked jobs. Keep one ONNX session at a time.
import * as ort from "./onnxruntime/wasm/ort.wasm.min.mjs";
ort.env.wasm.wasmPaths=new URL("./onnxruntime/wasm/",self.location.href).href;
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;

async function predict({bytes,labels},samples){
 const session=await ort.InferenceSession.create(bytes,{executionProviders:["wasm"]});
 const input=new ort.Tensor("float32",new Float32Array(4140),[1,30,138]);
 const answers=[];
 try{
  if(session.inputNames.join()!=="input"||session.outputNames.join()!=="logits")throw Error();
  for(let i=0;i<samples.length;i+=4140){
   input.data.set(samples.subarray(i,i+4140));
   const {logits}=await session.run({input});
   try{
    if(logits.type!=="float32"||logits.dims.join()!=="1,"+labels.length)throw Error();
    let best=0;
    for(let k=0;k<labels.length;k++){
     if(!Number.isFinite(logits.data[k]))throw Error();
     if(logits.data[k]>logits.data[best])best=k;
    }
    answers.push(labels[best]);
   }finally{logits.dispose()}
  }
  return answers;
 }finally{input.dispose();await session.release()}
}
self.onmessage=async({data:{samples,models}})=>{
 try{
  const predictions=[];
  for(const model of models)predictions.push(await predict(model,samples));
  self.postMessage({predictions});
 }catch{self.postMessage({error:true})}
};

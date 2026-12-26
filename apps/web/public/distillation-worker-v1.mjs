// Runs in a dedicated, disposable module worker. Only the local WASM backend is enabled.
import * as ort from "./onnxruntime/wasm/ort.wasm.min.mjs";
ort.env.wasm.wasmPaths = new URL("./onnxruntime/wasm/",self.location.href).href;
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;

async function measure(model, samples, truth, classes) {
  const start = performance.now();
  const session = await ort.InferenceSession.create(model.bytes, {executionProviders:["wasm"]});
  const startup = performance.now()-start;
  const values = new Float32Array(30*138);
  const tensor = new ort.Tensor("float32",values,[1,30,138]);
  const feeds = {input:tensor};
  try {
    if(session.inputNames.join()!=="input" || session.outputNames.join()!=="logits")throw Error();
    const run = async i=>{
      values.set(samples.subarray(i*4140,(i+1)*4140));
      const {logits} = await session.run(feeds);
      try {
        if(logits.type!=="float32" || logits.dims.join()!=="1,"+classes)throw Error();
        const v=logits.data;
        let best=0;
        for(let k=0;k<classes;k++){
          if(!Number.isFinite(v[k]))throw Error();
          if(v[k]>v[best])best=k;
        }
        return best;
      }finally{logits.dispose()}
    };
    const predictions=[],correct=Array(classes).fill(0),support=Array(classes).fill(0),guessed=Array(classes).fill(0);
    for(let i=0;i<truth.length;i++){
      const pred=await run(i);
      predictions.push(pred); guessed[pred]++; support[truth[i]]++;
      if(pred===truth[i])correct[pred]++;
    }
    if(support.some(n=>!n))throw Error();
    const hits=correct.reduce((a,b)=>a+b,0);
    const f1=correct.reduce((s,n,i)=>s+2*n/(support[i]+guessed[i]),0)/classes;
    // Batch timings to reduce rounding errors from low-resolution browser clocks.
    for(let i=0;i<20;i++)await run(i%truth.length);
    const timings=[];
    for(let i=0;i<40;i++){
      const then=performance.now();
      for(let j=0;j<32;j++)await run((32*i+j)%truth.length);
      timings.push((performance.now()-then)/32);
    }
    timings.sort((a,b)=>a-b);
    return {name:model.name,bytes:model.bytes.length,startup,hits,f1,correct,
      predictions,p50:(timings[19]+timings[20])/2,p95:timings[37]};
  }finally{tensor.dispose();await session.release()}
}

self.onmessage=async ({data:{models,samples,truth,labels}})=>{
  const results=[];
  try{
    for(const model of models){
      self.postMessage({progress:model.name});
      results.push(await measure(model,samples,truth,labels.length));
    }
    for(const row of results){
      const parent={control:"teacher",student:"control",int8:"student","control-int8":"control"}[row.name];
      if(!parent)continue;
      const ref=results.find(r=>r.name===parent);
      row.parent=parent;
      row.disagreements=row.predictions.filter((p,i)=>p!==ref.predictions[i]).length;
      row.drops=labels.filter((_,i)=>row.correct[i]<ref.correct[i]);
    }
    self.postMessage({results:results.map(({predictions,...rest})=>rest)});
  }catch{self.postMessage({error:true})}
};

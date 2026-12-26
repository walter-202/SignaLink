import assert from "node:assert/strict";
import { measureFrames, sampleInterval } from "../src/features/model-lab/quality-rules.ts";
import { extractLsbFeatures } from "../src/features/sign-recognition/domain/landmarks.ts";

const points = (n, x = .4, y = .5) => Array.from({ length:n }, () => ({x,y,z:0,visibility:1}));
const empty = { pose:null, leftHand:null, rightHand:null, timestampMs:0 };
const one = { ...empty, pose:points(33), rightHand:points(21) };
const two = { ...one, leftHand:points(21,.7) };
const crop = { ...two, leftHand:points(21,.99),rightHand:points(20) };
const occluded = { ...one, pose:points(33) };
occluded.pose[11].visibility=.32;
const invalid = { ...one, rightHand:points(21,NaN) };
assert.deepEqual(measureFrames([]),{frames:0,hands:0,framing:0,motion:0});
assert.deepEqual(measureFrames([empty,empty]),{frames:2,hands:0,framing:0,motion:0});
assert.deepEqual(measureFrames([one,one,two]),{frames:3,hands:100,framing:100,motion:0});
assert.deepEqual(measureFrames([one, { ...one,rightHand:points(21,.6) },one]),{frames:3,hands:100,framing:100,motion:100});
assert.deepEqual(measureFrames([crop,occluded]),{frames:2,hands:50,framing:50,motion:0});
assert.equal(measureFrames([invalid]).hands,0);
assert.equal(measureFrames([{...two,rightHand:points(21,.01)}]).hands,100);
for (const i of [0,11,12]) {
  const pose=points(33); pose[i].x=1;
  assert.equal(measureFrames([{ ...one,pose }]).framing,0);
}
for (const sample of [empty,one,two,crop,occluded]) {
  const f=extractLsbFeatures(sample);
  assert.equal(f.length,138);
  assert(f.every(Number.isFinite));
}
assert.equal(sampleInterval(Infinity),100);
assert.equal(sampleInterval(3000),33);
assert.equal(sampleInterval(15000),150);
console.log("OK. Casos sintéticos de encuadre, manos, movimiento, formatos de características e intervalo.");

// Exercise the actual analyzer with a deterministic decoder and detector. No camera or weights.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const lab=new URL("../src/features/model-lab/",import.meta.url);
const source=readFileSync(new URL("quality.ts",lab),"utf8")
 .replace(/^import \{ BrowserLandmarkDetector \}.*$/m,"const BrowserLandmarkDetector = globalThis.DetectorDouble;")
 .replace('from "../sign-recognition/domain/landmarks"', 'from "'+new URL("../sign-recognition/domain/landmarks.ts",lab).href+'"')
 .replace('from "./quality-rules"','from "'+new URL("quality-rules.ts",lab).href+'"');
const calls=[];
let closed=0, released=0, failed=false, input=one, duration=16000, video;
globalThis.window=globalThis;
globalThis.DetectorDouble=class {
  initialize(){return Promise.resolve();}
  async detect(v,time){assert.equal(v,video);calls.push(time);if(failed)throw Error("detect failed");return input}
  close(){closed++}
};
const decoder=()=>({
  currentTime:0,readyState:2,ended:false,
  play(){return Promise.resolve()},
  pause(){released++},removeAttribute(){},load(){},
  requestVideoFrameCallback(fn){
    return setImmediate(()=>{
      this.currentTime+=.04;
      if(this.currentTime*1000>=duration){this.ended=true;this.onended();return}
      fn(0,{mediaTime:this.currentTime})
    });
  },
  cancelVideoFrameCallback:clearImmediate,
});
globalThis.document={createElement:()=>video=decoder()};
const {analyze}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64"));
const ctrl=new AbortController(),media=new Blob(["dummy"]);
const q=await analyze(media,ctrl.signal,16000);
assert.equal(q.frames,100);
assert.equal(q.features.length,100);
assert.deepEqual(q.timeMs,calls);
assert(q.features.every(row=>row.length===138&&row.every(x=>Number.isFinite(x)&&Number(x.toFixed(5))===x)));
assert(calls.every((x,i)=>!i||x>calls[i-1]));
assert(calls.at(-1)>15500);
duration=2500;
const short=await analyze(media,ctrl.signal);
assert.equal(short.frames,25);
failed=true;
await assert.rejects(analyze(media,ctrl.signal),/detect failed/);
failed=false;
input=invalid;
await assert.rejects(analyze(media,ctrl.signal),/inválidos/);
input=one;
const pending=analyze(media,ctrl.signal);
ctrl.abort();
await assert.rejects(pending,{name:"AbortError"});
await assert.rejects(analyze(media,ctrl.signal),{name:"AbortError"});
assert.equal(closed,5);
assert.equal(released,5);
console.log("OK. Doble de decodificador e inferencia. Marcas temporales, máximo de 100 fotogramas, valores finitos, interrupción y liberación.");

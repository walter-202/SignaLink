import assert from "node:assert/strict";
import {evaluate,comparison} from "../src/features/model-lab/training-models.ts";
const sample=(participant,split,gloss,...x)=>({participant,split,gloss,features:x.map(n=>Array(138).fill(n))});
const data=[sample("P-1","train"," a ",0),sample("P-1","train","A",8),sample("P-1","train","B",10),
 sample("P-2","test","A",7,9),sample("P-2","test","b",9,11),sample("P-3","validation","Z",8)];
const r=evaluate(data);
assert.deepEqual([r.train,r.test,r.classes],[3,2,2]);
assert.deepEqual(r.results.map(m=>m.accuracy),[50,100]);
assert.ok(Math.abs(r.results[0].f1-100/3)<1e-8);
assert.equal(r.results[1].f1,100);
assert.deepEqual(evaluate(data.slice(0,-1)),r);
for(const bad of [[],data.slice(0,3),[...data,sample(" p-1 ","test","B",1)],[...data,sample("P-4","test","C",1)],
 [...data,sample("P-4","test","A",NaN)],[...data,{...data[0],features:[[1]]}],[...data,sample("P-4","test"," ",1)]]){
  assert.ok(evaluate(bad).error);assert.equal(evaluate(bad).results.length,0);
}
console.log("OK · centroides, 1-NN, macro F1, exclusiones y separación por persona");

const run=comparison();
const rows=Array.from({length:580},(_,i)=>({
 ...sample("P-"+(100+i),i<500?"train":"test",i%2?"A":"B",...i%2?[1,2,3,4]:[4,3,2,1]),
 timeMs:[0,33,66,99]
}));
for(let i=0;i<rows.length;i+=32)run.append(rows.slice(i,i+32));
const report=run.finish();
assert.equal(report.legacy,0);
assert.deepEqual(report.results.map(m=>m.accuracy),[50,50,100]);
assert.equal(evaluate([...rows,{...rows[0],timeMs:[0,0,1,2]}]).results.length,0);
const big=comparison();
for(let i=0;i<100;i++)big.append(rows.slice(0,90).concat(rows.slice(-10)));
assert.equal(big.finish().limited,true);
assert.deepEqual(big.finish().results.map(m=>m.accuracy),[50,100]);
big.append([rows[0]]);
assert.ok(big.finish().error);
console.log("OK · orden temporal, 580 y 10 000 muestras sintéticas, control de coste y tope");

import assert from "node:assert/strict";
import {evaluate} from "../src/features/model-lab/training-models.ts";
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

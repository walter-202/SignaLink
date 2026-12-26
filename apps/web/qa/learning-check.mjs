import {strict as assert} from "node:assert";
import {stripTypeScriptTypes} from "node:module";
import {readFileSync} from "node:fs";
const dir=new URL("../src/features/model-lab/",import.meta.url);
const source=readFileSync(new URL("training-learning.ts",dir),"utf8")
 .replace('"./training-models"',JSON.stringify(new URL("training-models.ts",dir).href));
const {learningRun}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64"));
const sample=(i,split,gloss,value)=>({
 sha256:String(i).padStart(64,"0"),participant:"P-"+(100+i),split,gloss,
 timeMs:[0,33,66],features:[0,1,2].map(()=>Array(138).fill(value))
});
const base=[sample(1,"train","A",0),sample(2,"train","B",5),
 sample(3,"validation","A",1),sample(4,"validation","B",6),sample(5,"test","C",5)];
const data=[...base,sample(6,"train","A",20),sample(7,"validation","D",1)];
const run=learningRun(data,base);
run.append(data.slice(0,4));
assert.throws(()=>run.finish(10));
run.append(data.slice(4));
const r=run.finish(10),a=r.priorities[0];
assert.deepEqual([r.regressions,r.validated,r.common,r.classes,r.newCount],[1,2,2,2,1]);
assert.deepEqual([a.label,a.before,a.after,a.confusion,a.missing],["A",1,0,["B",1],8]);
assert(!r.priorities.some(p=>p.label==="C"));
assert.equal(r.priorities.find(p=>p.label==="D").train,0);
assert.throws(()=>learningRun([...data,data[0]]));
assert.throws(()=>learningRun(base,data));
assert.throws(()=>learningRun([{...base[0],gloss:"D"},...data.slice(1)],base));
assert.throws(()=>learningRun([...data,{...sample(9,"validation","A",0),participant:base[0].participant}]));
const direct=learningRun(data);
direct.append([...data].reverse());
assert.equal(direct.finish(10).common,0);
assert.deepEqual(direct.finish(10).priorities.map(p=>[p.label,p.hits]).sort(),r.priorities.map(p=>[p.label,p.hits]).sort());
console.log("OK · regresión, confusión, exclusión de prueba, separación de personas, versiones y lotes");

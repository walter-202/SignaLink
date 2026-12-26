type Sample = {participant:string;split:string;gloss:string;features:number[][]};
type Score = {name:string;accuracy:number;f1:number};
type Report = {train:number;test:number;classes:number;results:Score[];error?:string};
type Point = {label:string;x:number[]};
const norm = (v:string) => typeof v==="string" ? v.normalize("NFC").trim().replace(/\s+/gu," ").toUpperCase() : "";
const mean = (rows:number[][]) => Array.from({length:138},(_,j)=>rows.reduce((sum,row)=>sum+row[j],0)/rows.length);

export function evaluate(samples:Sample[]):Report {
  const train:Point[]=[], test:Point[]=[], owners=new Map<string,string>();
  const classes=new Set<string>();
  const report = (results:Score[],error?:string):Report => ({
    train:train.length,test:test.length,classes:classes.size,results,...(error?{error}:{})
  });
  const invalid = () => ({train:0,test:0,classes:0,results:[],error:"Datos de evaluación inválidos."});
  if(!Array.isArray(samples)||samples.length>100)return invalid();
  for(const s of samples){
    const id=norm(s?.participant), label=norm(s?.gloss);
    if(!id||!label||!["train","validation","test"].includes(s.split))return invalid();
    if(owners.has(id)&&owners.get(id)!==s.split)return {...invalid(),error:"Hay participantes en más de un grupo."};
    owners.set(id,s.split);
    if(s.split==="validation")continue;
    const rows=s.features;
    if(!Array.isArray(rows)||!rows.length||rows.length>100)return invalid();
    for(const row of rows){
      if(!Array.isArray(row)||row.length!==138)return invalid();
      for(const n of row)if(!Number.isFinite(n)||Math.abs(n)>1e6)return invalid();
    }
    if(s.split==="train")classes.add(label);
    (s.split==="train"?train:test).push({label,x:mean(rows)});
  }
  if(classes.size<2||!test.length)return report([],"Se necesitan dos glosas en entrenamiento y personas de prueba.");
  const tested=new Set(test.map(p=>p.label));
  if(tested.size!==classes.size||[...tested].some(c=>!classes.has(c)))return report([],"Cada glosa necesita tomas de entrenamiento y de prueba.");
  const labels=[...classes].sort();
  const centers=labels.map(label=>({label,x:mean(train.filter(p=>p.label===label).map(p=>p.x))}));
  function score(name:string,points:Point[]):Score {
    const guesses=test.map(t=>{
      let best=Infinity, guess="";
      for(const p of points){
        const d=p.x.reduce((sum,v,i)=>sum+(v-t.x[i])**2,0);
        if(d<best||(d===best&&p.label<guess)){best=d;guess=p.label}
      }
      return guess;
    });
    const correct=test.filter((p,i)=>p.label===guesses[i]).length;
    const macro=labels.reduce((sum,l)=>{
      const tp=test.filter((p,i)=>p.label===l&&guesses[i]===l).length;
      return sum+2*tp/(test.filter(p=>p.label===l).length+guesses.filter(g=>g===l).length);
    },0)/labels.length;
    return {name,accuracy:100*correct/test.length,f1:100*macro};
  }
  return report([score("Centroide",centers),score("Vecino más cercano",train)]);
}

type Sample = {participant:string;split:string;gloss:string;features:number[][];timeMs?:number[]|null};
type Score = {name:string;accuracy:number;f1:number};
type Report = {train:number;test:number;classes:number;results:Score[];error?:string};
type Point = {label:string;x:number[]};
const norm = (v:string) => typeof v==="string" ? v.normalize("NFC").trim().replace(/\s+/gu," ").toUpperCase() : "";
const mean = (rows:number[][]) => Array.from({length:138},(_,j)=>rows.reduce((sum,row)=>sum+row[j],0)/rows.length);


export function temporalVector(s:Sample){
   const rows=s.features,t=s.timeMs;
   if(!Array.isArray(rows)||!rows.length||rows.length>100||
      rows.some(r=>!Array.isArray(r)||r.length!==138||r.some(n=>!Number.isFinite(n)||Math.abs(n)>1e6))){
     throw Error("Características inválidas.");
   }
   if(t!=null&&(!Array.isArray(t)||t.length!==rows.length||
      t.some((v,i)=>!Number.isInteger(v)||v<0||v>17000||(i>0&&v<=t[i-1])))){
     throw Error("Tiempos inválidos.");
   }
   const cut=t?(t[0]+t[t.length-1])/2:(rows.length-1)/2;
   const at=Math.max(1,rows.findIndex((_,i)=>(t?.[i]??i)>cut));
   const early=mean(rows.slice(0,at)),late=rows.length>1?mean(rows.slice(at)):early;
   return mean(rows).concat(late.map((v,i)=>v-early[i]));
}

// Online projection keeps two fixed-size vectors per approved sample.
// V1 has no clock. Never label index-based timing as a measurement.
export function comparison(){
 const train:Point[]=[], test:Point[]=[], owners=new Map<string,string>();
 const classes=new Set<string>();
 let count=0, bad="", legacy=0;
 function append(samples:Sample[]){
  if(!Array.isArray(samples)||(count+=samples.length)>10000){bad="Límite de 10 000 tomas.";return}
  for(const s of samples){
   const id=norm(s?.participant),label=norm(s?.gloss);
   if(!id||!label||!["train","validation","test"].includes(s.split)){bad="Datos inválidos.";return}
   if(owners.has(id)&&owners.get(id)!==s.split){bad="Hay participantes en más de un grupo.";return}
   owners.set(id,s.split);
   if(s.split==="validation")continue;
   let x:number[];
   try{x=temporalVector(s)}catch{bad="Características o tiempos inválidos.";return}
   if(!s.timeMs)legacy++;
   if(s.split==="train")classes.add(label);
   (s.split==="train"?train:test).push({label,x});
  }
 }
 function finish(temporal=true):Report & {legacy:number;limited:boolean}{
  const limited=train.length*test.length>200000;
  const report=(results:Score[],error?:string)=>({
    train:train.length,test:test.length,classes:classes.size,results,error,legacy,limited
  });
  if(bad)return report([],bad);
  if(classes.size<2||!test.length)return report([],"Se necesitan dos glosas en entrenamiento y personas de prueba.");
  const tested=new Set(test.map(p=>p.label));
  if(tested.size!==classes.size||[...tested].some(c=>!classes.has(c)))return report([],"Cada glosa necesita tomas de entrenamiento y de prueba.");
  const labels=[...classes].sort();
  if(classes.size*test.length>500000)return report([],"Demasiadas comparaciones para este equipo. Usa el evaluador externo.");
  function average(points:Point[]){
   const sums=Array(276).fill(0) as number[];
   for(const p of points)for(let i=0;i<sums.length;i++)sums[i]+=p.x[i];
   return sums.map(n=>n/points.length);
  }
  const centers=labels.map(label=>({label,x:average(train.filter(p=>p.label===label))}));
  function score(name:string,points:Point[],width=138):Score {
    const guesses=test.map(t=>{
      let best=Infinity, guess="";
      for(const p of points){
        let d=0; for(let j=0;j<width;j++)d+=(p.x[j]-t.x[j])**2;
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

  const results=[score("Centroide",centers)];
  if(!limited)results.push(score("Vecino más cercano",train));
  if(temporal)results.push(score("Centroide temporal",centers,276));
  return report(results);
 }
 return {append,finish};
}
export function evaluate(samples:Sample[]){
 const run=comparison();
 run.append(samples);
 return run.finish(false);
}

import {levels} from "../sign-recognition/application/recognition-levels";

export type Meta={participant:string;region:string;gloss:string;sha256:string;split:string};
export type Dataset={version:number;synthetic:boolean;samples:Meta[]};
export type Model={id:string;revision:number;version:number;parent_id:string|null;synthetic:boolean;
 model_sha256:string;metrics:{labels:string[];architecture:string;parent_sha256?:string;parent_revision?:number}};
export type Seal={schema:"signalink.bank/v1";version:number;synthetic:boolean;total:number;sha256:string};
export const norm=(s:string)=>s.normalize("NFC").trim().toUpperCase();
export const basic:string[]=levels.basic.labels.filter(label=>label!==" ");
export const validHash=(s:string)=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const regions:Record<string,string>={LP:"La Paz",CB:"Cochabamba",SC:"Santa Cruz",OR:"Oruro",PT:"Potosí",
 CH:"Chuquisaca",TJ:"Tarija",BE:"Beni",PD:"Pando",BO:"Sin especificar"};
const tier=(label:string)=>basic.includes(label)?"1 · Básico":
 levels.daily.labels.includes(label)?"2 · Presentación":
 levels.general.labels.includes(label)?"3 · Profesiones y ciudades":"Ampliación sin nivel";
export async function hash(bytes:ArrayBuffer){
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
}
export const fingerprint=(value:unknown)=>hash(new TextEncoder().encode(JSON.stringify(value)).buffer);

// Return a stable order for the paired predictions. Participant codes stay in memory.
export function inspect(data:Dataset){
 if(!Number.isSafeInteger(data.version)||data.version<1||typeof data.synthetic!=="boolean"||
    !Array.isArray(data.samples)||!data.samples.length||data.samples.length>10000)throw Error("Versión inválida.");
 const people=new Map<string,string>(),ids=new Set<string>();
 for(const row of data.samples){
  const who=norm(row.participant);
  if(!who||!norm(row.gloss)||!Object.hasOwn(regions,row.region)||!validHash(row.sha256)||ids.has(row.sha256)||
    !["train","validation","test"].includes(row.split))throw Error("Metadatos incompletos o toma duplicada.");
  if(people.has(who)&&people.get(who)!==row.split)throw Error("Un participante aparece en varios grupos.");
  people.set(who,row.split);ids.add(row.sha256);
 }
 return data.samples.filter(r=>r.split==="test").sort((a,b)=>a.sha256<b.sha256?-1:1);
}

export function independent(bank:Meta[],source:Dataset){
 inspect(source);
 const people=new Set(bank.map(r=>norm(r.participant)));
 const ids=new Set(bank.map(r=>r.sha256));
 for(const r of source.samples){
  if(r.split==="test")continue;
  if(people.has(norm(r.participant))||ids.has(r.sha256))
   throw Error("Hay participantes o tomas del banco en entrenamiento o validación. Elige otra versión.");
 }
}

export function assertSeal(file:Seal,actual:Seal){
 if(!file||file.schema!==actual.schema||file.version!==actual.version||file.synthetic!==actual.synthetic||
    file.total!==actual.total||file.sha256!==actual.sha256)
  throw Error("La reserva no coincide con el manifiesto. Comprueba el dataset y sus tomas.");
}

type Group={name:string;n:number;before:number;after:number;lost:number;gained:number;people:number};
export function summarize(bank:Meta[],base:string[],next:string[],original:string[],outputs:string[]){
 if(!bank.length||base.length!==bank.length||next.length!==bank.length)throw Error("Predicciones incompletas.");
 const people=new Map<string,string>();
 for(const r of bank){
  const id=norm(r.participant);
  if(!people.has(id))people.set(id,"Persona "+String(people.size+1).padStart(2,"0"));
 }
 function group(key:(r:Meta)=>string){
  const groups=new Map<string,Group>(),owners=new Map<string,Set<string>>();
  bank.forEach((row,i)=>{
   const name=key(row),label=norm(row.gloss);
   if(!groups.has(name)){
    groups.set(name,{name,n:0,before:0,after:0,lost:0,gained:0,people:0});
    owners.set(name,new Set());
   }
   const g=groups.get(name)!;
   owners.get(name)!.add(norm(row.participant));g.people=owners.get(name)!.size;
   const a=base[i]===label,b=next[i]===label;
   g.n++;g.before+=Number(a);g.after+=Number(b);
   g.lost+=Number(a&&!b);g.gained+=Number(!a&&b);
  });
  return [...groups.values()].sort((a,b)=>b.lost-a.lost||a.name.localeCompare(b.name,"es"));
 }
 const signs=group(r=>norm(r.gloss));
 const missing=basic.filter(label=>!signs.some(g=>g.name===label));
 const absent=basic.filter(label=>!outputs.includes(label));
 const drops=signs.filter(s=>basic.includes(s.name)&&s.lost).map(s=>s.name);
 const old=new Set(original),current=new Set(outputs);
 const coverage=group(r=>{
  const label=norm(r.gloss);
  if(old.has(label))return current.has(label)?"Comunes":"Solo en la base";
  return current.has(label)?"Nuevas":"Sin cobertura";
 });
 const macro=(k:"before"|"after")=>signs.reduce((sum,g)=>sum+g[k]/g.n,0)/signs.length;
 return {coverage,total:group(()=>"Todas")[0],macroBefore:macro("before"),macroAfter:macro("after"),missing,absent,drops,
  groups:{Nivel:group(r=>tier(norm(r.gloss))),Departamento:group(r=>regions[r.region]),
   Participante:group(r=>people.get(norm(r.participant))!),Seña:signs}};
}

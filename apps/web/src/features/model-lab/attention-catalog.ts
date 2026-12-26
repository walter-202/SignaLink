import { planPilot } from "./training-priorities";
import { levels } from "../sign-recognition/application/recognition-levels";
import { LSB_REFERENCE_V4 } from "../sign-recognition/domain/model-catalog";
import { DACTYLOLOGY_CATALOG } from "../lsb-catalog/domain/dactylology-catalog";
import { resolveLsbExpression } from "../lsb-catalog/application/resolve-lsb-expression";
import { proposals } from "./catalog";

// Spanish elicitation prompts. Never feed these directly into the recognition or animation pipeline.
export const situations = [
  ["Solicitar turno", "TURNO", "¿Para qué trámite necesita el turno?"],
  ["Consultar requisitos", "REQUISITOS", "Le mostraré la lista de requisitos por escrito."],
  ["Preguntar el costo", "COSTO", "Voy a verificar el costo y mostrarle el importe."],
  ["Saber dónde pagar", "PAGAR", "Voy a confirmar dónde se realiza el pago."],
  ["Pedir ayuda", "AYUDA", "¿Prefiere que escriba la información o que solicitemos un intérprete?"],
  ["Renovar un documento", "RENOVAR", "¿Qué documento necesita renovar?"],
  ["Consultar el estado", "ESTADO", "¿Tiene el número de su trámite?"],
  ["Confirmar una cita", "CITA", "¿Quiere confirmar esta cita?"],
  ["Cambiar la fecha", "FECHA", "¿Qué fecha le conviene?"],
  ["Cancelar un trámite", "CANCELAR", "¿Desea cancelar o solo cambiar la fecha?"],
  ["Pedir que repitan", "REPETIR", "¿Quiere que lo explique de otra manera?"],
  ["Consultar horarios", "HORARIO", "Voy a verificar el horario de atención."],
  ["Pedir indicaciones", "DÓNDE", "¿Qué oficina busca?"],
  ["Entregar documentos", "DOCUMENTO", "Revisemos juntos la lista de documentos."],
  ["Solicitar una copia", "COPIA", "¿De qué documento necesita una copia?"],
  ["Corregir datos", "CORREGIR", "¿Qué dato desea corregir?"],
  ["Entender un rechazo", "RECHAZO", "Vamos a revisar el motivo por escrito."],
  ["Reportar un extravío", "EXTRAVÍO", "¿Qué documento perdió?"],
  ["Pedir un intérprete", "INTÉRPRETE", "Voy a consultar la disponibilidad de un intérprete de LSB."],
  ["Confirmar la recepción", "RECIBIR", "¿Desea un comprobante de recepción?"],
] as const;

export const essentials: readonly string[] = ["AYUDA", "SÍ", "NO", "REPETIR", "INTÉRPRETE"];
const all = [...essentials, ...situations.map(s => s[1]), ...LSB_REFERENCE_V4.labels];
export const terms = Array.from(new Set(all)).filter(label => label.trim());
export const keyOf = (v:string) => v.normalize("NFC").trim().replace(/\s+/g," ").toUpperCase();

export function section(label:string) {
  if (essentials.includes(label)) return "Básico pendiente";
  if (levels.basic.labels.some(v=>v===label)) return "Básico";
  if (levels.daily.labels.some(v=>v===label)) return "Presentación";
  if (levels.jobs.labels.includes(label)) return "Profesiones";
  if (levels.places.labels.includes(label)) return "Ciudades";
  return "Trámites";
}

export function reference(label:string) {
  const match = resolveLsbExpression(label);
  const entry = match.status === "matched" ? match.expression : null;
  const letter = DACTYLOLOGY_CATALOG.find(d=>d.label===label);
  return {
    inCamera: LSB_REFERENCE_V4.labels.some(v=>v===label),
    page: entry?.page,
    preview: entry?.animationStatus==="provisional" ? "Clip de demostración" :
      letter?.readiness==="provisional" ? "Pose de deletreo" : null,
  };
}

export function intentId(scenario:typeof situations[number]) {
  // The original index is the server contract. Fail closed on missing intents.
  return proposals.indexOf(scenario[0]);
}

export const properties = {
  priority: ["Normal","Alta","Obligatoria"],
  movement: ["Por evaluar","Estático","Dinámico","Secuencia"],
  hands: ["Por evaluar","Una","Dos","Variable"],
  face: ["Por evaluar","Necesario","No requerido"],
  region: ["Por revisar","BO","BE","CB","CH","LP","OR","PD","PT","SC","TJ"],
} as const;
export type Attribute = keyof typeof properties;
export type Notes = {[K in Attribute]: typeof properties[K][number]};
export type Draft = Record<string,Notes>;
export const fields = Object.keys(properties) as Attribute[];
export function defaultNotes(label:string):Notes {
  return {priority: essentials.includes(label)||section(label)==="Básico"?"Obligatoria":label==="TURNO"?"Alta":"Normal",
    movement:"Por evaluar",hands:"Por evaluar",face:"Por evaluar",region:"Por revisar"};
}

export function serialize(draft:Draft) {
  return JSON.stringify({schema:"signalink.attention-catalog/v1",edits:draft},null,2);
}
export function parseDraft(value:string):Draft {
  const parsed=JSON.parse(value);
  if(parsed?.schema!=="signalink.attention-catalog/v1"||!parsed.edits||typeof parsed.edits!=="object"||
     Array.isArray(parsed.edits))throw Error();
  const clean:Draft={};
  for(const [label,record] of Object.entries(parsed.edits)){
    if(!terms.includes(label)||!record||typeof record!=="object"||Object.keys(record).length!==fields.length)throw Error();
    const notes=record as Notes;
    for(const field of fields)if(!properties[field].some(x=>x===notes[field]))throw Error();
    if(defaultNotes(label).priority==="Obligatoria"&&notes.priority!=="Obligatoria")throw Error();
    clean[label]=notes;
  }
  return clean;
}

type Summary={version:number;synthetic:boolean;samples:{gloss:string;participant:string;split:string;region:string;variant?:string|null}[]};
type Report={version:number;revision:number;synthetic:boolean;metrics:{
  labels:string[];f1_by_label?:number[];
  active?:{policy:string;classes:{label:string;confused_with:string|null}[]};
}};
export function summarize(data:Summary,version:number,report?:Report|null){
  if(data?.version!==version||typeof data.synthetic!=="boolean"||!Array.isArray(data.samples)||data.samples.length>10000)throw Error();
  const rows=new Map<string,{n:number;people:Set<string>;regions:Set<string>;variants:Set<string>;test:number}>();
  for(const s of data.samples){
    if(typeof s.gloss!=="string"||typeof s.participant!=="string"||!["train","validation","test"].includes(s.split))throw Error();
    const key=keyOf(s.gloss);
    if(!terms.includes(key))continue;
    const r=rows.get(key)??{n:0,people:new Set<string>(),regions:new Set<string>(),variants:new Set<string>(),test:0};
    r.n++;
    r.people.add(s.participant);
    if(s.region&&s.region!=="BO")r.regions.add(s.region);
    if(s.variant?.trim())r.variants.add(s.variant.trim());
    if(s.split==="test")r.test++;
    rows.set(key,r);
  }
  const metrics=report?.version===version&&report.synthetic===data.synthetic ? report.metrics : null;
  const labels=metrics?.labels;
  const scores=Array.isArray(labels)&&labels.every(l=>typeof l==="string")?labels.map(keyOf):[];
  const f1=metrics?.f1_by_label;
  const valid=Array.isArray(f1)&&f1.length===scores.length&&new Set(scores).size===scores.length;
  const stats=terms.map(label=>{
    const r=rows.get(label),i=scores.indexOf(label);
    const score=valid&&i>=0&&r?.test?f1[i]:undefined;
    const active=metrics?.active;
    const other=active?.policy==="validation/v1"&&Array.isArray(active.classes)?
      active.classes.find(c=>c?.label===label)?.confused_with:null;
    return [label,{count:r?.n??0,people:r?.people.size??0,regions:r?.regions.size??0,variants:r?.variants.size??0,
      f1:typeof score==="number"&&score>=0&&score<=1?score:null,
      confusion:typeof other==="string"&&scores.includes(other)&&other!==label?other:null}] as const;
  });
  return {pilot:planPilot(data.samples,10),version,synthetic:data.synthetic,revision:metrics?report?.revision:undefined,stats:new Map(stats)};
}

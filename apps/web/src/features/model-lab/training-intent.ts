import model from "./training-intent-r2.json";
import updated from "./training-intent-r3.json";

export const topics = {
  "@INICIO": "Inicio de conversación",
  "@TURNO": "¿Para qué necesitas el turno?",
  "@REQUISITOS": "¿De qué trámite buscas requisitos?",
  "@AYUDA": "¿En qué necesitas ayuda?",
  "@OTRO": "Otra consulta",
};
export type Topic = keyof typeof topics;

export const outputs: Record<string, string> = {
  appointment: "Pedir un turno", requirements: "Consultar requisitos",
  bookingDocument: "Turno para un documento", requirementsDocument: "Requisitos de un documento",
  help: "Pedir ayuda", repeat: "Pedir otra explicación", cost: "Consultar el costo",
  interpreter: "Solicitar intérprete",
};
const baseWords = new Map(model.vocab.map((term,index)=>[term,index]));
const newWords = new Map(updated.vocab.map((term,index)=>[term,index]));
const blocked = new Set(["SÍ","NO","O","Y","CANCELAR"]);

function project(values:number[], matrix:number[][], offset:number[]) {
  return offset.map((b,col)=>values.reduce((sum,value,row)=>sum+value*matrix[row][col],b));
}

// Mirror the trainer, including left padding, the final topic token and rejection.
export function classify(text:string, topic:Topic) {
  const tokens=text.normalize("NFC").toUpperCase().replace(/[¿?¡!.,;:]+/g," ").trim().split(/\s+/);
  if(tokens.length>=model.steps || tokens.some(t=>!/^\p{L}+$/u.test(t)||blocked.has(t)||!baseWords.has(t)))
    return {label:null,title:"Pedir aclaración",why:"Mensaje vacío, ambiguo o fuera del vocabulario.",score:null};
  const {label,score}=run(model,baseWords,tokens,topic,0.20);
  return {label,title:label?outputs[label]:"Pedir aclaración",score};
}

type Network = typeof model;
function run(model:Network, words:Map<string,number>,
             tokens:string[], topic:Topic, margin:number) {
  const [embedding, recurrent, head, bias] = model.weights as [number[][],number[][],number[][],number[]];
  const ids=[...tokens,topic].map(t=>words.get(t)!);
  let state=Array<number>(recurrent.length).fill(0);
  for(const id of [...Array(model.steps-ids.length).fill(0),...ids])
    state=project(state,recurrent,embedding[id]).map(Math.tanh);
  const logits=project(state,head,bias);
  const exp=logits.map(x=>Math.exp(x-Math.max(...logits)));
  const sum=exp.reduce((a,b)=>a+b,0);
  const ranked=exp.map((v,i)=>({score:v/sum,label:model.labels[i]})).sort((a,b)=>b.score-a.score);
  const best=ranked[0], gap=best.score-ranked[1].score;
  const label=best.score>=model.threshold&&gap>=margin?best.label:null;
  return {label,score:best.score,gap};
}
export const threshold = updated.threshold;

const {policy}=updated;
const modifiers = new Map(Object.entries(policy.modifiers));
const support = new Map<string,Record<string,string>>(Object.entries(policy.support));
const clarify = (why:string, score:number|null=null, gap:number|null=null)=>({
  action:"clarify",label:null,score,gap,title:"Pedir aclaración",why
});

// A rule may veto a prediction. Only the network can propose an intent.
export function classifyContext(text:string, topic:Topic) {
  const words=text.normalize("NFC").toUpperCase().replace(/[¿?¡!.,;:]+/g," ").trim().split(/\s+/);
  if(!text.trim())return clarify("Escribe un mensaje ficticio para hacer la prueba.");
  if(!Object.hasOwn(topics,topic) || words.length>=updated.steps ||
     words.some(w=>!/^\p{L}+$/u.test(w)||blocked.has(w)||!newWords.has(w)))
    return clarify("Hay una negación, una alternativa o palabras fuera del vocabulario.");
  const content=words.filter(w=>!policy.neutral.includes(w)&&!modifiers.has(w));
  if(content.length!==1||words.some(w=>modifiers.has(w)&&modifiers.get(w)!==content[0]))
    return clarify("No se distingue una sola solicitud. Pregunta qué necesita la persona.");
  const options=support.get(content[0]);
  if(!options)return clarify("Falta evidencia para interpretar este mensaje.");
  const labels=new Set(Object.values(options));
  const independent=labels.size===1;
  const chosen=independent?"@INICIO":topic;
  const expected=independent?[...labels][0]:topic!=="@INICIO"?options[topic]:undefined;
  if(!expected)return clarify("La pregunta anterior no permite distinguir entre turno y requisitos.");
  if(words[0]==="POR"&&words[1]==="FAVOR")words.splice(0,2);
  if(words.at(-1)==="GRACIAS")words.pop();
  if(words.at(-2)==="POR"&&words.at(-1)==="FAVOR")words.splice(-2);
  const {label,score,gap}=run(updated,newWords,words,chosen,policy.margin);
  if(!label)return clarify("Puntuación o separación insuficiente entre las dos primeras opciones.",score,gap);
  if(label!==expected)return clarify("La red y los ejemplos de referencia no coinciden.",score,gap);
  const action=independent?(topic==="@INICIO"?"direct":"reset"):"retain";
  const why=action==="retain"?"La pregunta ayuda a distinguir el significado de esta respuesta.":
    action==="reset"?"El mensaje expresa una solicitud propia. Se descarta la pregunta anterior.":
    "Se interpreta el primer mensaje por sí solo.";
  return {label,score,gap,action,title:outputs[label],why};
}

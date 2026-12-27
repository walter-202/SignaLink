import model from "./training-intent-r2.json";

export const topics = {
  "@INICIO": "Inicio de conversación",
  "@TURNO": "¿Para qué necesitas el turno?",
  "@REQUISITOS": "¿De qué trámite buscas requisitos?",
  "@AYUDA": "¿En qué necesitas ayuda?",
  "@OTRO": "Otra consulta",
};
export type Topic = keyof typeof topics;

const outputs: Record<string, string> = {
  appointment: "Pedir un turno", requirements: "Consultar requisitos",
  bookingDocument: "Turno para un documento", requirementsDocument: "Requisitos de un documento",
  help: "Pedir ayuda", repeat: "Pedir otra explicación", cost: "Consultar el costo",
  interpreter: "Solicitar intérprete",
};
const [embedding, recurrent, head, bias] = model.weights as [number[][],number[][],number[][],number[]];
const words = new Map(model.vocab.map((term,index)=>[term,index]));
const blocked = new Set(["SÍ","NO","O","Y","CANCELAR"]);

function project(values:number[], matrix:number[][], offset:number[]) {
  return offset.map((b,col)=>values.reduce((sum,value,row)=>sum+value*matrix[row][col],b));
}

// Mirror the trainer, including left padding, the final topic token and rejection.
export function classify(text:string, topic:Topic) {
  const tokens=text.normalize("NFC").toUpperCase().replace(/[¿?¡!.,;:]+/g," ").trim().split(/\s+/);
  if(tokens.length>=model.steps || tokens.some(t=>!/^\p{L}+$/u.test(t)||blocked.has(t)||!words.has(t)))
    return {label:null,title:"Pedir aclaración",why:"Mensaje vacío, ambiguo o fuera del vocabulario.",score:null};
  const ids=[...tokens,topic].map(t=>words.get(t)!);
  let state=Array<number>(recurrent.length).fill(0);
  for(const id of [...Array(model.steps-ids.length).fill(0),...ids])
    state=project(state,recurrent,embedding[id]).map(Math.tanh);
  const logits=project(state,head,bias);
  const exp=logits.map(x=>Math.exp(x-Math.max(...logits)));
  const sum=exp.reduce((a,b)=>a+b,0);
  const ranked=exp.map((v,i)=>({score:v/sum,label:model.labels[i]})).sort((a,b)=>b.score-a.score);
  const best=ranked[0], gap=best.score-ranked[1].score;
  const label=best.score>=model.threshold&&gap>=0.20?best.label:null;
  return {label,title:label?outputs[label]:"Pedir aclaración",score:best.score,
    why:label?"Hipótesis del modelo de prueba.":"Puntuación o separación entre opciones insuficiente."};
}
export const threshold = model.threshold;

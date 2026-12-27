import {useState} from "react";
import {classify, classifyContext, threshold, topics, type Topic} from "./training-intent";
import TrainingClarifications from "./TrainingClarifications";
import report from "./training-context-report.json";
import "./training-dialogue.css";

const actions: Record<string,string> = {
  retain:"Conservar el tema", reset:"Usar solo el mensaje", direct:"Inicio", clarify:"Contexto insuficiente"
};
const samples = ["Documento","Costo","Turno o ayuda"];
const percent=(x:number)=>(100*x).toLocaleString("es-BO",{maximumFractionDigits:1})+" %";
const {reserveSwitch, reserveContinuation, reserveAmbiguous, known, legacySwitch, legacyAmbiguous}=report.groups;

export default function TrainingDialogue(){
 const [topic,choose]=useState<Topic>("@TURNO");
 const [text,write]=useState("Costo");
 const result=classifyContext(text,topic);
 const original=classify(text,topic);
 return <section className="dialogue-lab" aria-label="Ensayo de intenciones">
  <small>LABORATORIO · REVISIÓN 3 · 8 INTENCIONES</small>
  <h2>¿Cambió el tema de la conversación?</h2>
  <p>Prueba con ejemplos ficticios. La pregunta se elige manualmente y el análisis se ejecuta en este dispositivo.</p>
  <div className="dialogue-demo">
   <div>
    <label>Pregunta anterior
     <select value={topic} onChange={e=>choose(e.target.value as Topic)}>
      {Object.entries(topics).map(([id,label])=><option key={id} value={id}>{label}</option>)}
     </select>
    </label>
    <label>Mensaje confirmado de prueba
     <input autoComplete="off" maxLength={120} value={text} onChange={e=>write(e.target.value)}/>
    </label>
    <div className="dialogue-examples" role="group" aria-label="Ejemplos">
     {samples.map(t=><button key={t} aria-pressed={t===text} onClick={()=>write(t)}>{t}</button>)}
    </div>
   </div>
   <div className="dialogue-result" aria-live="polite" data-rejected={!result.label}>
    <small>R3 · {actions[result.action]}</small>
    <strong>{result.title}</strong>
    <p>{result.why}</p>
    {result.score!==null&&result.gap!==null&&<span>Puntuación {percent(result.score)} · Margen {percent(result.gap)}</span>}
    <div className="dialogue-before">R2 · {original.title}</div>
   </div>
  </div>
  <TrainingClarifications/>
  <h3>24 pruebas sintéticas sin coincidencias con el entrenamiento</h3>
  <div className="dialogue-stats">
   {([["Cambios de tema",reserveSwitch],["Continuaciones",reserveContinuation],["Mensajes ambiguos",reserveAmbiguous]] as const)
    .map(([name,group])=>{
     const {r2,r3}=group;
     const ambiguous=group===reserveAmbiguous;
     return <div key={name}>{name}
      <strong>{ambiguous?r3.refused:r3.correct} de {r3.total}</strong>
      {ambiguous?"Aclaraciones correctas":"Aciertos"} · R2 obtuvo {ambiguous?r2.refused:r2.correct}
      <span>{r3.errors} errores · {r3.refused} aclaraciones</span>
     </div>;
    })}
  </div>
  <p className="dialogue-warning"><b>Solo para evaluación.</b> En {reserveSwitch.r3.refused+reserveContinuation.r3.refused} de 16 mensajes con una intención definida, la red y sus reglas pidieron aclaración. Esta prueba en español no valida la comprensión de LSB.</p>
  <details><summary>Ver métricas y límites del ensayo</summary>
   <p>En los diez cambios de tema ya conocidos, los aciertos pasaron de {legacySwitch.r2.correct} a {legacySwitch.r3.correct}. En los doce mensajes ambiguos iniciales las aclaraciones correctas pasaron de {legacyAmbiguous.r2.refused} a {legacyAmbiguous.r3.refused}.</p>
   <p>Conversaciones con dos mensajes correctos · {known.r2.complete} → {known.r3.complete} de {known.r3.conversations}. Tras normalizar el texto, {known.overlap} de {known.r3.total} entradas coincidieron con ejemplos de entrenamiento. Estos casos quedan fuera de las 24 pruebas de reserva.</p>
   <p>Se conserva una pregunta anterior si distingue significados de una misma palabra.
    Se pide aclaración ante mensajes desconocidos, contradictorios o con varias solicitudes.</p>
   <p>Umbral de puntuación · {percent(threshold)}. Margen mínimo entre las dos mejores opciones · 20 puntos.
    La puntuación puede ser alta incluso cuando la interpretación es incorrecta.</p>
  </details>
 </section>;
}

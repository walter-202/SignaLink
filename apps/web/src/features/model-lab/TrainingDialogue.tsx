import {useState} from "react";
import {classify, threshold, topics, type Topic} from "./training-intent";
import report from "./training-intent-report.json";
import "./training-dialogue.css";

export default function TrainingDialogue(){
 const [topic,choose]=useState<Topic>("@TURNO");
 const [text,write]=useState("Documento");
 const result=classify(text,topic);
 const {before,after,overall,context,memory}=report;
 return <section className="dialogue-lab" aria-label="Ensayo de intenciones">
  <small>RED RECURRENTE · REVISIÓN 2 · 8 INTENCIONES</small>
  <h2>Una respuesta, dos significados</h2>
  <p>Cambia la pregunta y conserva «Documento». El contexto se indica a mano en este ensayo local.
   Usa ejemplos ficticios. La cámara y la atención real siguen igual.</p>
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
   </div>
   <div className="dialogue-result" aria-live="polite" data-rejected={!result.label}>
    <small>Resultado local</small><strong>{result.title}</strong>
    {result.score!==null&&<span>Puntuación · {(result.score*100).toFixed(1)} %</span>}
    <p>{result.why} El tema anterior puede sesgar la respuesta.</p>
   </div>
  </div>
  <h3>Comparación sobre las mismas {before.conversations} conversaciones</h3>
  <div className="dialogue-stats">
   <div>Base · 6 intenciones<strong>{before.complete} de {before.conversations}</strong>Conversaciones completas</div>
   <div>Incremental · 8 intenciones<strong>{after.complete} de {after.conversations}</strong>Conversaciones completas</div>
   <div>Pruebas de rechazo<strong>{before.refused} → {after.refused} de {after.challenges}</strong>Aclaraciones correctas</div>
  </div>
  {report.regressions.includes("rejection")&&<p className="dialogue-warning">
   <b>Empeoró el rechazo de mensajes ambiguos.</b> La revisión aceptó {after.challenges-after.refused} de {after.challenges} casos que requerían aclaración. Se mantiene fuera de atención.
  </p>}
  <details><summary>Ver métricas y límites del ensayo</summary>
   <p>Con las ocho intenciones acertó ambos mensajes en {overall.complete} de {overall.conversations} conversaciones.
    Acertó {overall.correct} de {overall.turns} mensajes y se abstuvo en {overall.turns-overall.answered}.</p>
   <p>En {context.total} respuestas sobre documentos, acertó {context.linked} con el tema indicado y {context.alone} sin él.</p>
   <p>Cambios de tema · {report.switches.total} casos adicionales. Dio {report.switches.wrong} respuestas erróneas y se abstuvo en {report.switches.rejected}. Puede dar demasiado peso a la pregunta anterior.</p>
   <p>Reutilizó {memory.retained} de {memory.available} ejemplos anteriores y añadió {memory.added} nuevos.
    Se conservó el conjunto de evaluación. Umbral de validación · {threshold*100} %. Margen mínimo · 20 puntos.</p>
   <p>Los datos son plantillas en español. La puntuación no es una probabilidad calibrada de acierto
    ni mide comprensión de LSB. Prueba «No quiero turno» o «Turno o ayuda».</p>
  </details>
 </section>;
}

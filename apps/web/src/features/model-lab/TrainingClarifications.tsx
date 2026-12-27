import {useState} from "react";
import {classifyContext, outputs, topics, type Topic} from "./training-intent";
import library from "./training-clarifications.json";
import trial from "./training-clarifications-report.json";
import report from "./training-context-report.json";

const sections = ["Comunicación básica", "Trámites", "Respuestas con contexto"];
// Only predefined synthetic cases can enter this queue. Never collect free text.
const queue = library.cases
  .filter(item => classifyContext(item.text, item.topic as Topic).action === "clarify")
  .sort((a,b) => a.level-b.level || b.count-a.count);
const key = "signalink.clarifications." + library.version + "-" + report.model;
type Decisions = Record<string,string>;
function restore(): Decisions {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "{}");
    return Object.fromEntries(queue.flatMap(({id,label}) =>
      saved[id] === "skip" || (label && saved[id] === label) ? [[id,saved[id]]] : []));
  } catch { return {}; }
}

export default function TrainingClarifications() {
  const [decisions,setDecisions] = useState<Decisions>(restore);
  const [active,select] = useState(queue[0]?.id);
  const [choice,choose] = useState("");
  const [notice,notify] = useState("");
  const current = queue.find(item => item.id === active);
  if (!current) return <p>No quedan aclaraciones sintéticas para revisar.</p>;
  const approved = queue.filter(item => item.label && decisions[item.id] === item.label);
  const pending = queue.length - Object.keys(decisions).length;
  const incomplete = approved.filter(item => item.level === 3).length === 1;
  function save(id:string, value:string) {
    const next = {...decisions};
    if (value) next[id] = value;
    else delete next[id];
    setDecisions(next);
    choose("");
    const following = value && queue.find(item => !next[item.id]);
    if (following) select(following.id);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
      notify(value === "skip" ? "Se excluyó el ejemplo." : value ? "Aprobado para el ensayo." : "Se reabrió el ejemplo.");
    } catch { notify("Almacenamiento bloqueado. La revisión se perderá al salir del panel."); }
  }
  function download() {
    if (!approved.length || incomplete) return;
    const plan = {
      schema:"signalink.clarifications/v1", synthetic:true, parent:report.model,
      catalog:library.version, approved:approved.map(({id}) => ({id,label:decisions[id]}))
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:"application/json"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "signalink-aclaraciones-r3.json";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const result = classifyContext(current.text,current.topic as Topic);
  return <section className="review-queue" aria-label="Revisión de aclaraciones">
    <small>APRENDIZAJE INCREMENTAL · SIMULACIÓN</small>
    <h3>Revisión de aclaraciones</h3>
    <p>Primero lo básico. Agrupamos repeticiones por frase y pregunta. Solo usamos ejemplos ficticios. El texto libre de arriba queda fuera.</p>
    <div className="review-grid">
      <div>
        {sections.map((name,index)=><div key={name} className="review-group">
          <b>{index+1} · {name}</b>
          {queue.filter(item=>item.level===index+1).map(item=>
            <button type="button" key={item.id} aria-pressed={active===item.id}
              data-case={item.id} onClick={()=>{select(item.id);choose("");notify("");}}>
              <span>{item.text}{item.topic==="@TURNO"?" · Turno":item.topic==="@REQUISITOS"?" · Requisitos":""}</span>
              <span>{decisions[item.id]==="skip"?"Excluido":decisions[item.id]?"Aprobado":item.count+" veces"}</span>
            </button>)}
        </div>)}
      </div>
      <div className="review-detail">
        <small>NIVEL {current.level} · {current.count} APARICIONES</small>
        <div>{topics[current.topic as Topic]}</div>
        <strong>«{current.text}»</strong>
        <p>{result.why}</p>
        {decisions[active] ? <>
          <p>{decisions[active]==="skip"?"Excluido del ensayo":outputs[decisions[active]]}</p>
          <button type="button" onClick={()=>save(active,"")}>Reabrir caso</button>
        </> : <>
          <label>Intención revisada
            <select value={choice} onChange={e=>choose(e.target.value)}>
              <option value="">Elige una intención</option>
              {Object.entries(outputs).map(([id,name])=><option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          {choice && choice!==current.label && <p role="alert">La etiqueta no coincide con el caso sintético. Revisa el contexto o excluye el ejemplo.</p>}
          <div className="dialogue-examples">
            <button type="button" className="review-accept" disabled={!choice || choice!==current.label}
              onClick={()=>save(active,choice)}>Aprobar ejemplo</button>
            <button type="button" onClick={()=>save(active,"skip")}>Excluir</button>
          </div>
        </>}
        <p role="status">{notice}</p>
        <div className="dialogue-before">{approved.length} aprobados · {pending} pendientes · {queue.length-pending-approved.length} {queue.length-pending-approved.length===1?"excluido":"excluidos"}</div>
        {incomplete && <p>Para «Carnet» revisa y aprueba ambos contextos o reabre el aprobado antes de exportar.</p>}
        <button type="button" disabled={!approved.length||incomplete} onClick={download}>Descargar aprobados</button>
        <p>La revisión se conserva en esta pestaña. El archivo sirve para ensayar por separado y no cambia el modelo activo.</p>
      </div>
    </div>
    <div className="dialogue-before">
      <b>Ensayo de referencia · {trial.approved} ejemplos sintéticos aprobados en una simulación</b>
      <p>Resultado del lote de prueba completo. Tus decisiones aún no se han entrenado.</p>
      <div className="dialogue-stats">
        <div>Frases nuevas<strong>{trial.novel.candidate.correct} de {trial.novel.n}</strong>
          Aciertos frente a {trial.novel.r3.correct} en R3</div>
        <div>Frases ambiguas<strong>{trial.ambiguous.candidate.clarified} de {trial.ambiguous.n}</strong>
          Aclaraciones correctas</div>
        <div>Pruebas anteriores<strong>{trial.previous.lost} aciertos perdidos</strong>
          Sobre {trial.previous.n} casos evaluados</div>
      </div>
      <p>Reserva anterior · {trial.reserve.candidate.correct} de {trial.reserve.n} decisiones correctas, incluidas las aclaraciones esperadas. R3 obtuvo {trial.reserve.r3.correct}. La candidata sigue fuera de atención.</p>
    </div>
  </section>;
}

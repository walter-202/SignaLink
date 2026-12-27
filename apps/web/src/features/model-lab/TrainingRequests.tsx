import {useState} from "react";
import {proposals} from "./catalog";
import {requests, basicCheck, type OpenRequest, type Origin, type Signal, type Source} from "./training-requests";

export function BasicReport({rows}:{rows:Parameters<typeof basicCheck>[0]}){
 const {total,comparable,lost,missing}=basicCheck(rows);
 return <div className="tr-note" data-testid="basic-report">
  <b>Vocabulario básico · {comparable} de {total} glosas comparables</b>
  {!!lost.length&&<p role="alert">Revisar antes de avanzar. Se perdieron aciertos en {lost.join(", ")}.</p>}
  {!!missing.length&&<p>Falta comparar {missing.length} glosas. La cobertura básica sigue sin verificarse.</p>}
  {!missing.length&&!lost.length&&<p>Sin caídas detectadas en esta comparación. El espacio es un control separado.</p>}
 </div>;
}

export default function TrainingRequests({source,signals,open,origin,disabled=false}:{
 source:Source;signals:Signal[];open?:OpenRequest;origin?:Origin;disabled?:boolean
}){
 const [selected,select]=useState("");
 const [intent,choose]=useState("");
 const rows=requests(source.samples,signals);
 if(!open||!rows.length)return null;
 const item=rows.find(r=>r.label===selected)??rows[0];
 const ready=item.options.includes(Number(intent))&&intent!=="";
 const blocked=disabled||source.synthetic!==false||!ready;
 return <section className="tr-request" aria-label="Solicitud de nuevas tomas">
  <small>DEL DIAGNÓSTICO AL ESTUDIO</small>
  <h3>Preparar una nueva toma</h3>
  <p>Primero las señas básicas. La validación orienta la solicitud. Una persona revisora asignará la glosa después de grabar.</p>
  <div className="tr-request-fields">
   <label>Seña por reforzar
    <select value={item.label} disabled={disabled} onChange={e=>{select(e.target.value);choose("")}}>
     {rows.map(r=><option key={r.label} value={r.label}>{r.basic?"Básico":"Ampliación"} · {r.label}</option>)}
    </select>
   </label>
   <label>Situación para grabar
    <select value={intent} disabled={disabled||!item.options.length} onChange={e=>choose(e.target.value)}>
     <option value="">Selecciona la situación</option>
     {item.options.map(id=><option key={id} value={id}>{proposals[id]}</option>)}
    </select>
   </label>
  </div>
  <p aria-live="polite"><b>{item.label}</b> · {item.errors} {item.errors===1?"error":"errores"} en {item.n} {item.n===1?"validación":"validaciones"}
   {item.uncertainty!==undefined&&<> · Incertidumbre {Math.round(item.uncertainty*100)} %</>}
   {!!item.lost&&<> · {item.lost} {item.lost===1?"acierto anterior perdido":"aciertos anteriores perdidos"}</>}</p>
  {!item.options.length&&<p>No hay una situación de entrenamiento vinculada. Revisa la glosa con el equipo lingüístico.</p>}
  {source.synthetic?<p>Simulación. Los datos sintéticos no pueden iniciar grabaciones.</p>:
    <p>Prioriza personas nuevas con autorización registrada. La cámara se abre por separado.</p>}
  <button className="primary" type="button" disabled={blocked} onClick={()=>{
   if(!blocked)open({label:item.label,id:Number(intent),version:source.version,origin});
  }}>Preparar en el estudio</button>
 </section>;
}

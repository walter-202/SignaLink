"use client";
import {useEffect,useRef,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import type {OpenRequest} from "./training-requests";
import TrainingRequests,{BasicReport} from "./TrainingRequests";
import {learningRun,type Metadata} from "./training-learning";
import {readVersion} from "./version-reader";

type Version={version:number; synthetic:boolean; samples:Metadata[]};
type Report=ReturnType<ReturnType<typeof learningRun>["finish"]>;
type Props={open?:OpenRequest;data:Version;versions:number[];goal:number;onGoal:(n:number)=>void};
export default function Learning({open,data,versions,goal,onGoal}:Props){
 const earlier=versions.filter(v=>v<data.version);
 const [base,setBase]=useState(earlier[0]??0);
 const [report,setReport]=useState<Report>();
 const [message,status]=useState("");
 const [busy,lock]=useState(false);
 const [size,more]=useState(12);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 function reset(){setReport(undefined);status("");more(12)}
 async function compare(){
  reset();lock(true);
  const ctrl=new AbortController();
  active.current=ctrl;
  const db=createClient();
  try{
   let previous:Metadata[]=[];
   if(base){
    const {data:v,error}=await db.rpc("studio_training_summary",{p_version:base});
    if(error||v?.version!==base||v.synthetic!==data.synthetic||!v.samples?.length)throw Error();
    previous=v.samples;
   }
   let run:ReturnType<typeof learningRun>;
   try{run=learningRun(data.samples,previous)}
   catch{status("Revisa duplicados, participantes y cambios de etiqueta. Para otra cohorte elige Sin base.");return}
   let read=0;
   await readVersion({version:data.version,synthetic:data.synthetic,expected:data.samples.length},batch=>{
    run.append(batch);
    status("Lectura "+(read+=batch.length)+" de "+data.samples.length);
   },ctrl.signal);
   const ids=base?[base,data.version]:[data.version];
   const check=await db.from("studio_versions").select("version").in("version",ids).is("withdrawn_at",null);
   if(check.error||!ids.every(id=>check.data?.some((v:{version:number})=>v.version===id)))throw Error();
   ctrl.signal.throwIfAborted();
   const result=run.finish(goal);
   setReport(result);status("");
  }catch{
   if(!ctrl.signal.aborted)status("Revisa que las versiones sigan disponibles y el tamaño sea apto para el navegador.");
  }finally{if(!ctrl.signal.aborted)lock(false)}
 }
 return <section className="lr">
  <small>Aprendizaje incremental · v{data.version}</small>
  <h2>Qué grabar a continuación</h2>
  <p>Compara el reconocimiento de cada seña con ejemplos de validación. Esta evaluación deja intacto el modelo de Atención.</p>
  <div className="lr-actions">
   <label>Versión anterior
    <select disabled={busy} value={base} onChange={e=>{setBase(+e.target.value);reset()}}>
     <option value={0}>Sin base</option>
     {earlier.map(v=><option key={v} value={v}>Dataset v{v}</option>)}
    </select>
   </label>
   <label>Meta por seña
    <select disabled={busy} value={goal} onChange={e=>{onGoal(+e.target.value);reset()}}>
     {[5,10,20,50].map(n=><option key={n} value={n}>{n} tomas</option>)}
    </select>
   </label>
   <button className="primary" disabled={busy} onClick={compare}>{busy?"Evaluando…":"Calcular prioridades"}</button>
  </div>
  <div role="status">{message}</div>
  {report&&<div data-testid="learning-report">
   <div className="lr-overview">
    <div><strong>{report.newCount}</strong>{base?"Tomas nuevas":"Tomas de entrenamiento"}</div>
    <div><strong>{report.validated}</strong>Tomas evaluadas</div>
    <div><strong>{base&&report.common?report.regressions:"—"}</strong>Retrocesos</div>
   </div>
   <p>{base?(report.common?"Comparación sobre "+report.common+" tomas comunes de validación.":"Sin validación comparable. No se puede descartar un retroceso."):"Selecciona una versión anterior para medir retrocesos."}</p>
   {data.synthetic&&<div className="tr-note">Simulación de QA. Estas métricas no miden la precisión de la LSB real.</div>}
   {report.classes<2&&<p>Se necesitan al menos dos señas entrenadas para medir aciertos.</p>}
   {!!base&&<BasicReport rows={report.priorities}/>}
   <TrainingRequests key={base} disabled={busy} source={data} open={open}
    signals={report.priorities.map(p=>({label:p.label,n:p.checked,errors:p.checked-p.hits,
      priority:p.checked?1-p.hits/p.checked:0,lost:p.lost}))}/>
   <h3>Prioridades por seña</h3>
   <em>Revisa primero las caídas de aciertos y las confusiones. La meta cuenta solo tomas de entrenamiento.</em>
   {!report.priorities.length&&<p>Faltan tomas de entrenamiento o validación.</p>}
   {report.priorities.slice(0,size).map(p=><article key={p.label} data-regression={p.regression} className="lr-row" data-testid="learning-item">
    <div><strong>{p.label}</strong><span>{p.train} tomas · {p.people} participantes</span></div>
    <div><b>{p.action}</b>
     {p.confusion&&<span>Confusión con {p.confusion[0]} en {p.confusion[1]} de {p.checked}</span>}
     {p.missing>0&&<span>Faltan {p.missing} para la meta</span>}
    </div>
    <div>{p.common?<strong>{p.before}/{p.common} → {p.after}/{p.common}</strong>:<strong>Sin comparación</strong>}
     <span>{p.checked?p.hits+" de "+p.checked+" aciertos en validación":"Sin evaluación"}</span>
    </div>
   </article>)}
   {size<report.priorities.length&&<button onClick={()=>more(n=>n+12)}>Ver más señas</button>}
   <p>Las flechas comparan aciertos sobre las mismas tomas. Un acierto perdido cuenta como retroceso aunque se gane otro. Solo aparecen señas presentes en entrenamiento o validación.</p>
  </div>}
 </section>;
}

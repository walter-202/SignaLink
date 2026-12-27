"use client";
import ServerProbe from "./ServerProbe";
import AttentionCatalog from "./AttentionCatalog";
import type {Draft as CatalogDraft} from "./attention-catalog";
import type {Request} from "./training-requests";
import Studio from "./Studio";
import { useState, useRef, lazy, Suspense } from "react";
import { resources, start, proposals, parsePlan, total, commit, type Plan } from "./catalog";
import "./lab.css";
import Training from "./Training";
import Review from "./Review";
import {vocab} from "./vocab";
const Collaboration=lazy(()=>import("./Collaboration"));
function Explorer({code}:{code:string}){
 const [q,search]=useState("");
 const all=vocab[code];
 const hits=all.map((word,i)=>({i,word:word.trim()||"Espacio"})).filter(r=>r.word.toLowerCase().includes(q.trim().toLowerCase()));
 return <details><summary>Explorar las {all.length} etiquetas</summary>
 <label>Buscar en el vocabulario<input type="search" autoComplete="off" value={q} onChange={e=>search(e.target.value)}/></label>
 <em>{hits.length} resultados · índice original del modelo</em>
 <div className="list">{hits.map(({i,word})=><span key={i}>{i}　{word}</span>)}</div></details>
}

const timings=[[15,3.59],[30,5.18],[60,9.23],[90,13.01]];
const fmt=(n:number)=>n.toLocaleString("es-ES");
function exportPlan(p:Plan){
  const blob=new Blob([JSON.stringify({...p,intentIndex:proposals,kind:"planning-only"},null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;a.download="SignaLink-plan-"+p.history.length+".json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
export default function Lab({studioEnabled=false,canReview=false,membershipUnavailable=false}:{
  studioEnabled?:boolean;canReview?:boolean;membershipUnavailable?:boolean
}){
  const reviewer=studioEnabled&&canReview;
  const studyTabs=reviewer?["Catálogo","Estudio","Revisión","Tareas"]:
    studioEnabled?["Catálogo","Estudio","Calidad","Tareas"]:[];
  const groups = [
    {label:"Estudio lingüístico", tabs:[...studyTabs,"Plan LSB","Versiones"]},
    {label:"Inteligencia artificial", tabs:reviewer?["Comparar","Datasets","Entrenamiento"]:["Comparar"]},
    {label:"Administración", tabs:["Accesos y recursos"]},
  ];
  const [tab,setTab]=useState("Comparar");
  const [catalog,editCatalog]=useState<CatalogDraft>({});
  const [promptIntent,prompt]=useState<{id:number;label:string;request?:Request}>();
  const [filter,setFilter]=useState("Todos");
  const [chosen,choose]=useState("us");
  const [plan,setPlan]=useState(start);
  const [message,setMessage]=useState("");
  const input=useRef<HTMLInputElement>(null);
  const item=resources.find(m=>m.id===chosen)!;
  const draft=plan.draft;
  const locked=plan.history.flatMap(b=>b.taken);
  const rows=resources.filter(m=>filter==="Todos"||m.language.includes(filter));
  const count=plan.history.reduce((n,b)=>n+total(b),0);
  const update=(patch:Partial<typeof draft>)=>{setMessage("");setPlan({...plan,draft:{...draft,...patch}})};
  const invalid=!Number.isInteger(draft.people)||!Number.isInteger(draft.repeats)||draft.people<1||draft.people>500||draft.repeats<1||draft.repeats>100;
  return <div className="slab">
    <div className="lh"><div><small>SignaLink　 /　 Administración</small><h1>Laboratorio de señas</h1></div>
      <span className="tag"><i/> Supabase QA</span></div>
    <div role="navigation" aria-label="Laboratorio" className="lab-sections">{groups.map(group=>
      <div key={group.label} role="group" aria-label={group.label}>
      <strong>{group.label}</strong>{group.tabs.map(t=>
      <button key={t} aria-pressed={t===tab} onClick={()=>{if(tab==="Estudio"&&t!==tab&&!window.confirm("¿Salir del estudio? Perderás cualquier toma sin guardar."))return;if(t!==tab)prompt(undefined);setTab(t);setMessage("")}}>{t==="Versiones"?"Lotes":t}{t==="Versiones"?" ("+plan.history.length+")":""}</button>)}</div>)}</div>
    {membershipUnavailable?<p role="alert" className="warning">No se pudo verificar tu acceso al Estudio. Recarga la página para reintentar.</p>:
      !studioEnabled?<p className="quiet">Para grabar o revisar tomas, solicita acceso al Estudio.</p>:
      !reviewer&&tab!=="Tareas"?<p className="quiet">Puedes grabar y comprobar la calidad de tus tomas. En Tareas puedes pedir a otra cuenta que revise una toma apta.</p>:null}
    {tab==="Accesos y recursos"?<ServerProbe reviewer={reviewer} studio={studioEnabled} unavailable={membershipUnavailable}/>:
    studioEnabled&&tab==="Tareas"?<Suspense fallback={<p role="status">Abriendo tareas…</p>}>
      <Collaboration reviewer={reviewer} onQuality={()=>setTab(reviewer?"Revisión":"Calidad")}/>
    </Suspense>:studioEnabled&&tab==="Catálogo"?<AttentionCatalog draft={catalog} change={editCatalog}
      open={(id,label)=>{prompt({id,label});setTab("Estudio");setMessage("")}}/>:reviewer&&tab==="Entrenamiento"?<Training open={request=>{prompt({id:request.id,label:request.label,request});setTab("Estudio");setMessage("")}}/>:(reviewer&&(tab==="Revisión"||tab==="Datasets")||studioEnabled&&!reviewer&&tab==="Calidad")?<Review onTasks={()=>setTab("Tareas")} key={tab} datasets={tab==="Datasets"}/>:studioEnabled&&tab==="Estudio"?<Studio request={promptIntent?.request} initialIntent={promptIntent?.id} targetLabel={promptIntent?.label} batchNo={Math.max(1,plan.history.length)}/>:tab==="Comparar"?<>
      <div className="line"><div className="filters">{["Todos","LSA","ASL","CSL","LSB"].map(f=><button aria-pressed={f===filter} key={f} onClick={()=>{
        setFilter(f);choose(resources.find(m=>f==="Todos"||m.language.includes(f))!.id)
      }}>{f}</button>)}</div><span className="quiet">{rows.length} referencias</span></div>
      <div className="cols"><div className="choices">{rows.map(m=>
        <button key={m.id} aria-pressed={m.id===chosen} onClick={()=>{choose(m.id);if(window.innerWidth<760)requestAnimationFrame(()=>document.getElementById("slab-detail")?.scrollIntoView({block:"start"}))}}>
         <span className="language">{m.language.replace(" / ","·")}</span><span><strong>{m.title}</strong><em>{m.task} · {m.size}</em></span><span className="arrow" aria-hidden>›</span>
        </button>)}</div>
        <section id="slab-detail" aria-live="polite"><div className="line"><small>{item.place}</small><span className="tag">{item.evidence}</span></div>
          <h2>{item.title}</h2><b>{item.size} · {item.format}</b><p>{item.note}</p>
          {chosen==="us"&&<figure><figcaption>Mediana de inferencia en CPU</figcaption>
            {timings.map(([n,t])=><div className="bar" key={n}><span>{n} cuadros</span><div><i style={{width:(t/14)*100+"%"}}/></div><strong>{fmt(t)} ms</strong></div>)}
            <em>12 repeticiones por duración · 1 hilo · sin cámara ni navegador</em></figure>}
          {vocab[chosen]&&<Explorer key={chosen} code={chosen}/>}
          <p className="warning">{item.caveat}</p>
          <a target="_blank" rel="noreferrer" href={item.link}>{item.action} ↗</a>
          {chosen==="ar"&&<a href="https://midusi.github.io/lsa64/index.html#samples" target="_blank" rel="noreferrer">Muestras y licencia ↗</a>}
        </section></div>
      <p className="quiet">La selección solo cambia la ficha. Atención conserva LSB v4. Cada lengua necesita ejemplos y evaluación propios.</p></>:
      <><div className="line"><p className="quiet">Plan local de recolección. Exporta para continuar después de cerrar la página.</p>
       <div className="tools"><button onClick={()=>input.current?.click()}>Importar</button><button disabled={invalid} onClick={()=>exportPlan(plan)}>Exportar JSON</button></div>
       <input hidden ref={input} type="file" accept=".json,application/json" onChange={async e=>{
        const file=e.target.files?.[0];e.target.value="";if(!file)return;
        try{
         if(file.size>32000)throw Error();
         const next=parsePlan(await file.text());
         if(window.confirm("¿Sustituir el plan local por el archivo seleccionado?")){setPlan(next);setMessage("Plan importado.")}
        }catch{setMessage("El archivo no es un plan LSB válido. Se conservó el plan actual.")}
       }}/></div>
       <div role="status">{message}</div>
       {tab==="Plan LSB"?<div className="cols"><section><small>Propuestas en español</small><h2>Atención al público</h2>
       <p>Selecciona intenciones para revisar con personas sordas usuarias de LSB. Una intención puede requerir varias señas o variantes.</p>
       <div className="intent">{proposals.map((v,i)=><label key={i}><input type="checkbox" checked={draft.taken.includes(i)||locked.includes(i)} disabled={locked.includes(i)} onChange={e=>update({taken:e.target.checked?[...draft.taken,i]:draft.taken.filter(n=>n!==i)})}/>{v}{locked.includes(i)?" · planificada":""}</label>)}</div>
       </section><section><small>Incremento {plan.history.length+1}</small><h2>{draft.taken.length} intenciones nuevas</h2>
       <label>Participantes previstos<input type="number" min="1" max="500" value={draft.people||""} onChange={e=>update({people:Number(e.target.value)})}/></label>
       <label>Repeticiones por intención y persona<input type="number" min="1" max="100" value={draft.repeats||""} onChange={e=>update({repeats:Number(e.target.value)})}/></label>
       <div className="target"><strong>{invalid?"—":total(draft).toLocaleString("es-BO")}</strong> clips previstos para este lote</div>
       <p>{invalid?"Usa enteros de 1 a 500 participantes y de 1 a 100 repeticiones.":"Total acumulado si se añade este lote · "+(count+total(draft)).toLocaleString("es-BO")+" clips."}</p>
       <button className="primary" disabled={invalid||!draft.taken.length} onClick={()=>{setPlan(commit(plan));setTab("Versiones");setMessage("Lote guardado en memoria. Exporta el plan para conservarlo.")}}>Guardar lote en el plan</button>
       <p className="warning">Son metas de planificación. El plan no activa la cámara, valida señas ni inicia entrenamientos.</p></section></div>:
       <section><small>Historial del plan</small><h2>{locked.length} de 20 intenciones planificadas</h2>
       <p>{count.toLocaleString("es-BO")} clips previstos en {plan.history.length} lotes. Cada lote conserva las decisiones anteriores.</p>
       {plan.history.map((b,i)=><div key={i} className="batch"><b>Lote {i+1} · {total(b).toLocaleString("es-BO")} clips</b>
       <p>{b.taken.map(n=>proposals[n]).join(" · ")}</p><em>{b.people} personas × {b.repeats} repeticiones × {b.taken.length} intenciones</em></div>)}
       <button className="primary" onClick={()=>{setTab("Plan LSB");setMessage("")}}>Editar próximo lote</button></section>}</>}
   </div>;
}

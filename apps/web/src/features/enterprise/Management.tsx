"use client";

import {useEffect, useRef, useState, type FormEvent} from "react";
import {Building2, ExternalLink, Pencil, Plus, Save, Search, ShieldCheck} from "lucide-react";
import {useEnterprise} from "./context";
import type {Catalog, Role, Settings, Snapshot} from "./types";
import "./management.css";

const views = {
  administracion: {title:"Administración", hint:"Organiza la atención por sucursal y asigna responsabilidades a cada cuenta.",
    tabs:["organizacion","sucursales","departamentos","ventanillas","usuarios","dispositivos"]},
  catalogos: {title:"Trámites y contenidos", hint:"Consulta los requisitos, las respuestas y los recursos de tu institución.",
    tabs:["tramites","frases","recursos"]},
  configuracion: {title:"Configuración", hint:"Personaliza la identidad institucional y los protocolos del equipo.",
    tabs:["identidad","privacidad","apoyo","canales"]},
} as const;
type Section = keyof typeof views;
type Tab = typeof views[Section]["tabs"][number];
const titles: Record<Tab,string> = {
  organizacion:"Organización", sucursales:"Sucursales", departamentos:"Departamentos",
  ventanillas:"Ventanillas", usuarios:"Usuarios y roles", dispositivos:"Dispositivos",
  tramites:"Trámites", frases:"Frases frecuentes", recursos:"Recursos accesibles",
  identidad:"Identidad", privacidad:"Privacidad", apoyo:"Apoyo e intérpretes", canales:"Modelos y servicios"
};
const roles: Record<Role,string> = {admin:"Administrador",supervisor:"Supervisor",agent:"Funcionario",auditor:"Auditor"};
const lists = {
  sucursales:["branches","Nueva sucursal"], departamentos:["departments","Nuevo departamento"],
  ventanillas:["desks","Nueva ventanilla"], dispositivos:["devices","Nuevo dispositivo"],
  usuarios:["members","Vincular usuario"], tramites:["procedures","Nuevo trámite"],
  frases:["phrases","Nueva frase"], recursos:["resources","Nuevo recurso"]
} as const;
type List = keyof typeof lists;
type Entry = {id?:string;userId?:string;active:boolean;name?:string;text?:string;url?:string;
  requirements?:string;role?:Role;branchId?:string|null};
const keyOf = (item:Entry)=>item.userId || item.id;
const titleOf = (item:Entry)=>item.name || item.text || "";
const normalize = (value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
function validUrl(value:string) {
  try {
    const link=new URL(value);
    return /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/\S*)?$/.test(value) && !/[\s@\\]/.test(value) && !link.username && !link.password && !!link.hostname;
  } catch { return false; }
}

export default function Management({section}:{section:Section}) {
  const {data}=useEnterprise();
  const [hash,setHash]=useState("");
  useEffect(()=>{
    const update=()=>setHash(window.location.hash.slice(1));
    update();
    window.addEventListener("hashchange",update);
    return ()=>window.removeEventListener("hashchange",update);
  },[]);
  if(!data) return null;
  if(data.role!=="admin" && section!=="catalogos") return <p role="alert">Se requiere acceso de administración.</p>;
  const view=views[section];
  const tabs: readonly Tab[]=view.tabs;
  const tab=tabs.find(t=>t===hash) ?? tabs[0];
  return <section className="em" aria-label={view.title}>
    <header><h1>{view.title}</h1><p>{view.hint}</p></header>
    <nav aria-label={"Secciones de "+view.title}>
      {tabs.map(t=><a key={t} href={"#"+t} aria-current={tab===t?"page":undefined}
        onClick={e=>{
          if(document.querySelector(".em [data-edited]") && !confirm("¿Descartar los cambios sin guardar?"))e.preventDefault();
        }}>{titles[t]}</a>)}
    </nav>
    <Panel key={[data.organization.id,data.revision,tab].join("/")} data={data} tab={tab}/>
  </section>;
}

function Panel({data,tab}:{data:Snapshot;tab:Tab}){
  const {busy,save}=useEnterprise();
  const org=data.organization, settings=org.settings;
  const editable=data.role==="admin";
  const list=tab in lists ? lists[tab as List] : undefined;
  const source=list?.[0];
  const items:readonly Entry[]=source==="members"?data.members:source==="branches"?data.branches:
    source==="devices"?settings.devices??[]:source?data.catalog[source]:[];
  const [draft,setDraft]=useState<Entry|null>(null);
  const [query,search]=useState("");
  const [dirty,edit]=useState(false);
  const [error,report]=useState("");
  const [role,selectRole]=useState<Role>("agent");
  const form=useRef<HTMLFormElement>(null);
  const trigger=useRef<HTMLButtonElement|null>(null);
  const prefix=keyOf(draft??{active:true});
  const hasBranch=tab==="ventanillas"||tab==="dispositivos"||tab==="usuarios";
  const branchName=(id?:string|null)=>data.branches.find(b=>b.id===id)?.name??"Sin sucursal";
  const matches=items.filter(row=>(editable||row.active)&&
    normalize([titleOf(row),row.requirements,row.role&&roles[row.role],row.branchId&&branchName(row.branchId)].join(" ")).includes(normalize(query)));
  useEffect(()=>{
    if(draft)form.current?.querySelector<HTMLElement>("input:not([readonly]),textarea,select")?.focus();
  },[draft]);
  useEffect(()=>{
    if(!dirty||busy)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[busy,dirty]);
  function open(row:Entry,button:HTMLButtonElement){
    trigger.current=button;
    selectRole(row.role??"agent");setDraft(row);report("");
  }
  function close(){
    if(dirty&&!confirm("¿Descartar los cambios sin guardar?"))return;
    setDraft(null);report("");edit(false);
    requestAnimationFrame(()=>trigger.current?.focus());
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||!editable)return;
    report("");
    const fd=new FormData(event.currentTarget);
    const field=(name:string)=>String(fd.get(name)??"").trim();
    const active=draft?.userId===data.userId||fd.has("active");
    const name=field("name");
    const branchId=field("branchId")||null;
    const update=(next:Settings)=>save("settings",{name:org.name,kind:org.kind,settings:next});
    const withEntry=<T extends {id:string},>(collection:readonly T[],item:T)=>
      prefix?collection.map(old=>old.id===prefix?item:old):[...collection,item];
    async function write(){
      if(fd.has("name")&&!name) return report("Completa el nombre sin dejarlo en blanco.");
      if(tab==="organizacion")return save("settings",{name,kind:field("kind"),settings});
      const url=field("url");
      if(url&&!validUrl(url))return report("Usa un enlace HTTPS válido, sin espacios ni credenciales.");
      if(tab==="identidad"){
        const next={...settings,brand:field("brand"),hours:field("hours"),contact:field("contact")};
        if(url)next.logoUrl=url;else delete next.logoUrl;
        return update(next);
      }
      if(tab==="canales"){
        const next={...settings,recognitionEnabled:fd.has("recognitionEnabled")};
        if(url)next.serviceUrl=url;else delete next.serviceUrl;
        return update(next);
      }
      if(tab==="apoyo")return update({...settings,interpreter:field("interpreter")});
      if(tab==="privacidad"){
        const next={...settings,privacy:field("privacy")};
        if(field("days"))next.retentionDays=Number(field("days"));else delete next.retentionDays;
        return update(next);
      }
      if(!draft||!source)return;
      if(!prefix&&source!=="members"&&source!=="branches"&&items.length>=200)
        return report("Se alcanzó el límite de 200 registros. Revisa los ya existentes.");
      if(tab==="frases"&&!field("text"))return report("Completa la frase.");
      if(source!=="members"&&items.some(x=>keyOf(x)!==prefix&&titleOf(x).trim().toLocaleLowerCase()===(name||field("text")).toLocaleLowerCase()))
        return report("Ya existe un registro con ese nombre o contenido. Revisa también los inactivos.");
      if(prefix&&draft.active&&!active&&!confirm("¿Desactivar «"+titleOf(draft)+"»? Quedará fuera de las opciones disponibles."))return;
      if(source==="branches")return save("branch",{...(prefix?{id:prefix}:{}),name,active});
      if(source==="members"){
        const userId=field("userId").toLowerCase();
        if(!prefix&&items.some(x=>x.userId===userId))return report("Esta cuenta ya está vinculada. Edita su registro.");
        if(role==="admin"&&draft.role!=="admin"&&!confirm("¿Conceder a esta cuenta administración de toda la institución?"))return;
        return save("member",{userId,name,role,branchId,active});
      }
      const id=prefix||crypto.randomUUID();
      if(source==="devices")return update({...settings,devices:withEntry(settings.devices??[],{id,name,branchId:branchId!,active})});
      const catalog:Catalog={...data.catalog};
      switch(source){
        case "procedures":catalog.procedures=withEntry(catalog.procedures,{id,name,requirements:field("requirements"),active});break;
        case "resources":catalog.resources=withEntry(catalog.resources,{id,name,url,active});break;
        case "phrases":catalog.phrases=withEntry(catalog.phrases,{id,text:field("text"),active});break;
        case "departments":catalog.departments=withEntry(catalog.departments,{id,name,active});break;
        case "desks":catalog.desks=withEntry(catalog.desks,{id,name,active,branchId:branchId!});break;
      }
      return save("catalog",{catalog});
    }
    if(await write()){edit(false);setDraft(null);search("");}
  }
  return <article className="em-card">
    <div className="em-head">
      <h2>{draft?prefix?"Editar registro":list?.[1]:titles[tab]}</h2>
      {list&&!draft&&editable&&<button type="button" className="em-primary" disabled={busy}
        onClick={e=>open({active:true},e.currentTarget)}><Plus size={17} aria-hidden/>{list[1]}</button>}
    </div>
    {list&&!draft?<><div className="em-search">
      <Search size={17} aria-hidden/><input type="search" aria-label={"Buscar en "+titles[tab]} placeholder={"Buscar en "+titles[tab].toLowerCase()}
        value={query} onChange={e=>search(e.target.value)}/>
      <span role="status">{matches.length} {matches.length===1?"registro":"registros"}</span>
    </div>
    {!matches.length&&<p className="em-empty">{query?"No hay coincidencias. Prueba con otro texto.":"Sin registros disponibles."}</p>}
    <ul>{matches.map(row=><li key={keyOf(row)}>
      <div className="em-detail">
        <strong>{titleOf(row)}</strong>
        {row.requirements&&<p>{row.requirements}</p>}
        {row.url&&validUrl(row.url)&&<a href={row.url} target="_blank" rel="noopener noreferrer">Abrir recurso <ExternalLink size={14} aria-hidden/></a>}
        {hasBranch&&<p>{row.role&&roles[row.role]+" · "}{branchName(row.branchId)}</p>}
      </div>
      {editable&&<>
        <span className={row.active?"em-active":"em-inactive"}>{row.active?"Activo":"Inactivo"}</span>
        <button type="button" disabled={busy} aria-label={"Editar "+titleOf(row)} onClick={e=>open(row,e.currentTarget)}><Pencil size={14} aria-hidden/>Editar</button>
      </>}
    </li>)}</ul></>:<form onSubmit={submit} ref={form} onChange={()=>{edit(true);report("");}} data-edited={dirty?"true":undefined}>
      <fieldset disabled={busy}>
        {tab==="usuarios"&&<>
          <p className="em-hint">Usa una cuenta de personal habilitada. Esta acción asigna acceso institucional sin crear contraseñas.</p>
          <label>ID de usuario<input name="userId" readOnly={!!prefix} required defaultValue={draft?.userId}
            pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}" placeholder="UUID de la cuenta" title="Escribe el UUID completo de 36 caracteres."/></label>
        </>}
        {(tab==="organizacion"||(draft&&tab!=="frases"))&&<label>Nombre<input name="name" required maxLength={120}
          defaultValue={tab==="organizacion"?org.name:draft?.name}/></label>}
        {tab==="organizacion"&&<>
          <label>Tipo de institución<select aria-label="Tipo de institución" name="kind" defaultValue={org.kind}>
            <option value="public">Pública</option><option value="private">Privada</option>
          </select></label>
          <p className="em-hint"><Building2 aria-hidden size={18}/> {data.branches.filter(b=>b.active).length} sucursales activas · {data.members.filter(m=>m.active).length} cuentas activas</p>
        </>}
        {tab==="usuarios"&&<label>Rol<select aria-label="Rol" disabled={draft?.userId===data.userId} value={role} onChange={e=>selectRole(e.target.value as Role)}>
          {Object.entries(roles).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>}
        {hasBranch&&<label>Sucursal<select aria-label="Sucursal" name="branchId" required={tab!=="usuarios"||role!=="auditor"} defaultValue={draft?.branchId??""}>
          <option value="">{tab==="usuarios"&&role==="auditor"?"Sin sucursal":"Selecciona una sucursal"}</option>
          {data.branches.filter(b=>b.active||b.id===draft?.branchId).map(b=><option key={b.id} value={b.id}>{b.name}{b.active?"":" (inactiva)"}</option>)}
        </select></label>}
        {tab==="tramites"&&<label>Requisitos<textarea name="requirements" rows={5} maxLength={1000} defaultValue={draft?.requirements}/></label>}
        {tab==="frases"&&<label>Frase<textarea required name="text" rows={4} maxLength={500} defaultValue={draft?.text}/></label>}
        {tab==="recursos"&&<label>Enlace HTTPS<input type="url" required name="url" maxLength={1000} defaultValue={draft?.url} placeholder="https://"/></label>}
        {tab==="identidad"&&<>
          <label>Color institucional<input type="color" name="brand" defaultValue={settings.brand||"#006b68"}/></label>
          <label>Logotipo HTTPS<input type="url" name="url" maxLength={1000} defaultValue={settings.logoUrl} placeholder="https://"/></label>
          <label>Horario de atención<input name="hours" maxLength={500} defaultValue={settings.hours}/></label>
          <label>Contacto<input name="contact" maxLength={500} defaultValue={settings.contact}/></label>
        </>}
        {tab==="privacidad"&&<>
          <p className="em-hint"><ShieldCheck size={19} aria-hidden/>Esta política orienta al equipo. La eliminación de datos se gestiona por separado.</p>
          <label>Conservación en días<input type="number" min={1} max={3650} name="days" defaultValue={settings.retentionDays}/></label>
          <label>Política de privacidad<textarea rows={6} maxLength={2000} name="privacy" defaultValue={settings.privacy}/></label>
        </>}
        {tab==="canales"&&<>
          <label className="em-check"><input type="checkbox" name="recognitionEnabled" defaultChecked={settings.recognitionEnabled!==false}/>Permitir reconocimiento por cámara</label>
          <p className="em-hint">Rige para Atención y la guía de turno al actualizar el puesto. Desactívalo para trabajar con texto sin usar el modelo de reconocimiento. El laboratorio tiene permisos propios.</p>
          <label>Portal de trámites HTTPS<input type="url" name="url" maxLength={1000} defaultValue={settings.serviceUrl} placeholder="https://"/></label>
          <p className="em-hint">El enlace se abre desde Inicio sin enviar el expediente. No incluyas datos personales ni claves.</p>
        </>}
        {tab==="apoyo"&&<label>Protocolo para solicitar intérprete<textarea name="interpreter" maxLength={2000} rows={6}
          placeholder="Indica a quién contactar, en qué horario y qué alternativa ofrecer." defaultValue={settings.interpreter}/></label>}
        {draft&&<label className="em-check"><input type="checkbox" name="active" disabled={draft.userId===data.userId} defaultChecked={draft.active}/>Activo</label>}
        {error&&<p role="alert">{error}</p>}
        <div className="em-actions">
          {draft&&<button type="button" onClick={close}>Cancelar</button>}
          <button type="submit" className="em-primary" disabled={!dirty}><Save aria-hidden size={16}/>{busy?"Guardando…":"Guardar cambios"}</button>
        </div>
      </fieldset>
    </form>}
  </article>;
}


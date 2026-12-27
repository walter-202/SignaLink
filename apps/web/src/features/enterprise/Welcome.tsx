"use client";
import {useState, type FormEvent} from "react";
import Link from "next/link";
import {Building2} from "lucide-react";
import {useEnterprise} from "./context";
import Operations from "./Operations";

export default function Welcome(){
  const {data,userId,save,refresh,busy}=useEnterprise();
  const [open,toggle]=useState(false);
  if(data)return <Operations section="inicio"/>;
  async function setup(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const fields=new FormData(e.currentTarget);
    const body=Object.fromEntries(Array.from(fields,([k,v])=>[k,String(v).trim()]));
    if(await save("setup",body))window.location.reload();
  }
  return <div className="ent-welcome">
    <div className="ent-panel">
      <Building2 size={28} aria-hidden="true"/><h1>Tu espacio de trabajo</h1>
      <p>Si tu institución ya existe, comparte tu identificador con el responsable de asignarte una sucursal y un rol.</p>
      <label>Identificador de personal<input readOnly onFocus={e=>e.target.select()} value={userId}/></label>
      <div><button onClick={()=>void refresh()} disabled={busy}>Comprobar asignación</button>
        <Link href="/atender">Atención individual</Link></div>
    </div>
    <div className="ent-panel">
      <h2>Primera instalación</h2>
      <p>Solo el responsable de una nueva institución debe darla de alta. La cuenta quedará como administradora de esa institución.</p>
      <p>Finaliza las atenciones en curso antes de continuar. El historial individual anterior se conserva separado y dejará de aparecer en este espacio.</p>
      {!open?<button onClick={()=>toggle(true)}>Registrar institución</button>:
      <form onSubmit={setup}>
        <label>Institución<input name="name" required maxLength={120} pattern=".*\S.*"/></label>
        <label>Sector<select name="kind" required><option value="public">Público</option><option value="private">Privado</option></select></label>
        <label>Sucursal principal<input name="branchName" required maxLength={120} pattern=".*\S.*"/></label>
        <label>Nombre del responsable<input name="adminName" required maxLength={120} pattern=".*\S.*"/></label>
        <button disabled={busy} type="submit">Crear organización</button>
        <button disabled={busy} type="button" onClick={()=>toggle(false)}>Cancelar</button>
      </form>}
    </div>
  </div>;
}

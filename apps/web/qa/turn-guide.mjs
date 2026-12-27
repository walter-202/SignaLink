// Component QA with an in-memory persistence adapter. No remote accounts or real video.
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {dirname} from "node:path";
const resolve=createRequire(import.meta.url).resolve;
// Resolve one React instance for the component and its UI dependencies.
const alias=Object.fromEntries(["react","react-dom"].map(name=>[name,dirname(resolve(name))]));

const adapter = `
const start="2026-01-01T10:00:00Z";
const history=window.qa={messages:[],active:false};
export function createClient(){
 return {from(table){
   if(!["attentions","attention_messages"].includes(table))throw Error(table);
   let data,filters={};
   return {
     select(){return this},eq(key,v){filters[key]=v;return this},
     insert(v){data=v;return this},update(v){data=v;return this},
     async single(){
       if(table==="attentions"){
         if(history.active)throw Error("duplicate");
         if(data.procedure_type!=="Orientación general")throw Error("unexpected default");
         history.active=true;history.id=data.id;
         return {data:{id:data.id,reference:"QA-001",procedure_type:data.procedure_type,started_at:start,
          session_started_at:start,duration_minutes:0,status:"active",notes:"",notes_revision:0}};
       }
       if(!history.active||data.attention_id!==history.id||data.session_started_at!==start||
          data.sender!=="staff"||data.state!=="sent"||!["typed","frequent-phrase"].includes(data.source))throw Error("message");
       if(data.body==="Reintento"&&!history.failed){history.failed=true;return {error:{code:"fail"}}}
       history.messages.push(data);
       return {data:{...data,created_at:start}};
     },
     async maybeSingle(){
       if(!history.active||table!=="attentions"||filters.reference!=="QA-001"||filters.status!=="active"||
          filters.session_started_at!==start||data.status!=="completed")throw Error("transition");
       history.active=false;
       return {data:{duration_minutes:2,session_started_at:start}};
     }
   };
 }};
}`;
const code=`
import {createRoot} from "react-dom/client";
import {AttentionWorkspace} from "./src/features/attention/presentation/AttentionWorkspace";
import {useAttentionStore} from "./src/features/attention/application/attention-store";
import {CameraProvider} from "./src/features/camera";
import {SpeechRecognitionProvider} from "./src/features/communication";
import {SignRecognitionProvider} from "./src/features/sign-recognition";
window.reviewEmptyProposal=()=>useAttentionStore.setState({captureStatus:"reviewing",captureText:""});
useAttentionStore.setState({isReady:true});
createRoot(document.getElementById("root")).render(<CameraProvider><SpeechRecognitionProvider>
 <SignRecognitionProvider><AttentionWorkspace/></SignRecognitionProvider>
</SpeechRecognitionProvider></CameraProvider>);
`;
const b=await build({
 alias,external:["@mediapipe/tasks-vision","onnxruntime-web/wasm"],
 stdin:{contents:code,loader:"tsx",resolveDir:process.cwd()},bundle:true,write:false,outfile:"flow.js",jsx:"automatic",
 define:{"process.env.NODE_ENV":'"production"',"process.env":"{}"},
 plugins:[{name:"local-qa",setup(ctx){
  ctx.onResolve({filter:/^(@\/lib\/supabase\/client|next\/navigation|next\/dynamic|@\/features\/avatar\/AvatarScene)$/},
    ({path})=>({namespace:"local",path}));
  ctx.onLoad({filter:/.*/,namespace:"local"},({path})=>({contents:path.startsWith("@/lib")?adapter:
    path==="next/navigation"?'export const usePathname=()=>"/atender"':path==="next/dynamic"?
    'export default ()=>()=>null':'export default ()=>null'}));
 }}]
});
const css=readFileSync("src/design-system/tokens.css","utf8")+"\n"+
 readFileSync("src/app/globals.css","utf8").replace(/^@import .*;$/gm,"")+"\n"+
 b.outputFiles.find(f=>f.path.endsWith(".css")).text;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390,reducedMotion:"reduce"});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.log(e.message.slice(0,130))});
  await page.route("**/*",r=>r.request().url()==="http://localhost/atender"?
    r.fulfill({contentType:"text/html",body:'<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>main{padding:clamp(10px,2vw,28px)}button{cursor:pointer;font-family:inherit}</style><main id="root"></main></html>'}):r.abort());
  if(process.env.CAMERA_QA)await page.addInitScript(()=>{
   let denied=true;
   Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia:async()=>{
    if(denied){denied=false;throw new DOMException("QA","NotAllowedError")}
    const canvas=document.createElement("canvas");
    canvas.width=640;canvas.height=480;
    const ctx=canvas.getContext("2d");
    const stream=window.cameraFixture=canvas.captureStream(5);
    const draw=()=>{
     if(!stream.active)return;
     ["#084c61","#167d8d","#539f9d","#b1d9ca","#f5db94"].forEach((color,i)=>{
      ctx.fillStyle=color;ctx.fillRect(i*128,0,128,480)
     });
     setTimeout(draw,200);
    };
    draw();return stream;
   }}});
  });
  await page.goto("http://localhost/atender");
  await page.addStyleTag({content:css});
  await page.addScriptTag({content:b.outputFiles.find(f=>f.path.endsWith(".js")).text});
  const button=name=>page.getByRole("button",{name,exact:true});
  const click=name=>button(name).click();
  const see=t=>page.getByText(t,{exact:true}).first().waitFor();
  const shot=async step=>{
   assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth));
   if(process.env.SIGNALINK_CAPTURE)await page.screenshot({path:"Turno-"+width+"-"+step+".png",fullPage:true});
  };
  await click("Iniciar atención");
  await button("Guiar solicitud de turno").waitFor();
  if(process.env.CAMERA_QA){
   const shotCamera=async name=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.SIGNALINK_CAPTURE)await page.screenshot({path:"camera-"+name+"-"+width+".png",animations:"disabled"});
   };
   await click("Ajustes de captura");
   const settings=page.getByRole("dialog");
   await settings.waitFor();
   assert.ok(await settings.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   const check=settings.getByRole("checkbox");
   if(await check.isChecked()) await check.uncheck();
   await shotCamera("settings");
   await settings.getByText("Opciones avanzadas y licencia").click();
   await settings.getByLabel("Motor de detección").waitFor();
   await settings.getByText("Opciones avanzadas y licencia").click();
   await page.keyboard.press("Escape");
   await click("Activar cámara");
   await button("Reintentar").waitFor();
   await shotCamera("denied");
   await click("Reintentar");
   await page.waitForFunction(()=>document.querySelector("#camera-area video")?.readyState>=2);
   assert.ok(await button("Detener cámara").evaluate(el=>el===document.activeElement));
   assert.ok(await button("Iniciar reconocimiento continuo").isDisabled());
   await shotCamera("stream");
   await click("Detener cámara");
   await button("Activar cámara").waitFor();
   assert.ok(await button("Activar cámara").evaluate(el=>el===document.activeElement));
   assert.equal(await page.evaluate(()=>window.cameraFixture.active),false);
   console.log(width,"OK · ajustes, denegación, reintento, vídeo sintético, foco y detención");
  }
  await click("Elegir canal");
  const panel = page.getByRole("dialog");
  await panel.waitFor();
  await button("Finalizar atención").evaluate(el=>el.focus());
  assert.ok(await panel.evaluate(el=>el.matches(":modal") && el.contains(document.activeElement)));
  assert.equal(await panel.evaluate(el=>getComputedStyle(el,"::backdrop").backgroundColor), "rgb(232, 241, 243)");
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
  if (process.env.OFFICE_SHOTS) await page.screenshot({path:process.env.OFFICE_SHOTS+"/SignaLink-Ventanilla-"+width+".png"});
  await panel.getByRole("button",{name:/Usar señas/}).click();
  await page.getByText(/solicite permiso antes/).waitFor();
  await click("Cambiar de opción");
  await panel.getByRole("button",{name:/Pedir intérprete/}).click();
  await page.getByText(/No se ha enviado/).waitFor();
  await click("Cambiar de opción");
  const write = () => panel.getByRole("button",{name:/Escribir mi consulta/}).click();
  await write();
  const query=panel.getByRole("textbox",{name:"Mi consulta"});
  await query.fill("   ");
  assert.ok(await button("Mostrar al personal").isDisabled());
  await query.fill("¿Dónde consulto mi contrato?");
  await click("Mostrar al personal");
  await see("¿Dónde consulto mi contrato?");
  if (process.env.OFFICE_SHOTS) await page.screenshot({path:process.env.OFFICE_SHOTS+"/SignaLink-Consulta-"+width+".png"});
  await click("Borrar y preparar respuesta");
  assert.equal(await page.getByText("¿Dónde consulto mi contrato?").count(),0);
  assert.equal(await page.evaluate(()=>window.qa.messages.length),0);
  await click("Elegir canal");
  await write();
  assert.equal(await query.inputValue(),"");
  await page.keyboard.press("Escape");
  await click("Personal · Volver a la atención");
  await page.evaluate(()=>window.reviewEmptyProposal());
  assert.ok(await button("Elegir canal").isDisabled());
  const confirm=button("Confirmar mensaje");
  await confirm.waitFor();
  assert(await confirm.isDisabled());
  const proposal=page.getByLabel("Editar propuesta");
  await proposal.fill("    ");assert(await confirm.isDisabled());
  await proposal.fill("x".repeat(501));assert.equal((await proposal.inputValue()).length,500);
  assert(await confirm.isEnabled());
  await click("Descartar");
  assert.equal(await page.evaluate(()=>window.qa.messages.length),0);
  const draftResponse=page.getByLabel("Respuesta para la conversación");
  await draftResponse.fill("y".repeat(501));assert.equal((await draftResponse.inputValue()).length,500);
  assert(await button("Guiar solicitud de turno").isDisabled());
  assert(await button("Elegir canal").isDisabled());
  await click("Frases frecuentes");
  const phrase="Voy a comprobar el horario de esta oficina.";
  await click(phrase);
  assert.equal(await draftResponse.inputValue(),"y".repeat(500));
  await draftResponse.fill("Hola.");
  await click(phrase);
  assert.equal(await draftResponse.inputValue(),"Hola. "+phrase);
  await draftResponse.fill("");
  console.log(width,"Propuesta vacía, 500/501, descarte y guía bloqueada con borrador OK");
  await click("Guiar solicitud de turno");
  await see("Hola, ¿qué necesitas?");
  await click("Quiero solicitar un intérprete de LSB.");
  await click("Revisar solicitud");
  await click("Confirmar solicitud");
  await see("Se solicitó un intérprete de LSB");
  await click("Salir de la guía");
  await click("Volver a atención libre");
  await click("Guiar solicitud de turno");
  assert.equal(await page.getByLabel("Tu solicitud").inputValue(),"");
  await page.getByLabel("Tu solicitud").fill("No quiero un turno.");
  await click("Revisar solicitud");
  await click("Confirmar solicitud");
  await see("Hace falta aclarar el mensaje");
  assert.equal(await page.getByLabel("Respuesta para la conversación").inputValue(),"");
  await click("Salir de la guía");
  await click("Volver a atención libre");
  await click("Guiar solicitud de turno");
  await click("Usar señas");
  await see("Confirma tu mensaje antes de guardarlo");
  await click("Volver al teclado");
  await click("Quiero solicitar un turno.");
  await shot("inicio");
  await click("Revisar solicitud");
  await click("Corregir");
  await page.getByLabel("Tu solicitud").fill("Hola, quiero solicitar un turno.");
  await click("Revisar solicitud");
  await click("Confirmar solicitud");
  await see("¿Qué debe hacer la persona ahora?");
  const reply=async text=>{
   await page.getByLabel("Respuesta para la conversación").fill(text);
   await click("Enviar respuesta");
  };
  await see("Pedir un turno");
  await click("Usar como borrador");
  const draft=page.getByLabel("Respuesta para la conversación");
  assert.equal(await draft.inputValue(),"¿Para qué trámite necesitas el turno?");
  assert.equal(await page.evaluate(()=>window.qa.messages.length),0);
  assert(await button("Usar como borrador").isDisabled());
  await click("Enviar respuesta");
  await see("¿Quieres responder a esta pregunta?");
  await shot("pregunta");
  await click("Responder");
  await click("Volver al mensaje");
  await click("Responder");
  await page.getByLabel("Tu respuesta").fill("Renovar mi documento.");
  await click("Revisar respuesta");
  await click("Confirmar respuesta");
  await see("Turno para renovar un documento");
  await see("Según la pregunta anterior");
  await shot("contexto");
  await click("Usar como borrador");
  assert.equal(await draft.inputValue(),"¿Qué documento quieres renovar con ese turno?");
  await reply("Reintento");
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByLabel("Respuesta para la conversación").inputValue(),"Reintento");
  assert(await button("Usar como borrador").isDisabled());
  await reply("Primero, dirígete a la mesa de información.");
  await see("¿Te quedó claro el siguiente paso?");
  await click("Explícamelo de otra forma");
  await see("Explica el siguiente paso de otra manera");
  await shot("aclaracion");
  await reply("Vamos juntos a la mesa de información para pedir tu turno.");
  await see("¿Te quedó claro el siguiente paso?");
  await shot("respuesta");
  await click("Solicitar intérprete");
  await see("Se solicitó un intérprete de LSB");
  await reply("Voy a consultar si hay un intérprete disponible. Puedes esperar aquí.");
  await click("Sí, entendí");
  await click("Volver a revisar");
  await click("Sí, entendí");
  await see("Comprensión confirmada");
  await shot("cierre");
  await click("Finalizar atención");
  await click("Seguir atendiendo");
  await click("Finalizar atención");
  await click("Sí, finalizar");
  await see("Atención finalizada");
  const record=await page.evaluate(()=>window.qa);
  assert.equal(record.active,false);assert.equal(record.messages.length,4);
  assert.equal(record.messages[0].source,"frequent-phrase");
  assert(!JSON.stringify(record).toLowerCase().includes("renovar mi documento"));
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(width,"OK");
 }
}finally{await browser.close()}

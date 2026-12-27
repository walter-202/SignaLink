// Isolated turn guidance. Simulated messages, recognition state and avatar.
import { observe, shellPlugin, styles } from "./capture-steps.mjs";
import { build } from "esbuild";
import { chromium } from "playwright-core";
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
import AppShell from "./src/components/layout/AppShell";
 import {createRoot} from "react-dom/client";
import {AttentionWorkspace} from "./src/features/attention/presentation/AttentionWorkspace";
import {useAttentionStore} from "./src/features/attention/application/attention-store";
import {CameraProvider} from "./src/features/camera";
import {SpeechRecognitionProvider} from "./src/features/communication";
import {SignRecognitionProvider} from "./src/features/sign-recognition";
window.reviewEmptyProposal=()=>useAttentionStore.setState({captureStatus:"reviewing",captureText:""});
useAttentionStore.setState({isReady:true});
createRoot(document.getElementById("root")).render(<AppShell><CameraProvider><SpeechRecognitionProvider>
 <SignRecognitionProvider><AttentionWorkspace/></SignRecognitionProvider>
</SpeechRecognitionProvider></CameraProvider></AppShell>);
`;
const b=await build({
 alias,external:["@mediapipe/tasks-vision","onnxruntime-web/wasm"],
 stdin:{contents:code,loader:"tsx",resolveDir:process.cwd()},bundle:true,write:false,outfile:"flow.js",jsx:"automatic",
 define:{"process.env.NODE_ENV":'"production"',"process.env":"{}"},
 plugins:[shellPlugin,{name:"local-qa",setup(ctx){
  ctx.onResolve({filter:/^(@\/lib\/supabase\/client|next\/navigation|next\/dynamic|@\/features\/avatar\/AvatarScene)$/},
    ({path})=>({namespace:"local",path}));
  ctx.onLoad({filter:/.*/,namespace:"local"},({path})=>({contents:path.startsWith("@/lib")?adapter:
    path==="next/navigation"?'export const usePathname=()=>"/atender";export const useRouter=()=>({})':path==="next/dynamic"?
    'export default ()=>()=>null':'export default ()=>null'}));
 }}]
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390,reducedMotion:"reduce"});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.log(e.message.slice(0,130))});
  await page.route("**/*",r=>r.request().url()==="http://localhost/atender"?
    r.fulfill({contentType:"text/html",body:'<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div></html>'}):r.abort());
  await page.goto("http://localhost/atender");
  await page.addStyleTag({content:styles(b)});
  await page.addScriptTag({content:b.outputFiles.find(f=>f.path.endsWith(".js")).text});
  const { evidence, finish } = observe(page, "T", 15, "capturas-turn-guide");
  const button=name=>page.getByRole("button",{name,exact:true});
  const click=name=>button(name).click();
  const see=t=>page.getByText(t,{exact:true}).first().waitFor();
  const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await evidence("T01",button("Iniciar atención"),"Personal","Abrir un caso","En Atención elige Iniciar atención.","Se habilitan la captura, la respuesta escrita y la guía de turno.");
  await click("Iniciar atención");
  await button("Guiar solicitud de turno").waitFor();
  await evidence("T02",button("Guiar solicitud de turno"),"Personal","Ofrecer el canal adecuado","Pregunta si la persona desea ayuda con un turno. Si acepta, abre la guía.","La guía acompaña el diálogo. También puedes responder sin ella.");
  await page.evaluate(()=>window.reviewEmptyProposal());
  const confirm=button("Confirmar mensaje");
  await confirm.waitFor();
  assert(await confirm.isDisabled());
  await evidence("T03",confirm,"Personal","No guardar una propuesta vacía","En este caso simulado, revisa el mensaje antes de pulsar Confirmar mensaje.","Si no hay texto, la confirmación queda bloqueada. Puedes editar o descartar la propuesta.");
  const proposal=page.getByLabel("Editar propuesta");
  await proposal.fill("    ");assert(await confirm.isDisabled());
  await proposal.fill("x".repeat(501));assert.equal((await proposal.inputValue()).length,500);
  assert(await confirm.isEnabled());
  await click("Descartar");
  assert.equal(await page.evaluate(()=>window.qa.messages.length),0);
  const draftResponse=page.getByLabel("Respuesta para la conversación");
  await draftResponse.fill("y".repeat(501));assert.equal((await draftResponse.inputValue()).length,500);
  assert(await button("Guiar solicitud de turno").isDisabled());await draftResponse.fill("");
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
  await evidence("T04",page.getByText("Hace falta aclarar el mensaje",{exact:true}).first(),"Personal","Detectar una negación","Revisa la frase «No quiero un turno».","La guía pide aclarar la intención y no completa el borrador.");
  assert.equal(await page.getByLabel("Respuesta para la conversación").inputValue(),"");
  await click("Salir de la guía");
  await click("Volver a atención libre");
  await click("Guiar solicitud de turno");
  await click("Usar señas");
  await see("Confirma tu mensaje antes de guardarlo");
  await click("Volver al teclado");
  await click("Quiero solicitar un turno.");
  await fits();
  await evidence("T05",button("Revisar solicitud"),"Persona atendida","Elegir la solicitud","Escoge Quiero solicitar un turno y pulsa Revisar solicitud.","Puedes revisar la frase completa antes de que el personal responda.");
  await click("Revisar solicitud");
  await evidence("T06",button("Corregir"),"Persona atendida","Corregir antes de confirmar","Si hace falta un cambio, pulsa Corregir y edita el texto.","Al volver a revisar, comprueba la frase y confirma solo si expresa tu intención.");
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
  await evidence("T07",button("Usar como borrador"),"Personal","Preparar una pregunta","Comprueba la intención y pulsa Usar como borrador.","La pregunta sigue editable. Aún no se ha enviado.");
  await click("Usar como borrador");
  const draft=page.getByLabel("Respuesta para la conversación");
  assert.equal(await draft.inputValue(),"¿Para qué trámite necesitas el turno?");
  assert.equal(await page.evaluate(()=>window.qa.messages.length),0);
  assert(await button("Usar como borrador").isDisabled());
  await evidence("T08",button("Enviar respuesta"),"Personal","Compartir la respuesta","Revisa el borrador y pulsa Enviar respuesta.","La pregunta queda visible y se puede continuar el diálogo.");
  await click("Enviar respuesta");
  await see("¿Quieres responder a esta pregunta?");
  await fits();
  await evidence("T09",button("Responder"),"Persona atendida","Dar más contexto","Pulsa Responder, escribe «Renovar mi documento» y revisa la frase.","La respuesta se interpreta junto con la pregunta anterior.");
  await click("Responder");
  await click("Volver al mensaje");
  await click("Responder");
  await page.getByLabel("Tu respuesta").fill("Renovar mi documento.");
  await click("Revisar respuesta");
  await evidence("T10",button("Confirmar respuesta"),"Persona atendida","Confirmar la respuesta","Revisa la frase y pulsa Confirmar respuesta.","La guía relaciona el turno con la renovación de un documento.");
  await click("Confirmar respuesta");
  await see("Turno para renovar un documento");
  await see("Según la pregunta anterior");
  await fits();
  await click("Usar como borrador");
  assert.equal(await draft.inputValue(),"¿Qué documento quieres renovar con ese turno?");
  await reply("Reintento");
  await page.getByRole("alert").waitFor();
  await evidence("T11",page.getByRole("alert"),"Personal","Recuperar un envío fallido","Lee el aviso y revisa la respuesta conservada tras el fallo simulado.","Corrige el texto y vuelve a intentar el envío. La primera operación falló.");
  assert.equal(await page.getByLabel("Respuesta para la conversación").inputValue(),"Reintento");
  assert(await button("Usar como borrador").isDisabled());
  await reply("Primero, dirígete a la mesa de información.");
  await see("¿Te quedó claro el siguiente paso?");
  await evidence("T12",button("Explícamelo de otra forma"),"Persona atendida","Pedir otra explicación","Si el paso propuesto no se entiende, pulsa Explícamelo de otra forma.","El personal recibe la petición de reformular la indicación.");
  await click("Explícamelo de otra forma");
  await see("Explica el siguiente paso de otra manera");
  await fits();
  await reply("Vamos juntos a la mesa de información para pedir tu turno.");
  await see("¿Te quedó claro el siguiente paso?");
  await fits();
  await evidence("T13",button("Solicitar intérprete"),"Persona atendida","Solicitar apoyo humano","Pulsa Solicitar intérprete si necesitas ayuda en LSB.","La guía informa al personal. La coordinación del intérprete se realiza por el canal institucional.");
  await click("Solicitar intérprete");
  await see("Se solicitó un intérprete de LSB");
  await reply("Voy a consultar si hay un intérprete disponible. Puedes esperar aquí.");
  await evidence("T14",button("Sí, entendí"),"Persona atendida","Validar el siguiente paso","Pulsa Sí, entendí solo cuando la explicación sea suficiente.","Puedes volver a revisar antes de cerrar la atención.");
  await click("Sí, entendí");
  await click("Volver a revisar");
  await click("Sí, entendí");
  await see("Comprensión confirmada");
  await fits();
  await click("Finalizar atención");
  await click("Seguir atendiendo");
  await click("Finalizar atención");
  await evidence("T15",button("Sí, finalizar"),"Personal","Cerrar la atención","Comprueba el resumen. Usa Seguir atendiendo si queda alguna duda o Sí, finalizar para cerrar.","La atención se cierra en la sesión de prueba.");
  await click("Sí, finalizar");
  await see("Atención finalizada");
  const record=await page.evaluate(()=>window.qa);
  assert.equal(record.active,false);assert.equal(record.messages.length,4);
  assert.equal(record.messages[0].source,"frequent-phrase");
  assert(!JSON.stringify(record).toLowerCase().includes("renovar mi documento"));
  assert.deepEqual(errors,[]);
  finish();
  await page.close();
  console.log(width,"OK");
 }
}finally{await browser.close()}

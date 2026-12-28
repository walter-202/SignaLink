"use client";

import {useEffect, useRef, useState} from "react";
import {ArrowRight, ArrowLeft, Check, Hand, HelpCircle, MessageSquareText, Ticket, X} from "lucide-react";
import {Button} from "@/components/ui/Button";
import {Dialog} from "@/components/ui/Dialog";
import {useAttentionStore} from "../../application/attention-store";
import {suggestReply} from "../../application/guide-intent";
import {interpreterRequest, type Guide} from "../../application/turn-guide";
import type {UseCameraReturn} from "@/features/camera";
import {resolveLsbExpression} from "@/features/lsb-catalog/application/resolve-lsb-expression";
import {ResponseComposer} from "./ResponseComposer";
import {ConversationPanel} from "./ConversationPanel";
import {CitizenReply} from "./CitizenReply";
import {CameraPanel} from "./CameraPanel";
import "./turn-guide.css";

const stages = ["Solicitud", "Revisión", "Respuesta", "Comprensión"];
const steps = {welcome:0, camera:0, review:1, reply:2, read:3, done:3};
const suggestions = ["Quiero solicitar un turno.", "Necesito ayuda para elegir el trámite.", interpreterRequest];

export function TurnGuide({guide, camera, onFinish,allowCamera=true}:{
  allowCamera?:boolean;
  guide: Guide; camera: UseCameraReturn; onFinish: () => void;
}) {
  const action = useAttentionStore(s => s.guideAction);
  const saving = useAttentionStore(s => s.isSaving);
  const error = useAttentionStore(s => s.syncError);
  const last = useAttentionStore(s => s.messages.at(-1));
  const locked = useAttentionStore(s => s.isSaving || s.dictating || s.continuousCapture ||
    ["capturing","processing","reviewing"].includes(s.captureStatus));
  const [exitOpen, askExit] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const {phase, request, responseId, support} = guide;
  const step = steps[phase];
  const previous = guide.previous;
  const answer = last?.id === responseId && last.sender === "staff" && last.state === "sent" ? last : undefined;
  const exact = answer && resolveLsbExpression(answer.text);
  useEffect(() => { heading.current?.focus(); }, [phase]);

  return <div className="turn-guide">
    <div className="turn-head">
      <div><Ticket size={22} aria-hidden="true"/> Solicitud de turno</div>
      <Button variant="ghost" disabled={locked} onClick={()=>askExit(true)}><X size={16}/> Salir de la guía</Button>
    </div>
    <ol aria-label="Progreso de la solicitud" className="turn-steps">
      {stages.map((title,i)=><li key={title} aria-current={i===step?"step":undefined} data-reached={i<=step}>
        <span>{i<step || phase==="done"?<Check size={17} aria-label="Completado"/>:i+1}</span>{title}
      </li>)}
    </ol>
    <section className="turn-card" aria-labelledby="turn-heading">
      <div className="turn-kicker">{phase==="reply"?"Para el personal de atención":phase==="done"?"Revisión final":"Para la persona atendida"}</div>
      <h2 id="turn-heading" ref={heading} tabIndex={-1}>{{
        welcome:previous?"¿Qué quieres responder?":"Hola, ¿qué necesitas?",
        camera:"Confirma tu mensaje antes de guardarlo",
        review:previous?"¿Esto es lo que quieres responder?":"¿Esto es lo que quieres pedir?",
        reply:support==="repeat"?"Explica el siguiente paso de otra manera":support==="interpreter"?"La persona pidió un intérprete de LSB":"¿Qué debe hacer la persona ahora?",
        read:answer?.text.trim().endsWith("?")?"¿Quieres responder a esta pregunta?":"¿Te quedó claro el siguiente paso?",
        done:"Comprensión confirmada",
      }[phase]}</h2>
      {error&&<p role="alert" className="sync-error">{error}</p>}
      {phase==="welcome"&&<>
        {previous ? <>
          <strong>Mensaje del personal</strong>
          <blockquote>{previous.reply}</blockquote>
          <p>Escribe tu respuesta{allowCamera?" o usa señas":""}. Podrás revisar el mensaje antes de confirmarlo.</p>
        </> : <>
        <p>Elige una opción o escribe tu solicitud. Puedes cambiar el texto antes de confirmar.</p>
        <div className="turn-options">{suggestions.map((text,i)=>
          <button key={text} type="button" aria-pressed={request===text} onClick={()=>action({type:"write",value:text})}>
            {i===0?<Ticket/>:i===1?<HelpCircle/>:<Hand/>}{text}
          </button>)}</div>
        </>}
        <label htmlFor="turn-request">{previous?"Tu respuesta":"Tu solicitud"}</label>
        <textarea id="turn-request" rows={3} value={request} maxLength={500} placeholder={previous?"Escribe aquí…":"Quiero un turno para…"}
          onChange={e=>action({type:"write",value:e.currentTarget.value})}/>
        <p className="turn-note">El texto queda en esta guía. Evita incluir datos personales. La guía no reserva turnos ni contacta a intérpretes.</p>
        <div className="turn-actions">{allowCamera&&<Button onClick={()=>action({type:"camera"})}><Hand size={19}/> Usar señas</Button>}
          <Button variant="primary" disabled={!request.trim()} onClick={()=>action({type:"review"})}>{previous?"Revisar respuesta":"Revisar solicitud"} <ArrowRight size={18}/></Button></div>
        {previous&&!request.trim()&&<Button variant="ghost" onClick={()=>action({type:"cancelFollowup"})}>
          <ArrowLeft size={17}/> Volver al mensaje
        </Button>}
      </>}
      {phase==="camera"&&!allowCamera&&<Button onClick={()=>action({type:"back"})}>Volver al teclado</Button>}
      {phase==="camera"&&allowCamera&&<>
        <p>La cámara reconoce algunas señas aisladas. «Turno» no está en v4. Puedes corregir el texto antes de confirmarlo o volver al teclado.</p>
        <p className="turn-note">Solo el mensaje confirmado se guarda en el historial. El vídeo se procesa en este dispositivo.</p>
        <div className="turn-camera">
          <CameraPanel camera={camera}/>
          <ConversationPanel reviewOnly onRespond={()=>action({type:"back"})} onUseSigns={()=>void camera.start()}/>
        </div>
        <Button disabled={locked} onClick={()=>{camera.stop();action({type:"back"})}}><ArrowLeft size={18}/> Volver al teclado</Button>
      </>}
      {phase==="review"&&<>
        <blockquote>{request}</blockquote>
        <p>Al confirmar, muestra la pantalla al personal para que responda. El mensaje escrito no se añade al historial.</p>
        <div className="turn-actions">
          <Button onClick={()=>action({type:"back"})}><ArrowLeft size={18}/> Corregir</Button>
          <Button variant="primary" onClick={()=>action({type:"accept"})}><Check size={18}/> {previous?"Confirmar respuesta":"Confirmar solicitud"}</Button>
        </div>
      </>}
      {phase==="reply"&&<>
        {previous&&<p className="turn-last">Mensaje anterior del personal · {previous.reply}</p>}
        <strong>{previous?"Respuesta confirmada":"Solicitud confirmada"}</strong><blockquote>{request}</blockquote>
        {support&&answer&&<p className="turn-last">Respuesta anterior · {answer.text}</p>}
        <p>{support==="interpreter"?"Consulta el canal de apoyo de tu institución. Indica qué ayuda está disponible. La aplicación no contacta a nadie.":"Verifica el procedimiento y explica el siguiente paso en una frase breve. Evita prometer turnos sin comprobarlos."}</p>
        <ResponseComposer guided suggestion={suggestReply(guide,answer?.text)}/>
        <p className="turn-note">Envía la respuesta y pulsa «Mostrar al ciudadano» antes de entregar la pantalla.</p>
      </>}
      {phase==="read"&&answer&&<>
        <strong><MessageSquareText size={17}/> Respuesta del personal</strong>
        <blockquote>{answer.text}</blockquote>
        <CitizenReply key={answer.id} text={answer.text} prepare={camera.stop} guided onDecision={decision=>action({type:decision,responseId:answer.id})}/>
        <p className="turn-note">{exact?.status==="matched"?"La referencia disponible está pendiente de revisión lingüística.":"Esta respuesta no tiene traducción validada en LSB."} Si lo prefieres, solicita un intérprete.</p>
        <div className="turn-actions">
          <Button onClick={()=>action({type:"followup",responseId:answer.id})}><MessageSquareText size={19}/> Responder</Button>
          <Button onClick={()=>action({type:"repeat",responseId:answer.id})}><HelpCircle size={19}/> Explícamelo de otra forma</Button>
          <Button onClick={()=>action({type:"interpreter",responseId:answer.id})}><Hand size={19}/> Solicitar intérprete</Button>
          <Button variant="primary" onClick={()=>action({type:"understood",responseId:answer.id})}><Check size={19}/> Sí, entendí</Button>
        </div>
        <p className="turn-note">Tu elección se usa solo en esta sesión.</p>
      </>}
      {phase==="done"&&answer&&<>
        <blockquote>{answer.text}</blockquote>
        <p>La persona indicó que entendió esta respuesta. Finalizar guarda el cierre de la atención. No se ha reservado un turno desde SignaLink.</p>
        <div className="turn-actions">
          <Button onClick={()=>action({type:"reconsider"})}>Volver a revisar</Button>
          <Button variant="primary" disabled={saving} onClick={onFinish}>Finalizar atención <ArrowRight size={18}/></Button>
        </div>
      </>}
    </section>
    <Dialog open={exitOpen} onOpenChange={askExit} title="¿Salir de la guía?"
      description="La atención seguirá abierta. Se perderán la solicitud escrita y la confirmación local. Se conservarán los mensajes guardados y el borrador de respuesta."
      footer={<><Button onClick={()=>askExit(false)}>Seguir en la guía</Button>
        <Button variant="danger" disabled={locked} onClick={()=>{camera.stop();action({type:"exit"})}}>Volver a atención libre</Button></>}>
      <p>Salir no significa que la persona haya entendido la respuesta.</p>
    </Dialog>
  </div>;
}

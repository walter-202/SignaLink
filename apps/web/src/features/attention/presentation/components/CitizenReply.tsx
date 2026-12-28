"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeft, Check, Hand, HelpCircle, Monitor, Pause, Play, RotateCcw, Type } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { V5_URL, resolveModel } from "@/features/avatar/motion-qa";
import SceneErrorBoundary from "@/features/avatar/SceneErrorBoundary";
import { resolveLsbExpression } from "@/features/lsb-catalog/application/resolve-lsb-expression";
import { resolveAnimationClip } from "@/features/lsb-catalog/application/resolve-animation";
import "./citizen.css";

const Scene = dynamic(() => import("@/features/avatar/AvatarScene"), { ssr: false });
const configured = resolveModel(process.env.NEXT_PUBLIC_LSB_AVATAR_MODEL_URL, false);
const labels = {
  understood: "Sí, entendí",
  repeat: "Explícamelo de otra forma",
  interpreter: "Pedir intérprete",
};
type Decision = keyof typeof labels;
const notices: Record<Decision, string> = {
  understood: "La persona indicó que entendió la respuesta.",
  repeat: "La persona necesita otra explicación. Escribe una respuesta más sencilla.",
  interpreter: "La persona pidió un intérprete. Confirma su disponibilidad. Aún no se envió una solicitud.",
};

function Greeting() {
  const [status, set] = useState<"idle" | "loading" | "playing" | "paused" | "ended" | "failed">("idle");
  const [clip, select] = useState("");
  const [restart, reset] = useState(0);
  const [slow, changeSpeed] = useState(false);
  const playing = status === "playing";
  const feedback = useRef<HTMLParagraphElement>(null);
  const controls = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    feedback.current?.focus({ preventScroll: true });
    if (status !== "loading") return;
    const timer = window.setTimeout(() => set("failed"), 20000);
    return () => window.clearTimeout(timer);
  }, [status]);
  useEffect(() => {
    function pause() {
      if (document.hidden) set((s) => (s === "playing" ? "paused" : s));
    }
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, []);
  function toggle() {
    if (status === "ended") reset((n) => n + 1);
    set(playing ? "paused" : "playing");
  }
  return (
    <div className="citizen-demo">
      {status === "idle" ? (
        <Button onClick={() => set(typeof WebGL2RenderingContext === "undefined" ? "failed" : "loading")}>
          <Hand size={20} aria-hidden />
          Ver saludo animado
        </Button>
      ) : status === "failed" ? (
        <p ref={feedback} tabIndex={-1} role="alert">El saludo no está disponible. Puede leer el mensaje o pedir apoyo.</p>
      ) : (
        <>
          <div className="citizen-scene" aria-label="Demostración del saludo Hola" role="img">
            <SceneErrorBoundary onError={() => set("failed")}>
              <Scene
                modelUrl={V5_URL}
                animationName={clip}
                isPlaying={playing}
                isLooping={false}
                autoFrame
                restartToken={restart}
                speed={slow ? 0.5 : 1}
                onPlaybackEnded={() => set("ended")}
                onAnimationsLoaded={(names) => {
                  const greeting = resolveAnimationClip(names, "HOLA");
                  if (!greeting) {
                    set("failed");
                    return;
                  }
                  select(greeting);
                  set(
                    document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches
                      ? "paused"
                      : "playing",
                  );
                  requestAnimationFrame(() => controls.current?.focus({ preventScroll: true }));
                }}
              />
            </SceneErrorBoundary>
          </div>
          {status === "loading" ? (
            <p ref={feedback} tabIndex={-1} role="status">Preparando el saludo…</p>
          ) : (
            <div className="citizen-playback">
              <button
                className="ui-button ui-button--primary ui-button--medium"
                type="button"
                ref={controls}
                onClick={toggle}
              >
                {playing ? (
                  <Pause size={16} aria-hidden />
                ) : status === "ended" ? (
                  <RotateCcw size={16} aria-hidden />
                ) : (
                  <Play size={16} aria-hidden />
                )}
                {playing ? "Pausar" : status === "ended" ? "Repetir" : "Reproducir"}
              </button>
              <Button aria-pressed={slow} onClick={() => changeSpeed(!slow)}>
                Más lento
              </Button>
            </div>
          )}
        </>
      )}
      <small>Saludo de demostración pendiente de revisión lingüística en LSB.</small>
    </div>
  );
}

interface Props {
  text: string;
  prepare: () => void;
  respond?: () => void;
  guided?: boolean;
  onDecision?: (value: Decision) => void;
}
export function CitizenReply({ text, prepare, respond, guided, onDecision }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, show] = useState(false);
  const [large, zoom] = useState(false);
  const [result, report] = useState<Decision | null>(null);
  const match = resolveLsbExpression(text);
  const greet =
    configured === V5_URL &&
    match.status === "matched" &&
    match.expression.animationSource === "SIGNALINK" &&
    match.expression.animationClipId === "HOLA";
  const [handoff, decide] = useState<Decision | "back" | null>(null);
  useEffect(() => {
    if (!open) return;
    heading.current?.focus();
    if (modal.current) modal.current.scrollTop = 0;
  }, [open, handoff]);
  function finish() {
    modal.current?.close();
    show(false);
    zoom(false);
    if (!handoff || handoff === "back") return;
    report(handoff);
    onDecision?.(handoff);
    if (handoff === "repeat") respond?.();
  }
  return (
    <div className="citizen-share">
      <Button
        variant="primary"
        onClick={() => {
          prepare();
          report(null);
          decide(null);
          show(true);
          modal.current?.showModal();
        }}
      >
        <Monitor size={18} aria-hidden />
        Mostrar al ciudadano
      </Button>
      {!guided && (
        <small role="status">{result ? notices[result] : "Muestra solo la última respuesta enviada."}</small>
      )}
      <dialog
        className="citizen-panel"
        ref={modal}
        aria-labelledby="citizen-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            if (!handoff) decide("back");
          }
        }}
        onCancel={(e) => {
          e.preventDefault();
          if (!handoff) decide("back");
        }}
      >
        {open &&
          (handoff ? (
            <div className="citizen-body">
              <h2 id="citizen-title" tabIndex={-1} ref={heading}>
                Devuelva la pantalla al personal
              </h2>
              <p>{handoff === "back" ? "Sin respuesta" : labels[handoff]}</p>
              <Button variant="primary" onClick={finish}>
                Personal · Volver a la atención
              </Button>
            </div>
          ) : (
            <>
              <header>
                <span>SignaLink</span>
                <Button aria-pressed={large} onClick={() => zoom(!large)}>
                  <Type size={18} aria-hidden />
                  {large ? "Tamaño normal" : "Ampliar texto"}
                </Button>
              </header>
              <div className="citizen-body">
                <h2 id="citizen-title" tabIndex={-1} ref={heading}>
                  Respuesta del personal
                </h2>
                <blockquote className={large ? "citizen-large" : ""} dir="auto">
                  {text}
                </blockquote>
                {greet ? (
                  <Greeting />
                ) : (
                  <small>
                    Este mensaje está disponible por escrito. Puede pedir otra explicación o un intérprete.
                  </small>
                )}
                <div className="citizen-choices">
                  <Button variant="primary" onClick={() => decide("understood")}>
                    <Check aria-hidden size={20} />
                    {labels.understood}
                  </Button>
                  <Button onClick={() => decide("repeat")}>
                    <HelpCircle aria-hidden size={20} />
                    {labels.repeat}
                  </Button>
                  <Button onClick={() => decide("interpreter")}>
                    <Hand aria-hidden size={20} />
                    {labels.interpreter}
                  </Button>
                </div>
                <small>La elección se muestra al personal. El intérprete requiere coordinación.</small>
              </div>
              <footer>
                <Button variant="ghost" onClick={() => decide("back")}>
                  <ArrowLeft size={18} aria-hidden />
                  Volver con el personal
                </Button>
              </footer>
            </>
          ))}
      </dialog>
    </div>
  );
}

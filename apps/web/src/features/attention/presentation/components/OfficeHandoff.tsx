"use client";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Hand, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import "./office.css";

const options = [
  { title: "Escribir mi consulta", icon: Keyboard, help: "Use el teclado de esta pantalla." },
  { title: "Usar señas", icon: Hand, help: "El personal le preguntará antes de activar la cámara." },
  { title: "Pedir intérprete", icon: Users, help: "El personal consultará si hay apoyo disponible." },
];

export function OfficeHandoff({
  allowCamera = true,
  disabled,
  prepare,
  respond,
}: {
  allowCamera?: boolean;
  disabled: boolean;
  prepare: () => void;
  respond: () => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const [choice, select] = useState<number | null>(null);
  const [text, edit] = useState("");
  const [ready, handBack] = useState(false);

  const [discard, askDiscard] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!panel.current?.open) return;
    if (choice === 0 && !ready && !discard) input.current?.focus();
    else title.current?.focus();
  }, [choice, ready, discard]);

  function back() {
    if (discard) {
      askDiscard(false);
      handBack(false);
      return;
    }
    if (text.trim()) {
      askDiscard(true);
      return;
    }
    clear();
    handBack(true);
  }
  function clear() {
    askDiscard(false);
    select(null);
    edit("");
    handBack(false);
  }
  function close() {
    clear();
    panel.current?.close();
  }
  return (
    <>
      <Button
        disabled={disabled}
        onClick={() => {
          prepare();
          clear();
          panel.current?.showModal();
          title.current?.focus();
        }}
      >
        Elegir canal
      </Button>
      <dialog
        ref={panel}
        aria-labelledby="office-title"
        className="office-screen"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            back();
          }
        }}
        onCancel={(event) => {
          event.preventDefault();
          back();
        }}
      >
        <article>
          <strong>SignaLink　 /　 Ventanilla</strong>
          {discard ? (
            <>
              <h2 id="office-title" tabIndex={-1} ref={title}>
                ¿Borrar su consulta?
              </h2>
              <p>Si la borra, no podrá recuperarla.</p>
              <Button variant="primary" onClick={back}>
                Seguir escribiendo
              </Button>
              <Button variant="danger" onClick={clear}>
                Borrar consulta
              </Button>
            </>
          ) : (
            <>
              <div>
                <h2 id="office-title" ref={title} tabIndex={-1}>
                  {ready
                    ? "Devuelva la pantalla al personal"
                    : choice === null
                      ? "¿Cómo prefiere comunicarse?"
                      : options[choice].title}
                </h2>
                {ready ? (
                  <>
                    {choice !== null && (
                      <blockquote>{choice === 0 ? text : options[choice].title}</blockquote>
                    )}
                    <p>
                      {choice === 2
                        ? "Personal de atención, consulte la disponibilidad y acuerde una alternativa. No se ha enviado una solicitud."
                        : choice === 1
                          ? "Personal de atención, solicite permiso antes de usar la cámara. Confirme cada propuesta con la persona."
                          : choice === 0
                            ? "Personal de atención, confirme la consulta antes de responder. Al volver se borrará este texto."
                            : "El personal puede volver a la atención."}
                    </p>
                  </>
                ) : choice === null ? (
                  <p>Elija una opción junto al personal. No necesita una cuenta.</p>
                ) : (
                  <p>Esta consulta es temporal. Evite incluir claves o números de documento.</p>
                )}
              </div>
              {!ready &&
                choice === null &&
                options.map(({ title, help, icon: Icon }, i) =>
                  i === 1 && !allowCamera ? null : (
                    <button
                      type="button"
                      className="office-option"
                      key={title}
                      onClick={() => {
                        select(i);
                        handBack(i !== 0);
                      }}
                    >
                      <Icon size={26} aria-hidden="true" />
                      <span>
                        <b>{title}</b>
                        {help}
                      </span>
                    </button>
                  ),
                )}
              {!ready && choice === 0 && (
                <>
                  <textarea
                    ref={input}
                    aria-label="Mi consulta"
                    aria-describedby="query-limit"
                    autoComplete="off"
                    spellCheck={false}
                    rows={4}
                    maxLength={500}
                    value={text}
                    onChange={(e) => edit(e.target.value)}
                  />
                  <small id="query-limit">{text.length} de 500 caracteres</small>
                  <Button variant="primary" disabled={!text.trim()} onClick={() => handBack(true)}>
                    Mostrar al personal
                  </Button>
                </>
              )}
              {ready && choice === 0 && <Button onClick={() => handBack(false)}>Corregir consulta</Button>}
              {ready && (
                <Button
                  variant="primary"
                  onClick={() => {
                    close();
                    if (choice === 0) respond();
                  }}
                >
                  {choice === 0 ? "Borrar y preparar respuesta" : "Personal · Volver a la atención"}
                </Button>
              )}
              {choice !== null || ready ? (
                <Button onClick={() => (text.trim() ? askDiscard(true) : clear())}>
                  {text ? "Borrar y cambiar de opción" : "Cambiar de opción"}
                </Button>
              ) : (
                <Button onClick={() => handBack(true)}>Continuar con el personal</Button>
              )}
            </>
          )}
          <small>Cámara apagada · Esta pantalla no guarda su elección.</small>
        </article>
      </dialog>
    </>
  );
}

"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import type { suggestReply } from "../../application/guide-intent";
import { useOffline } from "@/components/Pwa";
import { Bookmark, Info, Keyboard, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { VoiceInputButton } from "@/features/communication";
import { useAttentionStore } from "@/features/attention/application/attention-store";

import {useEnterprise} from "@/features/enterprise/context";

const defaultPhrases = [
  "Voy a comprobar el horario de esta oficina.",
  "Voy a verificar qué documentos pide este trámite.",
  "Con gusto, le explico los pasos disponibles.",
];

interface ResponseComposerProps {
  textareaRef?: Ref<HTMLTextAreaElement>;
  guided?: boolean;
  suggestion?: ReturnType<typeof suggestReply>;
}

export function ResponseComposer({ textareaRef, guided = false, suggestion }: ResponseComposerProps) {
  const configured=useEnterprise().data?.catalog.phrases;
  const frequentPhrases=configured?.length?configured.filter(x=>x.active).map(x=>x.text):defaultPhrases;
  const offline = useOffline();
  const draft = useAttentionStore((state) => state.draft);
  const draftError = useAttentionStore((state) => state.draftError);
  const setDraft = useAttentionStore((state) => state.setDraft);
  const sendReply = useAttentionStore((state) => state.sendReply);
  const isSaving = useAttentionStore((state) => state.isSaving);
  const records = useAttentionStore((state) => state.records);
  const activeRecordId = useAttentionStore((state) => state.activeRecordId);
  const [source, setSource] = useState<"typed" | "frequent-phrase" | "dictation">("typed");
  const [phrasesOpen, setPhrasesOpen] = useState(false);
  const dictationActive = useAttentionStore((state) => state.dictating);
  const setDictationActive = useAttentionStore((state) => state.setDictating);
  useEffect(() => () => setDictationActive(false), [setDictationActive]);
  const [composerNotice, setComposerNotice] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);
  const dictationBaseRef = useRef("");
  const sessionActive = records.find((record) => record.id === activeRecordId)?.status === "active";

  async function handleSend() {
    if (offline) return;
    if (await sendReply(source) && !useAttentionStore.getState().draft) setSource("typed");
  }

  function startDictation() {
    dictationBaseRef.current = draft.trim();
    setSource("dictation");
    setComposerNotice("");
  }

  function updateDraftFromDictation(transcript: string) {
    const current = useAttentionStore.getState();
    if (current.activeRecordId !== activeRecordId || !sessionActive) return;
    const text = transcript.trim();
    if (!text) return;
    const nextDraft = [dictationBaseRef.current, text].filter(Boolean).join(" ");
    setDraft(nextDraft.slice(0, 500));
  }

  return (
    <section className="panel-card composer-card" aria-labelledby="composer-title">
      <header className="compact-card-heading">
        <h2 id="composer-title">Redactar respuesta</h2>
          <button className="subtle-icon-button" type="button" aria-label="Información sobre las respuestas" title="Información sobre las respuestas" onClick={() => setInfoOpen(true)}>
          <Info size={15} aria-hidden="true" />
        </button>
      </header>
      {guided && suggestion && <aside className="intent-suggestion" aria-label="Sugerencia de respuesta">
        <small>{suggestion.linked ? "Según la pregunta anterior" : "Posible intención"}</small>
        <strong>{suggestion.title}</strong>
        {suggestion.draft ? <>
          <p>{suggestion.draft}</p>
          <Button size="small" variant="secondary"
            disabled={!sessionActive || dictationActive || isSaving || draft.length > 0}
            onClick={() => {
              if (!suggestion.draft || useAttentionStore.getState().draft) return;
              setDraft(suggestion.draft);
              setSource("frequent-phrase");
              setComposerNotice("Revisa el borrador antes de enviarlo.");
              document.getElementById("response-draft")?.focus();
            }}>
            Usar como borrador
          </Button>
        </> : <p>Ya usaste esta frase. Prueba con otra explicación.</p>}
      </aside>}
      <label className="sr-only" htmlFor="response-draft">Respuesta para la conversación</label>
      <textarea
        ref={textareaRef}
        id="response-draft"
        className="response-textarea"
        rows={2}
        maxLength={500}
        value={draft}
        disabled={!sessionActive || dictationActive || (guided && isSaving)}
        placeholder={!sessionActive ? "Inicia una atención para responder." : dictationActive ? "El dictado está activo…" : "Escribe una respuesta en español…"}
        aria-describedby={draftError ? "response-error" : "response-counter"}
        onChange={(event) => {
          setDraft(event.currentTarget.value);
          setSource("typed");
          setComposerNotice("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void handleSend();
          }
        }}
      />
      <div className="composer-count-row">
        {draftError ? <span className="field-error" id="response-error" role="alert">{draftError}</span> : <span className="help-text" id="response-counter">Ctrl + Enter para enviar</span>}
        <span className="character-count">{draft.length} / 500</span>
      </div>
      <div className="composer-tools">
        <VoiceInputButton
          disabled={!sessionActive || (guided && isSaving)}
          onStart={startDictation}
          onListeningChange={setDictationActive}
          onTranscriptComplete={updateDraftFromDictation}
        />
        <Button size="small" variant="secondary" onClick={() => document.getElementById("response-draft")?.focus()} disabled={!sessionActive || dictationActive}>
          <Keyboard size={15} aria-hidden="true" /> Usar teclado
        </Button>
        {!guided && frequentPhrases.length>0 && <Button
          size="small"
          variant="secondary"
          aria-expanded={phrasesOpen}
          aria-controls="frequent-phrases"
          onClick={() => setPhrasesOpen((open) => !open)}
          disabled={!sessionActive || dictationActive}
        >
          <Bookmark size={15} aria-hidden="true" /> Frases frecuentes
        </Button>}
        <Button
          className="send-response-button"
          size="small"
          variant="primary"
          onClick={handleSend}
          disabled={offline || !sessionActive || dictationActive || isSaving || !draft.trim()}
          aria-label="Enviar respuesta"
          title="Enviar respuesta"
        >
          <Send size={14} aria-hidden="true" /> Enviar
        </Button>
      </div>
      {phrasesOpen ? (
        <div className="frequent-phrases" id="frequent-phrases" aria-label="Frases frecuentes">
          {frequentPhrases.map((phrase) => (
            <button
              type="button"
              key={phrase}
              onClick={() => {
                const next = [draft.trimEnd(), phrase].filter(Boolean).join(" ");
                if (next.length > 500) {
                  setComposerNotice("La frase no cabe. Acorta el borrador antes de añadirla.");
                  return;
                }
                setDraft(next);
                setSource("frequent-phrase");
                setPhrasesOpen(false);
                setComposerNotice("Frase añadida al borrador para revisar.");
              }}
            >
              {phrase}
            </button>
          ))}
        </div>
      ) : null}
      {composerNotice ? <p className="composer-notice" role="status">{composerNotice}</p> : null}
      <Dialog
        open={infoOpen}
        onOpenChange={setInfoOpen}
        title="Redactar una respuesta"
        description="Escribe en español, revisa el mensaje y envíalo cuando esté listo."
      >
        <ul className="dialog-list">
          <li>El dictado usa el servicio del navegador; el tratamiento del audio depende de ese proveedor.</li>
          <li>Revisa y corrige la transcripción antes de enviar la respuesta.</li>
          <li>Las frases frecuentes quedan en el borrador para que puedas revisarlas.</li>
          <li>El avatar es una vista de demostración, no una traducción validada a LSB.</li>
        </ul>
      </Dialog>
    </section>
  );
}

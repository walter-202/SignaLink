"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Info, ShieldCheck, Square } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { StatusIndicator } from "@/components/feedback/StatusIndicator";
import { pendingConversation, useAttentionStore } from "@/features/attention/application/attention-store";
import { useCamera } from "@/features/camera";
import { normalizeSpanish } from "@/features/lsb-catalog/application/normalize-spanish";
import { resolveLsbExpression } from "@/features/lsb-catalog/application/resolve-lsb-expression";
import type { LsbExpression } from "@/features/lsb-catalog/domain/lsb-expression";
import { LsbExpressionPanel } from "@/features/lsb-catalog/presentation/LsbExpressionPanel";
import { formatProcedureDateTime } from "@/features/procedure-history/application/filter-history";
import { AvatarPreview } from "./components/AvatarPreview";
import { motionQA } from "@/features/avatar/motion-qa";
import { ProfileReview } from "./components/ProfileReview";
import { CameraPanel } from "./components/CameraPanel";
import { ConversationPanel } from "./components/ConversationPanel";
import { CitizenReply } from "./components/CitizenReply";
import { OfficeHandoff } from "./components/OfficeHandoff";
import { TurnGuide } from "./components/TurnGuide";
import { ResponseComposer } from "./components/ResponseComposer";

import {useEnterprise} from "@/features/enterprise/context";

const defaultProcedures = [
  "Registro ciudadano",
  "Certificado de nacimiento",
  "Renovación de documento",
  "Solicitud de información",
  "Orientación general",
  "Atención de servicios",
  "Consulta sobre un contrato",
].map((label) => ({ value: label, label }));

export function AttentionWorkspace() {
  const sessionKey = useAttentionStore((s) => {
    const record = s.records.find((r) => r.id === s.activeRecordId) ?? s.records[0];
    return record ? record.id + ":" + record.sessionStartedAt : "empty";
  });
  const [toast, setToast] = useState("");
  return <>
    <SessionWorkspace key={sessionKey} setToast={setToast} />
    <div className="sr-only" role="status" aria-live="polite">{toast}</div>
  </>;
}

function SessionWorkspace({setToast}: {setToast: (text: string) => void}) {
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [procedureInfoOpen, setProcedureInfoOpen] = useState(false);
  const [lsbSelection, setLsbSelection] = useState<{
    expression: LsbExpression;
    sourceDraft: string | null;
  } | null>(null);
  const [availableModelClips, setAvailableModelClips] = useState<
    readonly string[] | null
  >(null);
  const responseRef = useRef<HTMLTextAreaElement>(null);
  const records = useAttentionStore((state) => state.records);
  const isReady = useAttentionStore((state) => state.isReady);
  const isLoading = useAttentionStore((state) => state.isLoading);
  const isSaving = useAttentionStore((state) => state.isSaving);
  const syncError = useAttentionStore((state) => state.syncError);
  const loadRecords = useAttentionStore((state) => state.loadRecords);
  const activeRecordId = useAttentionStore((state) => state.activeRecordId);
  const procedureType = useAttentionStore((state) => state.procedureType);
  const {data:institution}=useEnterprise();
  const allowCamera=institution?.organization.settings.recognitionEnabled!==false;
  const procedures=institution?.catalog.procedures??[];
  const requirements=procedures.find(p=>p.active&&p.name===procedureType)?.requirements;
  const procedureOptions=procedures.length
    ? Array.from(new Set(["Orientación general",...procedures.filter(p=>p.active).map(p=>p.name),procedureType]))
      .map(value=>({value,label:value}))
    : defaultProcedures;
  const setProcedureType = useAttentionStore((state) => state.setProcedureType);
  const draft = useAttentionStore((state) => state.draft);
  const guide = useAttentionStore(state => state.guide);
  const guideAction = useAttentionStore(state => state.guideAction);
  const last = useAttentionStore(s=>s.messages.at(-1));
  const presentableId = useAttentionStore(s=>s.presentableId);
  const pending = useAttentionStore(pendingConversation);
  const draftResolution = resolveLsbExpression(draft);
  const draftExpression =
    draftResolution.status === "matched" ? draftResolution.expression : null;
  const manualSelection =
    lsbSelection &&
    (lsbSelection.sourceDraft === null ||
      normalizeSpanish(lsbSelection.sourceDraft) === normalizeSpanish(draft))
      ? lsbSelection
      : null;
  const manualExpression = manualSelection?.expression ?? null;
  const lsbExpression = draftExpression ?? manualExpression;
  const notes = useAttentionStore((state) => state.notes);
  const notesError = useAttentionStore((state) => state.notesError);
  const notesDirty = useAttentionStore((state) => state.notesDirty);
  const setNotes = useAttentionStore((state) => state.setNotes);
  const saveNotes = useAttentionStore((state) => state.saveNotes);
  const setMode = useAttentionStore((state) => state.setMode);
  const finishAttention = useAttentionStore((state) => state.finishAttention);
  const startNewAttention = useAttentionStore((state) => state.startNewAttention);
  const record = records.find((item) => item.id === activeRecordId) ?? records[0];
  const sessionActive = record?.status === "active";
  const camera = useCamera();
  const stopCamera = camera.stop;

  useEffect(() => {
    stopCamera();
  }, [stopCamera]);

  useEffect(() => {
    if (!sessionActive || !allowCamera) stopCamera();
  }, [sessionActive, allowCamera, stopCamera]);

  useEffect(() => {
    if (guide?.phase && guide.phase !== "camera") stopCamera();
  }, [guide?.phase, stopCamera]);

  function handleRespond() {
    setMode("reply");
    responseRef.current?.focus();
  }

  const handleAvatarClipsLoaded = useCallback(
    (clips: readonly string[] | null) => setAvailableModelClips(clips),
    [],
  );

  function handleLsbResolution(
    expression: LsbExpression | null,
    sourceDraft?: string,
  ) {
    setLsbSelection(
      expression
        ? { expression, sourceDraft: sourceDraft ?? null }
        : null,
    );
  }

  function handleCapture() {
    setMode("capture");
    void camera.start();
    const panel = document.getElementById("camera-capture-panel");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "nearest" });
  }

  async function confirmFinish() {
    await finishAttention();
    if (useAttentionStore.getState().syncError) return;
    setConfirmFinishOpen(false);
    setToast("La atención se guardó como finalizada.");
    window.setTimeout(() => setToast(""), 4_000);
  }

  async function handleNewAttention() {
    await startNewAttention();
    if (useAttentionStore.getState().syncError) return;
    setToast("Nueva atención iniciada y guardada.");
    window.setTimeout(() => setToast(""), 4_000);
  }

  if (!isReady || (records.length === 0 && isLoading)) {
    return <div className="workspace-loading" role="status"><span className="spinner" aria-hidden="true" /> Cargando atenciones guardadas…</div>;
  }

  if (records.length === 0 && syncError) {
    return (
      <div className="workspace-page attention-empty-state">
        <div className="panel-card">
          <h1>No pudimos comprobar si tienes una atención activa</h1>
          <p className="sync-error" role="alert">{syncError}</p>
          <Button variant="primary" onClick={() => void loadRecords()}>Reintentar carga</Button>
        </div>
      </div>
    );
  }

  if (records.length === 0) {
    return (
      <div className="workspace-page attention-empty-state">
        <div className="panel-card">
          <h1>Inicia una atención</h1>
          <p>Las atenciones, observaciones y mensajes se guardarán en tu cuenta de personal.</p>
          <Button variant="primary" onClick={() => void handleNewAttention()} disabled={isSaving}>
            {isSaving ? "Iniciando…" : "Iniciar atención"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="workspace-page attention-page">
      {guide && sessionActive ? <TurnGuide allowCamera={allowCamera} guide={guide} camera={camera} onFinish={() => setConfirmFinishOpen(true)} /> : <>
      <header className="page-heading attention-page-heading">
        <div>
          <p className="eyebrow">{record.id} · {sessionActive ? "En curso" : record.status === "cancelled" ? "Cancelada" : "Finalizada"}</p>
          <h1>Atención de trámite</h1>
          <p>Ventanilla · Acuerda el canal con la persona y confirma cada mensaje antes de guardarlo.</p>
        </div>
        <div className="attention-heading-actions">
          {sessionActive ? (
            <div className="procedure-select-wrap">
              <span className="field-label">Trámite</span>
              <Select
                id="procedure-type"
                label="Tipo de trámite"
                value={procedureType}
                options={procedureOptions}
                onValueChange={setProcedureType}
                className="procedure-select"
              />
            </div>
          ) : (
            <span className="finished-session-label"><Check size={15} aria-hidden="true" /> {record.status === "cancelled" ? "Atención cancelada" : "Atención finalizada"}</span>
          )}
          {sessionActive ? (
            <>
            <OfficeHandoff allowCamera={allowCamera} disabled={isSaving || isLoading || !!pending || notesDirty}
              prepare={() => { stopCamera(); setLsbSelection(null); }} respond={handleRespond} />
            <Button variant="primary" disabled={isSaving || isLoading || !!pending || notesDirty}
              title={pending ?? (notesDirty ? "Guarda las notas pendientes." : undefined)}
              onClick={() => { stopCamera(); setLsbSelection(null); guideAction({type:"start"}); }}>
              Guiar solicitud de turno
            </Button>
            <Button variant="danger" onClick={() => setConfirmFinishOpen(true)} disabled={isSaving}>
              Finalizar atención <Square size={14} aria-hidden="true" />
            </Button>
            </>
          ) : (
            <Button variant="primary" onClick={() => void handleNewAttention()} disabled={isSaving}>
              {isSaving ? "Guardando…" : "Iniciar nueva atención"}
            </Button>
          )}
        </div>
      </header>

      {sessionActive&&requirements&&<details className="ent-requirements"><summary>Requisitos de {procedureType}</summary><p>{requirements}</p></details>}
      {syncError && !confirmFinishOpen ? <p className="sync-error" role="alert">{syncError}</p> : null}

      <nav className="attention-nav" aria-label="Secciones de la atención">
        <a href="#chat-area">Conversación</a>
        {allowCamera&&<a href="#camera-area">Cámara</a>}
        <a href="#reply-area">Respuesta</a>
        <a href="#notes-area">Notas</a>
      </nav>
      {!allowCamera&&<p className="text-channel">La institución desactivó la cámara. Continúa por texto o solicita apoyo.</p>}
      <div className={allowCamera?"attention-grid":"attention-grid text-workspace"}>
        {allowCamera&&<div id="camera-area" tabIndex={-1} className="attention-column attention-column--capture">
          <CameraPanel camera={camera} />
          {motionQA || process.env.NEXT_PUBLIC_PROFILE_REVIEW === "1" ? <ProfileReview /> : null}
        </div>}
        <div id="chat-area" tabIndex={-1} className="attention-column attention-column--conversation">
          <ConversationPanel onRespond={handleRespond} onUseSigns={allowCamera?handleCapture:undefined} />
        </div>
        <aside id="reply-area" tabIndex={-1} className="attention-column attention-column--response" aria-label="Respuesta y datos del trámite">
          <ResponseComposer textareaRef={responseRef} />
          {sessionActive && last && last.id===presentableId && last.sender==="staff" && last.state==="sent" && !pending && !isLoading && !isSaving && (
            <CitizenReply key={record.sessionStartedAt + last.id} text={last.text} prepare={stopCamera} respond={handleRespond}/>
          )}
          <div className="attention-support-grid">
            <AvatarPreview key={record.id+record.sessionStartedAt}
              expression={lsbExpression}
              isDraftMatch={Boolean(draftExpression)}
              onClipsLoaded={handleAvatarClipsLoaded}
              catalog={
                <LsbExpressionPanel
                  embedded
                  draft={draft}
                  availableModelClips={availableModelClips}
                  onResolved={handleLsbResolution}
                  selection={manualSelection}
                />
              }
              dialogCatalog={
                <LsbExpressionPanel
                  embedded
                  defaultCatalogOpen
                  draft={draft}
                  availableModelClips={availableModelClips}
                  onResolved={handleLsbResolution}
                  selection={manualSelection}
                />
              }
            />
          </div>
          <div className="attention-session-grid">
            <section className="panel-card procedure-info-card" aria-labelledby="procedure-info-title">
            <header className="compact-card-heading">
              <div className="inline-title"><ShieldCheck size={17} aria-hidden="true" /><h2 id="procedure-info-title">Datos del trámite</h2></div>
              <button className="subtle-icon-button" type="button" aria-label="Información del trámite" title="Información del trámite" onClick={() => setProcedureInfoOpen(true)}><Info size={15} aria-hidden="true" /></button>
            </header>
            <dl className="procedure-facts">
              <div><dt>Tipo</dt><dd>{record?.procedureType ?? procedureType}</dd></div>
              <div><dt>Estado</dt><dd>{record ? <StatusIndicator status={record.status} /> : "—"}</dd></div>
              <div><dt>Inicio</dt><dd>{record ? formatProcedureDateTime(record.startedAt) : "—"}</dd></div>
              <div><dt>Duración</dt><dd>{record?.durationMinutes ?? 0} min</dd></div>
            </dl>
            </section>
            <section id="notes-area" tabIndex={-1} className="panel-card notes-card" aria-labelledby="notes-title">
            <header className="compact-card-heading"><h2 id="notes-title">Observaciones</h2><span className="notes-local-badge">{notesDirty ? "Pendiente de guardar" : "Guardado"}</span></header>
            <label className="sr-only" htmlFor="procedure-notes">Observaciones internas</label>
            <textarea
              id="procedure-notes"
              value={notes}
              maxLength={300}
              disabled={!sessionActive}
              placeholder="Agrega una nota interna sobre esta atención…"
              onChange={(event) => setNotes(event.currentTarget.value)}
              onBlur={() => void saveNotes()}
              aria-describedby={notesError ? "notes-error" : "notes-counter"}
            />
            {notesError && notesDirty && sessionActive ? (
              <Button variant="secondary" size="small" disabled={isSaving}
                onClick={() => useAttentionStore.getState().discardNoteEdit()}>Descartar cambio local</Button>
            ) : null}
            <div className="composer-count-row">
              {notesError ? <span className="field-error" id="notes-error" role="alert">{notesError}</span> : <span className="help-text">Se guarda al salir del campo.</span>}
              <span className="character-count" id="notes-counter">{notes.length} / 300</span>
            </div>
            </section>
          </div>
        </aside>
      </div>

      <p className="prototype-note"><strong>Revisión humana:</strong> el modelo de referencia solo propone etiquetas de un vocabulario limitado y aún no está validado como traductor LSB. Confirma o corrige cada propuesta antes de guardarla; la cámara y sus imágenes no se almacenan.</p>
      </>}


      <Dialog
        open={procedureInfoOpen}
        onOpenChange={setProcedureInfoOpen}
        title="Datos del trámite"
        description="El tipo se elige manualmente y se guarda con la atención."
      >
        <p>Los mensajes y observaciones se guardan en esta cuenta de personal. La aplicación solo persiste texto; no sube imágenes, video ni audio de la cámara.</p>
      </Dialog>

      <Dialog
        open={confirmFinishOpen}
        onOpenChange={setConfirmFinishOpen}
        title="¿Finalizar esta atención?"
        description="La atención se marcará como finalizada y quedará guardada en tu historial."
        footer={(
          <>
            <Button variant="secondary" onClick={() => setConfirmFinishOpen(false)}>Seguir atendiendo</Button>
            <Button variant="danger" onClick={() => void confirmFinish()} disabled={isSaving || !!pending}>
              {isSaving ? "Guardando…" : "Sí, finalizar"}
            </Button>
          </>
        )}
      >
        {pending || syncError ? <p className="sync-error" role="alert">{pending ?? syncError}</p> : null}
        <div className="finish-summary">
          <strong>{record?.id}</strong>
          <span>{record?.procedureType}</span>
          <span>{record?.messages.length ?? 0} mensajes en esta conversación.</span>
        </div>
      </Dialog>
    </div>
  );
}

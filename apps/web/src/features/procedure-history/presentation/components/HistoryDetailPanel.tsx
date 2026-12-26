"use client";

import { useEffect, useState } from "react";
import { MessageCircle, RotateCcw, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { StatusIndicator } from "@/components/feedback/StatusIndicator";
import { formatProcedureDateTime } from "../../application/filter-history";
import { loadHistoryDetail } from "@/features/attention/infrastructure/history-rpc";
import type { HistoryRecord, HistoryPreview } from "../../domain/types";

interface HistoryDetailPanelProps {
  record: HistoryRecord | HistoryPreview | undefined;
  busy: boolean;
  onReopen: (recordId: string) => void;
}

export function HistoryDetailPanel({ record, onReopen, busy }: HistoryDetailPanelProps) {
  const [conversationOpen, setConversationOpen] = useState(false);
  const [reopenConfirmOpen, setReopenConfirmOpen] = useState(false);

  const [detail, setDetail] = useState<HistoryRecord>();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const preview = record && "messageCount" in record ? record : undefined;

  function showConversation(open: boolean) {
    setDetail(undefined);
    setError(null);
    setConversationOpen(open);
  }

  useEffect(() => {
    if (!conversationOpen || !preview) return;
    let cancelled = false;
    void loadHistoryDetail(preview).then((result) => {
      if (!cancelled) setDetail(result);
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "No se pudo abrir la conversación.");
    });
    return () => { cancelled = true; };
  }, [conversationOpen, preview, attempt]);

  if (!record) {
    return (
      <aside className="panel-card history-detail-card history-detail-empty">
        <MessageCircle size={25} aria-hidden="true" />
        <strong>Selecciona una atención</strong>
        <span>Sus detalles aparecerán aquí.</span>
      </aside>
    );
  }

  const conversation = preview ? detail?.messages : record.messages;
  const latest = record.messages.at(-1);
  const canReopen = record.status === "completed";
  const visibleMessages = record.messages.slice(-4);

  return (
    <aside className="panel-card history-detail-card" aria-labelledby="detail-title">
      <header className="detail-heading">
        <h2 id="detail-title">Detalle de la atención</h2>
        <StatusIndicator status={record.status} />
      </header>
      <section className="detail-section">
        <h3>Información general</h3>
        <dl className="detail-facts">
          <div><dt>ID / Referencia</dt><dd>{record.id}</dd></div>
          <div><dt>Tipo de trámite</dt><dd>{record.procedureType}</dd></div>
          <div><dt>Fecha y hora</dt><dd>{formatProcedureDateTime(record.startedAt)}</dd></div>
          <div><dt>Duración</dt><dd>{record.durationMinutes} min</dd></div>
        </dl>
      </section>

      <section className="detail-section conversation-summary-section">
        <div className="detail-section-heading"><h3>Resumen de la conversación</h3><span>{preview?.messageCount ?? record.messages.length} mensajes</span></div>
        {visibleMessages.length ? (
          <ul className="conversation-summary">
            {visibleMessages.map((message) => (
              <li className={message.sender === "staff" ? "summary-message summary-message--staff" : "summary-message"} key={message.id}>
                <span className={`summary-avatar ${message.sender === "staff" ? "summary-avatar--staff" : ""}`} aria-hidden="true"><UserRound size={15} /></span>
                <span><strong>{message.sender === "citizen" ? "Persona usuaria" : "Personal de atención"}</strong><span>{message.text}</span><time>{message.time}</time></span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="help-text">Esta atención aún no contiene mensajes.</p>
        )}
      </section>

      <section className="detail-section latest-message-section">
        <h3>Último mensaje</h3>
        {latest ? (
          <div className="latest-message"><p>{latest.text}</p><time>{latest.time}</time></div>
        ) : <p className="help-text">Todavía no hay mensajes.</p>}
      </section>

      <section className="detail-section observations-section">
        <h3>Observaciones</h3>
        <p>{record.notes || "Sin observaciones registradas."}</p>
      </section>

      <footer className="detail-actions">
        <Button variant="primary" onClick={() => showConversation(true)}>
          <MessageCircle size={15} aria-hidden="true" /> Ver conversación
        </Button>
        {record.status === "active" ? (
          <Button variant="secondary" disabled={busy} onClick={() => onReopen(record.id)}>
            Continuar atención
          </Button>
        ) : null}
        {canReopen ? (
          <Button variant="secondary" disabled={busy} onClick={() => setReopenConfirmOpen(true)}>
            <RotateCcw size={15} aria-hidden="true" /> Reabrir atención
          </Button>
        ) : null}
      </footer>

      <Dialog
        open={conversationOpen}
        onOpenChange={showConversation}
        title={`Conversación · ${record.id}`}
        description="Mensajes guardados durante esta atención."
        className="conversation-dialog"
      >
        {error ? (
          <p role="alert" className="sync-error">
            {error} <button type="button" onClick={() => { setError(null); setAttempt((v) => v + 1); }}>Reintentar</button>
          </p>
        ) : !conversation ? <p role="status">Cargando conversación…</p>
          : !conversation.length ? <p>Esta atención aún no contiene mensajes.</p>
          : (
            <ol className="dialog-conversation-list">
              {conversation.map((message) => (
                <li className={message.sender === "staff" ? "dialog-message dialog-message--staff" : "dialog-message"} key={message.id}>
                  <strong>{message.sender === "citizen" ? "Persona usuaria · propuesta de seña revisada" : "Personal de atención · texto"}</strong>
                  <p>{message.text}</p>
                  <time>{message.time}</time>
                </li>
              ))}
            </ol>
          )}
      </Dialog>

      <Dialog
        open={reopenConfirmOpen}
        onOpenChange={setReopenConfirmOpen}
        title="¿Reabrir esta atención?"
        description="La atención reabierta quedará guardada como activa."
        footer={(
          <>
            <Button variant="secondary" onClick={() => setReopenConfirmOpen(false)}>Cancelar</Button>
            <Button variant="primary" disabled={busy} onClick={() => { void onReopen(record.id); setReopenConfirmOpen(false); }}>
              <ShieldCheck size={15} aria-hidden="true" /> Reabrir atención
            </Button>
          </>
        )}
      >
        <p className="finish-summary"><strong>{record.id}</strong><span>{record.procedureType}</span></p>
      </Dialog>
    </aside>
  );
}

import { createClient } from "@/lib/supabase/client";
import type { ConversationMessage, HistoryRecord, ProcedureStatus } from "@/features/procedure-history/domain/types";

interface AttentionRow {
  id: string;
  reference: string;
  procedure_type: string;
  status: ProcedureStatus;
  started_at: string;
  session_started_at: string;
  duration_minutes: number;
  notes: string;
  notes_revision: number;
}

export interface MessageRow {
  id: string;
  attention_id: string;
  sender: ConversationMessage["sender"];
  body: string;
  source: ConversationMessage["source"];
  state: ConversationMessage["state"];
  created_at: string;
}

const ATTENTION_COLUMNS = "id, reference, procedure_type, status, started_at, session_started_at, duration_minutes, notes, notes_revision";
export const MESSAGE_COLUMNS = "id, attention_id, sender, body, source, state, created_at";
export const STALE = "La atención cambió en otra ventana. Actualiza el historial antes de continuar.";
const clock = new Intl.DateTimeFormat("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false });

export function toMessage(row: MessageRow): ConversationMessage {
  return { id: row.id, sender: row.sender, text: row.body, time: clock.format(new Date(row.created_at)),
    state: row.state, source: row.source };
}

export function toHistoryRecord(row: AttentionRow, messages: ConversationMessage[] = []): HistoryRecord {
  return {
    id: row.reference, databaseId: row.id, procedureType: row.procedure_type,
    startedAt: row.started_at, sessionStartedAt: row.session_started_at,
    status: row.status, durationMinutes: row.duration_minutes,
    messages, notes: row.notes, notesRevision: row.notes_revision,
  };
}

// PostgREST may return fewer rows than requested. Never publish a partial history as complete.
export async function readPages<T extends { id: string }>(
  fetchPage: (start: number, end: number) => PromiseLike<{
    data: T[] | null;
    count: number | null;
    error: unknown;
  }>,
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let total: number | undefined;
  do {
    const { data, error, count } = await fetchPage(rows.length, rows.length + 499);
    if (error || !data || count == null) throw new Error("No se pudo cargar el historial completo. Reintenta la carga.");
    total ??= count;
    if (total !== count || (rows.length < total && !data.length) || rows.length + data.length > total) {
      throw new Error(STALE);
    }
    for (const item of data) {
      if (seen.has(item.id)) throw new Error(STALE);
      seen.add(item.id);
      rows.push(item);
    }
  } while (rows.length < total);
  return rows;
}

export async function listAttentionRecords(): Promise<HistoryRecord[]> {
  const supabase = createClient();
  const attentions = await readPages<AttentionRow>((start, end) =>
    supabase.from("attentions").select(ATTENTION_COLUMNS, { count: "exact" })
      .order("started_at", { ascending: false }).order("id").range(start, end));
  if (!attentions.length) return [];

  // Both queries read the same personal history under RLS. Avoid an unbounded list of IDs in the URL.
  const messages = await readPages<MessageRow>((start, end) =>
    supabase.from("attention_messages").select(MESSAGE_COLUMNS, { count: "exact" })
      .order("created_at").order("id").range(start, end));
  const groups = new Map(attentions.map((item) => [item.id, [] as ConversationMessage[]]));
  for (const row of messages) {
    const group = groups.get(row.attention_id);
    if (!group) throw new Error(STALE);
    group.push(toMessage(row));
  }
  return attentions.map((row) => toHistoryRecord(row, groups.get(row.id)));
}

export async function createAttentionRecord(procedureType: string, requestId: string): Promise<HistoryRecord> {
  const client = createClient();
  const result = await client.from("attentions").insert({ id: requestId, procedure_type: procedureType })
    .select(ATTENTION_COLUMNS).single();
  if (result.error?.code === "23505") {
    // The insert may have committed before the client lost the acknowledgement.
    const prior = await client.from("attentions").select(ATTENTION_COLUMNS).eq("id", requestId).maybeSingle();
    if (prior.data && !prior.error && prior.data.procedure_type === procedureType && prior.data.status === "active") {
      return toHistoryRecord(prior.data as unknown as AttentionRow);
    }
    throw new Error(STALE);
  }
  if (result.error || !result.data) throw new Error("No se pudo iniciar la atención. Reintenta la operación.");
  return toHistoryRecord(result.data as unknown as AttentionRow);
}

export async function updateAttentionRecord(
  record: HistoryRecord,
  values: { notes: string } | { procedureType: string },
): Promise<number> {
  const client = createClient();
  const update = "notes" in values ? { notes: values.notes } : { procedure_type: values.procedureType };
  const query = client.from("attentions").update(update).eq("reference", record.id)
    .eq("status", "active").eq("session_started_at", record.sessionStartedAt);
  if ("notes" in values) query.eq("notes_revision", record.notesRevision);
  else query.eq("procedure_type", record.procedureType);
  const { data, error } = await query.select("notes_revision").maybeSingle();
  if (error) throw new Error("No se pudieron guardar los cambios. Vuelve a intentarlo.");
  if (data) return data.notes_revision;
  // An earlier write may have succeeded without returning its response.
  const prior = await client.from("attentions").select("procedure_type, notes, notes_revision")
    .eq("reference", record.id).eq("status", "active").eq("session_started_at", record.sessionStartedAt).maybeSingle();
  if (!prior.error && prior.data && ("notes" in values
    ? prior.data.notes === values.notes
    : prior.data.procedure_type === values.procedureType)) return prior.data.notes_revision;
  throw new Error(STALE);
}

export async function addAttentionMessage(
  record: HistoryRecord,
  message: Pick<ConversationMessage, "sender" | "text" | "source" | "state">,
  requestId: string,
): Promise<ConversationMessage> {
  const client = createClient();
  const result = await client.from("attention_messages").insert({
    id: requestId, attention_id: record.databaseId, session_started_at: record.sessionStartedAt,
    sender: message.sender, body: message.text, source: message.source, state: message.state,
  }).select(MESSAGE_COLUMNS).single();
  if (result.error?.code === "23505") {
    const prior = await client.from("attention_messages").select(MESSAGE_COLUMNS)
      .eq("id", requestId).eq("attention_id", record.databaseId)
      .eq("session_started_at", record.sessionStartedAt).maybeSingle();
    const row = prior.data as unknown as MessageRow | null;
    if (row && !prior.error && row.body === message.text && row.sender === message.sender &&
        row.source === message.source && row.state === message.state) return toMessage(row);
    throw new Error(STALE);
  }
  if (result.error?.code === "23514") throw new Error("Revisa el mensaje y comprueba que la atención siga activa.");
  if (result.error || !result.data) throw new Error("No se pudo confirmar el guardado del mensaje. Reintenta el envío.");
  return toMessage(result.data as unknown as MessageRow);
}

async function transition(record: HistoryRecord, from: "completed" | "active") {
  const target = from === "active" ? "completed" : "active";
  const { data, error } = await createClient().from("attentions").update({ status: target })
    .eq("reference", record.id).eq("status", from).eq("session_started_at", record.sessionStartedAt)
    .select("session_started_at, duration_minutes").maybeSingle();
  if (error) throw new Error("No se pudo cambiar el estado. Comprueba el historial antes de reintentar.");
  if (!data) throw new Error(STALE);
  return { durationMinutes: data.duration_minutes as number, sessionStartedAt: data.session_started_at as string };
}

export const finishAttentionRecord = (record: HistoryRecord) => transition(record, "active");
export const reopenAttentionRecord = (record: HistoryRecord) => transition(record, "completed");

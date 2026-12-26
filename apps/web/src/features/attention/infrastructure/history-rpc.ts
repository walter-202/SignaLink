import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import type { HistoryFilters } from "@/features/procedure-history/application/filter-history";
import type { HistoryPreview, HistoryRecord } from "@/features/procedure-history/domain/types";
import { MESSAGE_COLUMNS, readPages, STALE, toHistoryRecord, toMessage, type MessageRow } from "./attention-repository";

// Enable only in a build targeting the matching PostgreSQL migration.
export const historyRpcEnabled = () => process.env.NEXT_PUBLIC_SIGNALINK_HISTORY_RPC === "1";

const date = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const count = z.number().int().nonnegative();
const preview = z.object({
  id: z.string(), reference: z.string(), procedure_type: z.string(), notes: z.string(),
  started_at: date, session_started_at: date, duration_minutes: count, notes_revision: count,
  status: z.enum(["active", "completed", "cancelled"]), message_count: count,
  messages: z.array(z.object({
    id: z.string(), attention_id: z.string(), body: z.string(), created_at: date,
    sender: z.enum(["citizen", "staff"]), state: z.enum(["sent", "pending", "confirmed"]),
    source: z.enum(["typed", "dictation", "frequent-phrase", "reviewed-sign", "demo"]),
  })).max(4),
});
const responseSchema = z.object({ snapshot: date, page: count.positive(), page_size: count.positive(), total: count, items: z.array(preview) });

interface PageRequest {
  page: number;
  pageSize: number;
  filters: HistoryFilters;
  reference?: string;
  anchor?: Date;
  snapshot?: string;
}

export interface HistoryPage {
  snapshot: string;
  page: number;
  total: number;
  items: HistoryPreview[];
}

function dateBounds(range: HistoryFilters["dateRange"], now: Date) {
  if (range === "all") return { p_from: null, p_until: null };
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const until = range === "today"
    ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    : new Date(now.getTime() + 1);
  start.setDate(start.getDate() - (range === "30days" ? 29 : range === "7days" ? 6 : 0));
  return { p_from: start.toISOString(), p_until: until.toISOString() };
}

export async function fetchHistoryPage({
  page, pageSize, filters, reference, anchor = new Date(), snapshot,
}: PageRequest): Promise<HistoryPage> {
  if (Array.from(filters.query.trim()).length > 500) throw new Error("Reduce la búsqueda a 500 caracteres.");
  const { data, error } = await createClient().rpc("attention_history_page", {
    p_page: page, p_page_size: pageSize, p_query: filters.query.trim(),
    p_status: filters.status === "all" ? null : filters.status,
    p_reference: reference ?? null, p_snapshot: snapshot ?? null, ...dateBounds(filters.dateRange, anchor),
  });
  const parsed = responseSchema.safeParse(data);
  if (error || !parsed.success) throw new Error("No se pudo cargar la página del historial. Reintenta la carga.");
  const rows = parsed.data;
  const expectedPage = Math.min(page, Math.max(1, Math.ceil(rows.total / pageSize)));
  if (rows.page_size !== pageSize || rows.page !== expectedPage ||
      rows.items.length !== Math.min(pageSize, rows.total - (rows.page - 1) * pageSize) ||
      new Set(rows.items.map((row) => row.reference)).size !== rows.items.length) throw new Error(STALE);
  const items = rows.items.map((row) => {
    if ((reference && row.reference !== reference) || (filters.status !== "all" && filters.status !== row.status) ||
        row.messages.length !== Math.min(row.message_count, 4) ||
        new Set(row.messages.map((message) => message.id)).size !== row.messages.length ||
        row.messages.some((message) => message.attention_id !== row.id)) throw new Error(STALE);
    return { ...toHistoryRecord(row, row.messages.map(toMessage)), messageCount: row.message_count };
  });
  return { page: rows.page, total: rows.total, items, snapshot: rows.snapshot };
}

async function findOne(reference: string | undefined, status: "active" | "all") {
  const page = await fetchHistoryPage({
    page: 1, pageSize: 1, filters: { query: "", dateRange: "all", status }, reference,
  });
  return page.items[0];
}

// Keep the raw session token (including PostgreSQL microseconds) through every transition.
export async function loadHistoryDetail(selected: HistoryPreview): Promise<HistoryRecord> {
  const db = createClient();
  const messages = selected.messageCount > selected.messages.length
    ? await readPages<MessageRow>((start, end) =>
      db.from("attention_messages").select(MESSAGE_COLUMNS, { count: "exact" })
        .eq("attention_id", selected.databaseId).order("created_at").order("id").range(start, end))
    : null;
  const fresh = await findOne(selected.id, "all");
  if (!fresh || fresh.databaseId !== selected.databaseId || fresh.status !== selected.status ||
      fresh.sessionStartedAt !== selected.sessionStartedAt) throw new Error(STALE);
  const { messageCount, ...record } = fresh;
  if (messages === null) {
    if (messageCount !== record.messages.length) throw new Error(STALE);
    return record;
  }
  if (messages.length !== messageCount || messages.some((row) => row.attention_id !== selected.databaseId) ||
      record.messages.some((message, i) => messages[messageCount - record.messages.length + i]?.id !== message.id)) {
    throw new Error(STALE);
  }
  return { ...record, messages: messages.map(toMessage) };
}

export async function loadCurrentAttention(preferredId?: string): Promise<HistoryRecord[]> {
  const preferred = preferredId ? await findOne(preferredId, "active") : undefined;
  const selected = preferred ?? await findOne(undefined, "active");
  if (!selected) return [];
  const { messageCount, ...record } = selected;
  if (messageCount === record.messages.length) return [record];
  return [await loadHistoryDetail(selected)];
}

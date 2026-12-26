import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/client";
import { useAttentionStore } from "../application/attention-store";
import { fetchHistoryPage, loadCurrentAttention, loadHistoryDetail } from "./history-rpc";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

const stamp = "2026-12-01T15:36:43.123456+00:00";
const messages = Array.from({ length: 7 }, (_, index) => ({
  id: String(index), attention_id: "db-A", sender: "staff", state: "sent", source: "typed",
  created_at: stamp, body: index === 0 ? "Seña 50%_Hoy" : String(index),
}));
const row = {
  id: "db-A", reference: "A", started_at: stamp, session_started_at: stamp, duration_minutes: 1,
  procedure_type: "Registro", notes: "Revisar", notes_revision: 3, status: "active",
  message_count: messages.length, messages: messages.slice(-4),
};
const filters = { query: "", dateRange: "all", status: "all" } as const;
const page = { page: 1, pageSize: 10, filters };
const rpc = vi.fn();
const db = {
  rpc, from: vi.fn(), select: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn(),
  update: vi.fn(), maybeSingle: vi.fn(),
};
function payload(item = row, size = 1) {
  return { data: { snapshot: stamp, page: 1, page_size: size, total: 1, items: [item] }, error: null };
}
const state = useAttentionStore.getState;

describe("paginated history RPC", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("NEXT_PUBLIC_SIGNALINK_HISTORY_RPC", "1");
    useAttentionStore.setState(useAttentionStore.getInitialState());
    for (const fn of [db.from, db.select, db.eq, db.order, db.update]) fn.mockReturnValue(db);
    db.range.mockImplementation(async (start: number) => ({
      data: messages.slice(start, start + 3), count: messages.length, error: null,
    }));
    vi.mocked(createClient).mockReturnValue(db as unknown as ReturnType<typeof createClient>);
    rpc.mockResolvedValue(payload());
  });
  afterEach(() => vi.unstubAllEnvs());

  it("passes literal search and local calendar boundaries, and respects a clamped page", async () => {
    const anchor = new Date(2026, 11, 31, 22);
    rpc.mockResolvedValue({ data: { snapshot: stamp, page: 2, page_size: 10, total: 11, items: [row] }, error: null });
    const result = await fetchHistoryPage({
      page: 9, pageSize: 10, anchor, filters: { query: "  Seña 50%_Hoy ", status: "active", dateRange: "today" },
    });
    expect(rpc).toHaveBeenCalledWith("attention_history_page", {
      p_page: 9, p_page_size: 10, p_query: "Seña 50%_Hoy", p_status: "active", p_reference: null, p_snapshot: null,
      p_from: new Date(2026, 11, 31).toISOString(), p_until: new Date(2027, 0, 1).toISOString(),
    });
    expect(result.page).toBe(2);
    expect(result.total).toBe(11);
    expect(result.items[0].messageCount).toBe(7);
    expect(result.items[0].messages).toHaveLength(4);
    expect(db.from).not.toHaveBeenCalled();
  });

  it("sends the exact PostgreSQL snapshot on later pages, including microseconds", async () => {
    rpc.mockResolvedValue({ data: { snapshot: stamp, page: 2, page_size: 10, total: 11, items: [row] }, error: null });
    const result = await fetchHistoryPage({ ...page, page: 2, snapshot: stamp });
    expect(rpc.mock.calls[0][1].p_snapshot).toBe(stamp);
    expect(result.snapshot).toBe(stamp);
  });

  it("fetches the selected conversation only, including messages outside the preview", async () => {
    rpc.mockResolvedValueOnce(payload(row, 10));
    const result = await fetchHistoryPage(page);
    const detail = await loadHistoryDetail(result.items[0]);
    expect(db.eq.mock.calls).toEqual([["attention_id", "db-A"], ["attention_id", "db-A"], ["attention_id", "db-A"]]);
    expect(detail.messages.map((m) => m.text)).toEqual(messages.map((m) => m.body));
    expect(detail.sessionStartedAt).toBe(stamp);
    expect(detail.notesRevision).toBe(3);
    expect(detail).not.toHaveProperty("messageCount");
  });

  it("keeps the preferred session and avoids message requests for a short conversation", async () => {
    rpc.mockResolvedValue(payload({ ...row, message_count: 1, messages: messages.slice(0, 1) }));
    await state().loadRecords("A");
    expect(rpc).toHaveBeenCalledWith("attention_history_page", expect.objectContaining({ p_reference: "A", p_status: "active" }));
    expect(state().messages[0].text).toBe("Seña 50%_Hoy");
    expect(db.from).not.toHaveBeenCalled();
  });

  it("falls back to the latest active case if a preferred case is no longer active", async () => {
    rpc.mockResolvedValueOnce({ data: { snapshot: stamp, page: 1, page_size: 1, total: 0, items: [] } });
    const current = await loadCurrentAttention("B");
    expect(current.map((r) => r.id)).toEqual(["A"]);
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_reference: null, p_status: "active" });
  });

  it("rejects a stale session and does not reopen it", async () => {
    const old = { ...row, status: "completed" };
    rpc.mockResolvedValueOnce(payload(old, 10)).mockResolvedValue(payload({ ...old, session_started_at: "2026-12-01T15:36:43.123457+00:00" }));
    const { items } = await fetchHistoryPage(page);
    expect(await state().reopenAttention("A", items[0])).toBe(false);
    expect(state().syncError).toContain("Actualiza");
    expect(db.update).not.toHaveBeenCalled();
  });

  it("reopens from a different page with the complete conversation and new session", async () => {
    const old = { ...row, status: "completed" };
    rpc.mockResolvedValueOnce(payload(old, 10)).mockResolvedValue(payload(old));
    db.maybeSingle.mockResolvedValue({ data: { session_started_at: "new", duration_minutes: 2 }, error: null });
    const { items } = await fetchHistoryPage(page);
    expect(await state().reopenAttention("A", items[0])).toBe(true);
    expect(state().messages).toHaveLength(7);
    expect(state().records[0]).toMatchObject({ id: "A", notesRevision: 3, sessionStartedAt: "new" });
    expect(state().isReady).toBe(true);
  });

  it("protects a pending edit during detail loading, before a reopen can start", async () => {
    await state().loadRecords();
    const old = { ...row, id: "db-B", reference: "B", status: "completed", message_count: 0, messages: [] };
    rpc.mockResolvedValueOnce(payload(old, 10)).mockResolvedValue(payload(old));
    const { items } = await fetchHistoryPage(page);
    const changing = state().reopenAttention("B", items[0]);
    state().setNotes("Observación sin guardar");
    expect(await changing).toBe(false);
    expect(state().activeRecordId).toBe("A");
    expect(state().notesDirty).toBe(true);
    expect(db.update).not.toHaveBeenCalled();
  });

  it("keeps a failed RPC and a malformed summary distinct from an empty history", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
    await expect(fetchHistoryPage(page)).rejects.toThrow("Reintenta");
    rpc.mockResolvedValueOnce(payload({ ...row, messages: [] }, 10));
    await expect(fetchHistoryPage(page)).rejects.toThrow("Actualiza");
    expect(db.from).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/client";
import { MOCK_HISTORY } from "@/features/procedure-history/mocks/history.mock";
import {
  addAttentionMessage, createAttentionRecord, finishAttentionRecord, readPages,
  reopenAttentionRecord, updateAttentionRecord,
} from "./attention-repository";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

const record = { ...MOCK_HISTORY[0]!, id: "A", databaseId: "db-a", notesRevision: 3 };
const completed = { ...record, status: "completed" as const };

function mockDb(data: unknown) {
  const query = {
    from: vi.fn(), update: vi.fn(), insert: vi.fn(), eq: vi.fn(), select: vi.fn(),
    single: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
  };
  for (const method of [query.from, query.update, query.insert, query.eq, query.select]) {
    method.mockImplementation(() => query);
  }
  vi.mocked(createClient).mockImplementation(() => query as unknown as ReturnType<typeof createClient>);
  return query;
}

describe("attention lifecycle", () => {
  it("matches the original session even after a close and reopen on another device", async () => {
    const db = mockDb(null);
    await expect(finishAttentionRecord(record)).rejects.toThrow("Actualiza el historial");
    expect(db.eq.mock.calls).toEqual([["reference", "A"], ["status", "active"], ["session_started_at", record.sessionStartedAt]]);
    expect(db.update.mock.calls).toEqual([[{ status: "completed" }]]);
    expect(db.from.mock.calls.length).toBe(1);
  });

  it("uses duration and timestamp returned by the database", async () => {
    mockDb({ duration_minutes: 19, session_started_at: record.sessionStartedAt });
    expect((await finishAttentionRecord(record)).durationMinutes).toBe(19);
  });

  it("reopens in one conditional write without sending a client time", async () => {
    const db = mockDb({ duration_minutes: 15, session_started_at: "new" });
    expect((await reopenAttentionRecord(completed)).sessionStartedAt).toBe("new");
    expect(db.from.mock.calls).toEqual([["attentions"]]);
    expect(db.update.mock.calls).toEqual([[{ status: "active" }]]);
    expect(db.eq.mock.calls).toEqual([["reference", "A"], ["status", "completed"], ["session_started_at", completed.sessionStartedAt]]);
    expect(db.maybeSingle.mock.calls.length).toBe(1);
  });

  it("does not confirm a zero-row reopen", async () => {
    mockDb(null);
    await expect(reopenAttentionRecord(completed)).rejects.toThrow("Actualiza el historial");
  });

  it("does not acknowledge a competing note or send note content in a filter", async () => {
    const db = mockDb(null);
    await expect(updateAttentionRecord(record, { notes: "mi texto" })).rejects.toThrow("Actualiza el historial");
    expect(db.eq).toHaveBeenCalledWith("notes_revision", 3);
    expect(JSON.stringify(db.eq.mock.calls)).not.toContain("mi texto");
  });

  it("recovers an acknowledged note only when the persisted value matches", async () => {
    const db = mockDb({ notes_revision: 4, notes: "nueva" });
    db.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(updateAttentionRecord(record, { notes: "nueva" })).resolves.toBe(4);
  });

  it("recovers a committed message after a lost acknowledgement", async () => {
    const db = mockDb({ id: "m", body: "hola", state: "sent", source: "typed", sender: "staff", created_at: record.startedAt });
    db.single.mockResolvedValue({ data: null, error: { code: "23505" } });
    const message = { text: "hola", sender: "staff", state: "sent", source: "typed" } as const;
    expect((await addAttentionMessage(record, message, "m")).id).toBe("m");
    expect(db.insert.mock.calls[0][0]).toMatchObject({ id: "m", attention_id: "db-a", session_started_at: record.sessionStartedAt });
    await expect(addAttentionMessage(record, { ...message, text: "otro" }, "m")).rejects.toThrow("Actualiza");
  });

  it("recovers a new attention only for the same operation", async () => {
    const db = mockDb({ id: "req", reference: "A", procedure_type: "Registro", status: "active" });
    db.single.mockResolvedValue({ data: null, error: { code: "23505" } });
    expect((await createAttentionRecord("Registro", "req")).id).toBe("A");
    expect(db.eq).toHaveBeenCalledWith("id", "req");
  });
});

describe("complete history", () => {
  it("follows a server limit smaller than the requested range", async () => {
    const data = Array.from({ length: 1203 }, (_, i) => ({ id: String(i) }));
    const fetch = vi.fn(async (start: number, end: number) => ({
      count: data.length, data: data.slice(start, Math.min(start + 200, end + 1)), error: null,
    }));
    expect(await readPages(fetch)).toEqual(data);
    expect(fetch).toHaveBeenCalledTimes(7);
  });
  it("fails visibly on a repeated page", async () => {
    await expect(readPages(async () => ({ count: 2, data: [{ id: "1" }], error: null }))).rejects.toThrow("Actualiza");
  });
  it("rejects a changed result count mid-read", async () => {
    await expect(readPages(async (start) => ({ count: 2 + start, data: [{ id: String(start) }], error: null }))).rejects.toThrow("Actualiza");
  });
  it("handles an empty account", async () => {
    expect(await readPages(async () => ({ count: 0, data: [], error: null }))).toEqual([]);
  });
});

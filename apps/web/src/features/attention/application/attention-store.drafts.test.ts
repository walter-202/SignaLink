import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addAttentionMessage, finishAttentionRecord, updateAttentionRecord,
} from "../infrastructure/attention-repository";
import { useAttentionStore } from "./attention-store";

vi.mock("../infrastructure/attention-repository", () => ({
  addAttentionMessage: vi.fn(),
  createAttentionRecord: vi.fn(),
  finishAttentionRecord: vi.fn(),
  listAttentionRecords: vi.fn(),
  reopenAttentionRecord: vi.fn(),
  updateAttentionRecord: vi.fn(),
}));

function gate() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  return { wait, release };
}

const state = useAttentionStore.getState;
const update = vi.mocked(updateAttentionRecord);
const finish = vi.mocked(finishAttentionRecord);

describe("attention drafts with delayed persistence", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAttentionStore.setState({
      ...useAttentionStore.getInitialState(),
      activeRecordId: "A",
      records: [{
        databaseId: "db-a", sessionStartedAt: "2026-01-01T12:00:00Z", notesRevision: 0,
        id: "A", status: "active", procedureType: "Registro ciudadano",
        startedAt: "2026-01-01T12:00:00Z", durationMinutes: 0, notes: "", messages: [],
      }],
      mode: "reply",
    });
    update.mockResolvedValue(1);
    finish.mockResolvedValue({ durationMinutes: 2, sessionStartedAt: "2026-01-01T12:00:00Z" });
    vi.mocked(addAttentionMessage).mockImplementation(async (_id, message) => ({
      ...message, id: "one", time: "12:01",
    }));
  });

  it.each(["reply", "review", "capturing"])("keeps the session open during %s", async (mode) => {
    if (mode === "reply") state().setDraft("Pendiente");
    else useAttentionStore.setState({ captureStatus: mode === "review" ? "reviewing" : "capturing" });
    await state().finishAttention();
    expect(finish).not.toHaveBeenCalled();
    expect(state().syncError).toContain("antes de finalizar");
    expect(state().records[0]?.status).toBe("active");
  });

  it("keeps a subsequent reply and stays in reply mode", async () => {
    state().setDraft("Primera");
    const sending = state().sendReply();
    state().setDraft("Segunda");
    await sending;
    expect(state().draft).toBe("Segunda");
    expect(state().mode).toBe("reply");
    expect(state().messages.map((m) => m.text)).toEqual(["Primera"]);
  });

  it("preserves a new edit even if its final text equals the submitted text", async () => {
    state().setDraft("Sí");
    const sending = state().sendReply();
    state().setDraft("");
    state().setDraft("Sí");
    await sending;
    expect(state().draft).toBe("Sí");
  });

  it("saves notes blurred during a reply and still clears the unchanged reply", async () => {
    state().setDraft("Sí");
    const sending = state().sendReply();
    state().setNotes("Turno 8");
    await Promise.all([sending, state().saveNotes()]);
    expect(update.mock.calls.map(([record, fields]) => [record.id, fields])).toEqual([["A", { notes: "Turno 8" }]]);
    expect(state().notesDirty).toBe(false);
    expect(state().draft).toBe("");
  });

  it("serializes overlapping edits, waits for the last note before finishing", async () => {
    const first = gate();
    const last = gate();
    update.mockImplementationOnce(async () => { await first.wait; return 1; }).mockImplementationOnce(() => {
      return last.wait.then(() => 2);
    });
    state().setNotes("A");
    const saving = state().saveNotes();
    await Promise.resolve();
    state().setNotes("B");
    const again = state().saveNotes();
    const closing = state().finishAttention();
    expect(update.mock.calls.map(([record, fields]) => [record.id, fields])).toEqual([["A", { notes: "A" }]]);
    first.release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(update.mock.calls.length).toBe(2);
    expect(state().notesDirty).toBe(true);
    expect(finish.mock.calls).toEqual([]);
    last.release();
    await Promise.all([saving, again, closing]);
    expect(update.mock.calls.map(([record, fields]) => [record.id, fields])).toEqual([["A", { notes: "A" }], ["A", { notes: "B" }]]);
    expect(state().notesDirty).toBe(false);
    expect(state().records[0].status).toBe("completed");
  });

  it("keeps failed notes editable, blocks completion and retries successfully", async () => {
    update.mockRejectedValueOnce(new Error("offline"));
    state().setNotes("Pendiente");
    await state().finishAttention();
    expect(finish.mock.calls).toEqual([]);
    expect(state().notesDirty).toBe(true);
    expect(state().notes).toBe("Pendiente");
    expect(Boolean(state().notesError)).toBe(true);
    await state().finishAttention();
    expect(state().notesDirty).toBe(false);
    expect(state().notesError).toBe(null);
    expect(finish.mock.calls[0]?.[0].id).toBe("A");
  });

  it("never writes overlong notes or completes while they need correction", async () => {
    state().setNotes("ok");
    state().setNotes("x".repeat(301));
    await state().saveNotes();
    await state().finishAttention();
    expect(update.mock.calls.map(([record, fields]) => [record.id, fields])).toEqual([]);
    expect(finish.mock.calls).toEqual([]);
    expect(state().notesDirty).toBe(true);
  });

  it("shows only persisted notes in history until a successful write", async () => {
    update.mockRejectedValueOnce(new Error("offline"));
    state().setNotes("Por confirmar");
    expect(state().records[0].notes).toBe("");
    await state().saveNotes();
    expect(state().notes).toBe("Por confirmar");
    expect(state().records[0].notes).toBe("");
    await state().saveNotes();
    expect(state().records[0].notes).toBe("Por confirmar");
    expect(state().records[0].notesRevision).toBe(1);
  });

  it("keeps one operation ID on uncertain delivery but changes it for a new send", async () => {
    const post = vi.mocked(addAttentionMessage);
    post.mockRejectedValueOnce(new Error("lost confirmation"));
    state().setDraft("Hola");
    expect(await state().sendReply()).toBe(false);
    expect(await state().sendReply()).toBe(true);
    state().setDraft("Hola");
    await state().sendReply();
    const keys = post.mock.calls.map((call) => call[2]);
    expect(keys[0]).toBeTruthy();
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
  });

  it("does not close or switch during dictation", async () => {
    state().setDictating(true);
    await state().finishAttention();
    expect(finish).not.toHaveBeenCalled();
    expect(state().syncError).toContain("dictado");
    state().setDictating(false);
    await state().finishAttention();
    expect(finish).toHaveBeenCalledOnce();
  });

  it("discards unsaved edits only on explicit request", async () => {
    state().setNotes("Nota local");
    state().discardNoteEdit();
    expect(state().notes).toBe("");
    expect(state().notesDirty).toBe(false);
  });
});

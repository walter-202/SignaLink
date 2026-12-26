import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryRecord } from "@/features/procedure-history/domain/types";
import { listAttentionRecords, reopenAttentionRecord } from "../infrastructure/attention-repository";
import { useAttentionStore } from "./attention-store";

vi.mock("../infrastructure/attention-repository", () => ({
  addAttentionMessage: vi.fn(),
  createAttentionRecord: vi.fn(),
  finishAttentionRecord: vi.fn(),
  listAttentionRecords: vi.fn(),
  reopenAttentionRecord: vi.fn(),
  updateAttentionRecord: vi.fn(),
}));

const active: HistoryRecord = {
  databaseId: "db-a", sessionStartedAt: "2026-01-01T12:00:00Z", notesRevision: 0,
  id: "A", status: "active", procedureType: "Registro ciudadano",
  startedAt: "2026-01-01T12:00:00Z", durationMinutes: 1, notes: "Nota A", messages: [],
};
const completed: HistoryRecord = { ...active, id: "B", status: "completed", notes: "Nota B" };
const second: HistoryRecord = { ...active, id: "C", notes: "Nota C" };
const state = useAttentionStore.getState;
const reopen = vi.mocked(reopenAttentionRecord);
const refresh = vi.mocked(listAttentionRecords);

describe("switching attention from history", () => {
  // This suite exercises the complete-history adapter. history-rpc.test.ts covers paged mode.
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SIGNALINK_HISTORY_RPC", "0");
    vi.resetAllMocks();
    useAttentionStore.setState({
      ...useAttentionStore.getInitialState(),
      isReady: true, activeRecordId: "A", notes: active.notes, records: [active, completed, second],
    });
    reopen.mockResolvedValue({ sessionStartedAt: "2026-01-02T12:00:00Z", durationMinutes: 1 });
    refresh.mockResolvedValue([second, active, completed]);
  });

  it("keeps an unsent reply with the original attention", async () => {
    state().setDraft("Respuesta para A");
    const opened = await state().reopenAttention("B");
    expect(state().activeRecordId).toBe("A");
    expect(state().draft).toBe("Respuesta para A");
    expect(reopen.mock.calls).toEqual([]);
    expect(opened).toBe(false);
  });

  it("keeps a transcription under review when switching or refreshing", async () => {
    useAttentionStore.setState({ captureStatus: "reviewing", captureText: "HOLA" });
    await state().reopenAttention("B");
    await state().loadRecords();
    expect(state().captureText).toBe("HOLA");
    expect(refresh.mock.calls).toEqual([]);
    expect(reopen.mock.calls).toEqual([]);
  });

  it("preserves pending notes and offers a return to the current attention", async () => {
    state().setNotes("Falta confirmar la fecha");
    await state().reopenAttention("B");
    expect(state().notesDirty).toBe(true);
    expect(state().notes).toBe("Falta confirmar la fecha");
    expect(await state().reopenAttention("A")).toBe(true);
    expect(reopen.mock.calls).toEqual([]);
  });

  it("rejects navigation if the store is busy or the requested case is unavailable", async () => {
    useAttentionStore.setState({ isSaving: true });
    expect(await state().reopenAttention("B")).toBe(false);
    useAttentionStore.setState({ isSaving: false });
    expect(await state().reopenAttention("missing")).toBe(false);
    expect(reopen.mock.calls).toEqual([]);
  });

  it("resumes an active attention without restarting its session timer", async () => {
    const opened = await state().reopenAttention("C");
    expect(state().activeRecordId).toBe("C");
    expect(state().notes).toBe("Nota C");
    expect(reopen.mock.calls).toEqual([]);
    expect(opened).toBe(true);
  });

  it("keeps local changes while a successful reopen is in flight", async () => {
    const opening = state().reopenAttention("B");
    state().setDraft("Nueva respuesta para A");
    expect(await opening).toBe(false);
    expect(state().activeRecordId).toBe("A");
    expect(state().draft).toBe("Nueva respuesta para A");
    expect(state().records[1].status).toBe("active");
    state().setDraft("");
    expect(await state().reopenAttention("B")).toBe(true);
    expect(reopen.mock.calls).toEqual([[completed]]);
    expect(state().records[1].sessionStartedAt).toBe("2026-01-02T12:00:00Z");
  });

  it("keeps the selected active case even when it is not the first one after refresh", async () => {
    await state().loadRecords();
    expect(state().activeRecordId).toBe("A");
  });

  it("drops a late refresh result rather than copying unsent text across cases", async () => {
    const loading = state().loadRecords();
    state().setDraft("Solo para A");
    await loading;
    expect(state().activeRecordId).toBe("A");
    expect(state().draft).toBe("Solo para A");
    expect(state().isLoading).toBe(false);
  });

  it("only confirms reopening after persistence succeeds", async () => {
    reopen.mockRejectedValueOnce(new Error("Falló la reapertura"));
    expect(await state().reopenAttention("B")).toBe(false);
    expect(state().activeRecordId).toBe("A");
    expect(state().syncError).toBe("Falló la reapertura");
    expect(await state().reopenAttention("B")).toBe(true);
    expect(state().activeRecordId).toBe("B");
    expect(state().notes).toBe("Nota B");
    expect(state().isSaving).toBe(false);
  });

  it("restores a selected attention only when returned as active", async () => {
    useAttentionStore.setState({ activeRecordId: "", records: [] });
    await state().loadRecords("A");
    expect(state().activeRecordId).toBe("A");
    useAttentionStore.setState({ activeRecordId: "", records: [] });
    await state().loadRecords("B");
    expect(state().activeRecordId).toBe("C");
    expect(state().syncError).toContain("Comprueba la referencia");
  });
});

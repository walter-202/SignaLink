"use client";

import { onSaved, transition, type Guide, type GuideAction } from "./turn-guide";
import { create } from "zustand";
import { historyRpcEnabled, loadCurrentAttention, loadHistoryDetail } from "../infrastructure/history-rpc";
import type { ConversationMessage, HistoryPreview, HistoryRecord } from "@/features/procedure-history/domain/types";
import {
  addAttentionMessage,
  createAttentionRecord,
  finishAttentionRecord,
  listAttentionRecords,
  reopenAttentionRecord,
  updateAttentionRecord,
} from "../infrastructure/attention-repository";
import { procedureNotesSchema, replyTextSchema } from "./validation";
import { appendRecognizedLabel, isCharacterLabel } from "./sign-transcript";

export type CaptureStatus = "idle" | "capturing" | "processing" | "reviewing" | "confirmed";
export type ConversationMode = "capture" | "reply";

interface AttentionState {
  presentableId: string | null;
  guide: Guide | null;
  guideAction: (action: GuideAction) => void;
  records: HistoryRecord[];
  activeRecordId: string;
  procedureType: string;
  captureStatus: CaptureStatus;
  captureText: string;
  captureScore: number | null;
  /** Percentage (0–100), independent of the model sequence length. */
  captureProgress: number;
  continuousCapture: boolean;
  lastCaptureWasCharacter: boolean;
  draft: string;
  draftRevision: number;
  replyId: string | null;
  captureId: string | null;
  creationId: string | null;
  dictating: boolean;
  setDictating: (value: boolean) => void;
  discardNoteEdit: () => void;
  draftError: string | null;
  notes: string;
  notesError: string | null;
  notesDirty: boolean;
  mode: ConversationMode;
  messages: ConversationMessage[];
  isReady: boolean;
  isLoading: boolean;
  isSaving: boolean;
  syncError: string | null;
  loadRecords: (preferredId?: string) => Promise<void>;
  clearSyncError: () => void;
  startContinuousCapture: () => void;
  appendModelCapture: (label: string, score: number) => void;
  resumeContinuousCapture: () => void;
  stopContinuousCapture: () => void;
  setCaptureProgress: (progress: number) => void;
  setCaptureProcessing: () => void;
  cancelCapture: () => void;
  confirmCapture: () => Promise<void>;
  setCaptureText: (value: string) => void;
  clearCapture: () => void;
  setDraft: (value: string) => void;
  sendReply: (source?: Exclude<ConversationMessage["source"], "demo">) => Promise<boolean>;
  setNotes: (value: string) => void;
  saveNotes: () => Promise<void>;
  setMode: (mode: ConversationMode) => void;
  setProcedureType: (procedureType: string) => Promise<void>;
  finishAttention: () => Promise<void>;
  startNewAttention: () => Promise<void>;
  reopenAttention: (recordId: string, preview?: HistoryPreview) => Promise<boolean>;
}

function replaceRecord(
  records: HistoryRecord[],
  recordId: string,
  transform: (record: HistoryRecord) => HistoryRecord,
): HistoryRecord[] {
  return records.map((record) => record.id === recordId ? transform(record) : record);
}

function createMessage(
  sender: ConversationMessage["sender"],
  text: string,
  source: ConversationMessage["source"],
): Pick<ConversationMessage, "sender" | "text" | "source" | "state"> {
  return {
    sender,
    text,
    source,
    state: sender === "citizen" ? "confirmed" : "sent",
  };
}

function getRecord(state: AttentionState): HistoryRecord | undefined {
  return state.records.find((record) => record.id === state.activeRecordId);
}

function currentSession(state:AttentionState,record:HistoryRecord){
 const active=getRecord(state);
 return active?.status==="active" && active.databaseId===record.databaseId && active.sessionStartedAt===record.sessionStartedAt;
}

export function pendingConversation(state: AttentionState): string | null {
  if (state.dictating) return "Detén el dictado y revisa la respuesta antes de finalizar.";
  if (state.continuousCapture || state.captureStatus === "capturing" || state.captureStatus === "processing")
    return "Detén la captura y revisa la propuesta antes de finalizar.";
  if (state.captureStatus === "reviewing") return "Confirma o descarta la propuesta antes de finalizar.";
  if (state.draft.trim()) return "Envía o borra la respuesta pendiente antes de finalizar.";
  if (state.guide && (state.guide.phase !== "done" || state.messages.at(-1)?.id !== state.guide.responseId))
    return "Falta confirmar la comprensión de la última respuesta. Continúa la guía o sal de ella sin confirmar.";
  return null;
}

export function hasPendingAttentionWork(state: AttentionState): boolean {
  return getRecord(state)?.status === "active" && (state.notesDirty || !!pendingConversation(state));
}

const pendingWorkNotice = "Hay trabajo pendiente en la atención actual. Vuelve a ella para guardar o revisar los cambios.";

// A blur must not be dropped while another action (e.g. sending a reply) is pending.
// Keep a single serial writer per attention, independent of the other actions' lock.
const noteWrites = new Map<string, Promise<void>>();

export const useAttentionStore = create<AttentionState>((set, get) => ({
  guide: null,
  guideAction: (action) => set((state) => {
    if (state.isSaving || state.isLoading || getRecord(state)?.status !== "active" ||
        state.continuousCapture || state.dictating ||
        ["reviewing", "capturing", "processing"].includes(state.captureStatus)) return state;
    if (action.type === "start" && (state.draft.trim() || state.notesDirty)) return state;
    const guide = transition(state.guide, action, state.messages.at(-1));
    return guide === state.guide ? state : { guide };
  }),
  records: [],
  activeRecordId: "",
  procedureType: "Orientación general",
  captureStatus: "idle",
  captureText: "",
  captureScore: null,
  captureProgress: 0,
  continuousCapture: false,
  lastCaptureWasCharacter: false,
  draft: "",
  draftRevision: 0,
  replyId: null,
  captureId: null,
  creationId: null,
  dictating: false,
  setDictating: (dictating) => set({ dictating }),
  draftError: null,
  notes: "",
  notesError: null,
  notesDirty: false,
  mode: "capture",
  presentableId: null,
  messages: [],
  isReady: false,
  isLoading: false,
  isSaving: false,
  syncError: null,

  loadRecords: async (preferredId) => {
    const before = get();
    if (before.isLoading || before.isSaving) return;
    if (hasPendingAttentionWork(before)) {
      set({ syncError: pendingWorkNotice });
      return;
    }
    set({ isLoading: true, syncError: null });
    try {
      const preferred = before.activeRecordId || preferredId;
      const records = historyRpcEnabled() ? await loadCurrentAttention(preferred) : await listAttentionRecords();
      const latest = get();
      // A slow refresh must not undo an edit, saved message or change of selection.
      if (hasPendingAttentionWork(latest) || latest.records !== before.records || latest.isSaving) {
        set({ isLoading: false });
        return;
      }
      const activeRecord = records.find((record) => record.id === preferred && record.status === "active")
        ?? records.find((record) => record.status === "active")
        ?? records[0];
      set({
        records,
        guide: null,
        activeRecordId: activeRecord?.id ?? "",
        creationId: null,
        syncError: preferred && activeRecord && activeRecord.id !== preferred
          ? "La atención anterior ya no está activa. Comprueba la referencia antes de continuar."
          : null,
        procedureType: activeRecord?.procedureType ?? "Orientación general",
        notes: activeRecord?.notes ?? "",
        notesError: null,
        draft: "",
        replyId: null,
        captureId: null,
        draftError: null,
        mode: "capture",
        notesDirty: false,
        presentableId: null,
        messages: activeRecord?.messages ?? [],
        continuousCapture: false,
        lastCaptureWasCharacter: false,
        captureStatus: "idle",
        captureText: "",
        captureScore: null,
        captureProgress: 0,
        isReady: true,
        isLoading: false,
      });
    } catch (error) {
      set({
        isReady: true,
        isLoading: false,
        syncError: error instanceof Error ? error.message : "No se pudieron cargar las atenciones.",
      });
    }
  },

  clearSyncError: () => set({ syncError: null }),

  startContinuousCapture: () => {
    if (getRecord(get())?.status !== "active" || get().isSaving || get().captureStatus === "reviewing") return;
    set({
      continuousCapture: true,
      captureId: null,
      lastCaptureWasCharacter: false,
      captureStatus: "capturing",
      captureText: "",
      captureScore: null,
      captureProgress: 0,
      mode: "capture",
    });
  },

  appendModelCapture: (label, score) => {
    const state = get();
    if (!state.continuousCapture || getRecord(state)?.status !== "active") return;
    set({
      captureText: appendRecognizedLabel(state.captureText, label, state.lastCaptureWasCharacter).slice(0, 500),
      lastCaptureWasCharacter: isCharacterLabel(label),
      captureScore: score,
      captureStatus: "capturing",
      captureProgress: 0,
    });
  },

  resumeContinuousCapture: () => {
    if (!get().continuousCapture) return;
    set({ captureStatus: "capturing", captureProgress: 0 });
  },

  stopContinuousCapture: () => {
    const state = get();
    if (!state.continuousCapture) return;
    set({
      continuousCapture: false,
      captureStatus: state.captureText.trim() ? "reviewing" : "idle",
      captureProgress: 0,
    });
  },

  setCaptureProgress: (captureProgress) => {
    set({ captureProgress: Number.isFinite(captureProgress) ? Math.min(100, Math.max(0, Math.floor(captureProgress))) : 0 });
  },

  setCaptureProcessing: () => {
    if (get().captureStatus === "capturing") set({ captureStatus: "processing" });
  },

  cancelCapture: () => {
    set({
      continuousCapture: false,
      lastCaptureWasCharacter: false,
      captureStatus: "idle",
      captureText: "",
      captureScore: null,
      captureProgress: 0,
    });
  },

  confirmCapture: async () => {
    const state = get();
    const record = getRecord(state);
    if (state.captureStatus !== "reviewing" || !state.captureText.trim() || record?.status !== "active" || state.isSaving) return;
    const requestId = state.captureId ?? crypto.randomUUID();
    set({ captureId: requestId });
    set({ isSaving: true, syncError: null });
    try {
      const message = await addAttentionMessage(
        record,
        createMessage("citizen", state.captureText.trim(), "reviewed-sign"),
        requestId,
      );
      if(!currentSession(get(), record))return;
      const messages = [...get().messages, message];
      set((current) => ({
        messages,
        presentableId: null,
        guide: onSaved(current.guide, message),
        captureStatus: "confirmed",
        captureId: null,
        continuousCapture: false,
        lastCaptureWasCharacter: false,
        syncError: null,
        records: replaceRecord(current.records, record.id, (currentRecord) => ({ ...currentRecord, messages })),
      }));
    } catch (error) {
      if(currentSession(get(),record)) set({ syncError: error instanceof Error ? error.message : "No se pudo guardar el mensaje." });
    } finally {
      if(currentSession(get(),record))set({ isSaving: false });
    }
  },

  setCaptureText: (captureText) => set({
    captureText,
    captureId: null,
    captureScore: null,
    lastCaptureWasCharacter: false,
  }),

  clearCapture: () => set({
    continuousCapture: false,
    lastCaptureWasCharacter: false,
    captureStatus: "idle",
    captureText: "",
    captureScore: null,
    captureProgress: 0,
  }),
  setDraft: (draft) => set((state) => ({
    draft, replyId: null, draftRevision: state.draftRevision + 1, draftError: null,
  })),

  sendReply: async (source = "typed") => {
    const state = get();
    const activeRecord = getRecord(state);
    if (activeRecord?.status !== "active" || state.isSaving || state.dictating) return false;
    const result = replyTextSchema.safeParse(state.draft);
    if (!result.success) {
      set({ draftError: result.error.issues[0]?.message ?? "Revisa el texto antes de continuar." });
      return false;
    }

    const requestId = state.replyId ?? crypto.randomUUID();
    set({ isSaving: true, syncError: null, replyId: requestId });
    try {
      const message = await addAttentionMessage(
        activeRecord,
        createMessage("staff", result.data, source),
        requestId,
      );
      if(!currentSession(get(),activeRecord))return false;
      set((current) => {
        const unchanged = current.draftRevision === state.draftRevision;
        return {
          ...(unchanged ? { replyId: null, draft: "", draftError: null, mode: "capture" as const } : {}),
          presentableId: unchanged ? message.id : null,
          messages: [...current.messages, message], syncError: null,
          guide: unchanged ? onSaved(current.guide, message) : current.guide,
          records: replaceRecord(current.records, activeRecord.id, (record) => ({
            ...record, messages: [...record.messages, message],
          })),
        };
      });
      return true;
    } catch (error) {
      if(currentSession(get(),activeRecord)) set({ syncError: error instanceof Error ? error.message : "No se pudo guardar la respuesta." });
      return false;
    } finally {
      if(currentSession(get(),activeRecord)) set({ isSaving: false });
    }
  },

  setNotes: (notes) => {
    const result = procedureNotesSchema.safeParse(notes);
    if (!result.success) {
      set({ notes, notesDirty: true, notesError: result.error.issues[0]?.message ?? "Revisa las observaciones." });
      return;
    }
    set({ notes, notesError: null, notesDirty: true });
  },

  discardNoteEdit: () => {
    const record = getRecord(get());
    if (!record || noteWrites.has(record.id)) return;
    set({ notes: record.notes, notesDirty: false, notesError: null });
  },

  saveNotes: async () => {
    const record = getRecord(get());
    if (record?.status !== "active" || !get().notesDirty) return;
    const id = record.id;
    const pending = noteWrites.get(id);
    if (pending) return pending;

    const write = Promise.resolve().then(async () => {
      try {
        while (get().activeRecordId === id && get().notesDirty) {
          const { notes } = get();
          if (!procedureNotesSchema.safeParse(notes).success) return;
          const latest = getRecord(get());
          if (!latest || latest.status !== "active" || latest.sessionStartedAt !== record.sessionStartedAt) return;
          const notesRevision = await updateAttentionRecord(latest, { notes });
          set((state) => ({
            records: replaceRecord(state.records, id, (item) => ({ ...item, notes, notesRevision })),
          }));
          // If the user edited again during the write, persist the new text next.
          if (get().activeRecordId === id && get().notes === notes) {
            set({ notesDirty: false, notesError: null });
          }
        }
      } catch (error) {
        if (get().activeRecordId === id) {
          const reason = error instanceof Error && error.message.includes("Actualiza el historial")
            ? "Cambió la atención. Copia tu nota, descarta el cambio local y actualiza el historial."
            : "No se guardaron las observaciones. Vuelve a salir del campo para reintentar.";
          set({ notesError: reason });
        }
      } finally {
        noteWrites.delete(id);
      }
    });
    noteWrites.set(id, write);
    return write;
  },

  setMode: (mode) => set({ mode }),

  setProcedureType: async (procedureType) => {
    const state = get();
    const record = getRecord(state);
    if (!record || record.status !== "active" || state.isSaving) return;
    const previousType = state.procedureType;
    set({ procedureType, isSaving: true, syncError: null });
    set((current) => ({
      records: replaceRecord(current.records, record.id, (item) => ({ ...item, procedureType })),
    }));
    try {
      await updateAttentionRecord(record, { procedureType });
    } catch (error) {
      set((current) => ({
        procedureType: current.activeRecordId === record.id ? previousType : current.procedureType,
        records: replaceRecord(current.records, record.id, (item) => ({ ...item, procedureType: previousType })),
        syncError: error instanceof Error ? error.message : "No se pudo guardar el tipo de trámite.",
      }));
    } finally {
      set({ isSaving: false });
    }
  },

  finishAttention: async () => {
    const state = get();
    const record = getRecord(state);
    if (!record || record.status !== "active" || state.isSaving) return;
    set({ isSaving: true, syncError: null });
    try {
      await get().saveNotes();
      if (get().activeRecordId !== record.id || get().notesDirty) {
        set({ syncError: "No se finalizó la atención. Revisa y guarda las observaciones pendientes." });
        return;
      }
      const pending = pendingConversation(get());
      if (pending) {
        set({ syncError: pending });
        return;
      }
      const { durationMinutes } = await finishAttentionRecord(record);
      set((current) => ({
        guide: null,
        records: replaceRecord(current.records, record.id, (item) => ({ ...item, status: "completed", durationMinutes })),
        continuousCapture: false,
        lastCaptureWasCharacter: false,
        captureStatus: "idle",
        captureText: "",
        captureScore: null,
        captureProgress: 0,
        syncError: null,
      }));
    } catch (error) {
      set({ syncError: error instanceof Error ? error.message : "No se pudo finalizar la atención." });
    } finally {
      set({ isSaving: false });
    }
  },

  startNewAttention: async () => {
    if (get().isSaving || get().isLoading || getRecord(get())?.status === "active") return;
    const requestId = get().creationId ?? crypto.randomUUID();
    set({ isSaving: true, syncError: null, creationId: requestId });
    try {
      const record = await createAttentionRecord("Orientación general", requestId);
      set((current) => ({
        records: historyRpcEnabled() ? [record] : [record, ...current.records.filter((item) => item.id !== record.id)],
        creationId: null,
        guide: null,
        activeRecordId: record.id,
        procedureType: record.procedureType,
        continuousCapture: false,
        lastCaptureWasCharacter: false,
        captureStatus: "idle",
        captureText: "",
        captureScore: null,
        captureProgress: 0,
        draft: "",
        replyId: null,
        captureId: null,
        draftError: null,
        notes: "",
        notesError: null,
        notesDirty: false,
        presentableId: null,
        messages: [],
        mode: "capture",
        syncError: null,
      }));
    } catch (error) {
      set({ syncError: error instanceof Error ? error.message : "No se pudo iniciar una atención." });
    } finally {
      set({ isSaving: false });
    }
  },

  reopenAttention: async (recordId, preview) => {
    const before = get();
    const remote = historyRpcEnabled() ? preview : undefined;
    const target = remote ?? before.records.find((item) => item.id === recordId);
    if (before.isSaving || before.isLoading || !target || target.id !== recordId || target.status === "cancelled") return false;
    const sameActive = target.status === "active" && before.activeRecordId === recordId;
    if (sameActive && (!remote || hasPendingAttentionWork(before))) return true;
    if (hasPendingAttentionWork(before)) {
      set({ syncError: pendingWorkNotice });
      return false;
    }
    set({ isSaving: true, syncError: null });
    try {
      const record = remote ? await loadHistoryDetail(remote) : target;
      if (hasPendingAttentionWork(get()) || get().activeRecordId !== before.activeRecordId) {
        set({ syncError: pendingWorkNotice });
        return false;
      }
      const session = record.status === "completed"
        ? await reopenAttentionRecord(record)
        : { sessionStartedAt: record.sessionStartedAt, durationMinutes: record.durationMinutes };
      // The user may have returned to the previous conversation while the request ran.
      if (hasPendingAttentionWork(get()) || get().activeRecordId !== before.activeRecordId) {
        set((state) => ({
          records: replaceRecord(state.records, recordId, (item) => ({ ...item, ...session, status: "active" })),
          syncError: "Se reabrió la atención, pero conservamos tu trabajo en la anterior. Puedes continuar desde el historial.",
        }));
        return false;
      }
      set((state) => ({
        records: remote ? [{ ...record, ...session, status: "active" }]
          : replaceRecord(state.records, recordId, (item) => ({ ...item, ...session, status: "active" })),
        isReady: true,
        guide: null,
        activeRecordId: recordId,
        procedureType: record.procedureType,
        presentableId: null,
        messages: record.messages,
        notes: record.notes,
        notesDirty: false,
        notesError: null,
        mode: "capture",
        continuousCapture: false,
        lastCaptureWasCharacter: false,
        captureStatus: "idle",
        captureText: "",
        captureScore: null,
        captureProgress: 0,
        draft: "",
        replyId: null,
        captureId: null,
        draftError: null,
        syncError: null,
      }));
      return true;
    } catch (error) {
      set({ syncError: error instanceof Error ? error.message : "No se pudo reabrir la atención." });
      return false;
    } finally {
      set({ isSaving: false });
    }
  },
}));

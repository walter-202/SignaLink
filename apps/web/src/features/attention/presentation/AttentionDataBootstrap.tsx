"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { historyRpcEnabled } from "../infrastructure/history-rpc";
import { hasPendingAttentionWork, useAttentionStore } from "../application/attention-store";

const selectionKey = "signalink.active-reference";

export function AttentionDataBootstrap({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const historyOnly = (pathname !== "/atender" && !pathname.startsWith("/historial")) || historyRpcEnabled() && (pathname === "/historial" || pathname.startsWith("/historial/"));
  const loadRecords = useAttentionStore((state) => state.loadRecords);
  const activeId = useAttentionStore((state) => state.activeRecordId);
  const active = useAttentionStore((state) =>
    state.records.some((row) => row.id === state.activeRecordId && row.status === "active"));
  const ready = useAttentionStore((state) => state.isReady);
  const pending = useAttentionStore((state) => state.isSaving || hasPendingAttentionWork(state));

  useEffect(() => {
    const current = useAttentionStore.getState();
    if (historyOnly || (historyRpcEnabled() && current.isReady && current.records.length > 0)) return;
    let preferred: string | undefined;
    try {
      preferred = sessionStorage.getItem(selectionKey) ?? undefined;
    } catch {
      // Private mode may disable session storage.
    }
    void loadRecords(preferred);
  }, [loadRecords, historyOnly]);

  useEffect(() => {
    if (!ready) return;
    try {
      if (active) sessionStorage.setItem(selectionKey, activeId);
      else sessionStorage.removeItem(selectionKey);
    } catch {
      // The selection remains available in memory.
    }
  }, [activeId, active, ready]);

  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);

  return children;
}

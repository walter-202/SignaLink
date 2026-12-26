"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { History } from "lucide-react";
import { hasPendingAttentionWork, useAttentionStore } from "@/features/attention/application/attention-store";
import { filterHistory, type HistoryFilters as HistoryFiltersType } from "../application/filter-history";
import { fetchHistoryPage, historyRpcEnabled, type HistoryPage } from "@/features/attention/infrastructure/history-rpc";
import type { HistoryRecord } from "../domain/types";
import { nextHistoryWindow, type HistoryWindow } from "../application/history-window";
import { HistoryDetailPanel } from "./components/HistoryDetailPanel";
import { HistoryFilters } from "./components/HistoryFilters";
import { HistoryTable } from "./components/HistoryTable";

const PAGE_SIZE = 10;

type PageState = { request: object } & ({ data: HistoryPage; error?: never } | { data?: never; error: string });

function useServerPage(filters: HistoryFiltersType, page: number, dayAnchor: Date, records: HistoryRecord[],
  setPage: (value: number) => void) {
  const [result, setResult] = useState<PageState>();
  const [attempt, setAttempt] = useState(0);
  const windowRef = useRef<{ key: object; value: HistoryWindow; anchor: Date } | null>(null);
  const [notice, setNotice] = useState(false);
  const key = useMemo(() => ({ filters, dayAnchor, records, attempt }), [filters, dayAnchor, records, attempt]);
  const request = useMemo(() => ({ key, page }), [key, page]);
  useEffect(() => {
    if (!historyRpcEnabled()) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const previous = windowRef.current?.key === request.key ? windowRef.current : null;
      const anchor = previous?.anchor ?? new Date();
      void fetchHistoryPage({
        filters: request.key.filters, page: request.page, pageSize: PAGE_SIZE,
        anchor, snapshot: previous?.value.snapshot,
      })
        .then((data) => {
          if (cancelled) return;
          const value = nextHistoryWindow(previous?.value, data);
          if (!value) {
            // An edit or close changed membership. Never display a shifted page.
            setNotice(true);
            setPage(1);
            setAttempt((n) => n + 1);
            return;
          }
          windowRef.current = { key: request.key, value, anchor };
          setResult({ request, data });
        })
        .catch((cause: unknown) => {
          if (!cancelled) setResult({ request, error: cause instanceof Error ? cause.message : "No se pudo cargar el historial." });
        });
    }, request.key.filters.query.trim() ? 250 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [request, setPage]);
  return {
    result: result?.request === request ? result : undefined,
    notice, dismiss: () => setNotice(false),
    retry: () => { setNotice(false); setPage(1); setAttempt((value) => value + 1); },
  };
}

export function HistoryWorkspace() {
  const router = useRouter();
  const records = useAttentionStore((state) => state.records);
  const isReady = useAttentionStore((state) => state.isReady);
  const busy = useAttentionStore((state) => state.isLoading || state.isSaving);
  const pendingWork = useAttentionStore(hasPendingAttentionWork);
  const syncError = useAttentionStore((state) => state.syncError);
  const clearSyncError = useAttentionStore((state) => state.clearSyncError);
  const loadRecords = useAttentionStore((state) => state.loadRecords);
  const reopenAttention = useAttentionStore((state) => state.reopenAttention);
  const [filters, setFilters] = useState<HistoryFiltersType>({
    query: "",
    status: "all",
    dateRange: "30days",
  });
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(records[0]?.id ?? "");
  const [dayAnchor, setDayAnchor] = useState(() => new Date());
  useEffect(() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const updateDay = () => {
      if (!document.hidden && new Date().toDateString() !== dayAnchor.toDateString()) {
        setPage(1);
        setDayAnchor(new Date());
      }
    };
    const timer = window.setTimeout(updateDay, Math.max(10, midnight.getTime() - now.getTime() + 10));
    document.addEventListener("visibilitychange", updateDay);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", updateDay);
    };
  }, [dayAnchor]);
  const remote = historyRpcEnabled();
  const { result, retry, notice, dismiss } = useServerPage(filters, page, dayAnchor, records, setPage);
  // Keep the calendar window current on tab resume, midnight and new records.
  const filteredRecords = useMemo(() => {
    if (remote) return [];
    const anchor = new Date(Math.max(dayAnchor.getTime(), new Date().getTime()));
    return filterHistory(records, filters, anchor);
  }, [records, filters, dayAnchor, remote]);
  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = result?.data?.page ?? Math.min(page, pageCount);
  const pageRecords = result?.data?.items ?? filteredRecords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const effectiveSelectedId = pageRecords.some((record) => record.id === selectedId)
    ? selectedId
    : pageRecords[0]?.id ?? "";
  const selectedRecord = pageRecords.find((record) => record.id === effectiveSelectedId);

  function changeFilters(next: HistoryFiltersType) {
    dismiss();
    setFilters(next);
    setPage(1);
  }

  function clearFilters() {
    dismiss();
    setFilters({ query: "", status: "all", dateRange: "30days" });
    setPage(1);
  }

  async function handleReopen(recordId: string) {
    const preview = result?.data?.items.find((record) => record.id === recordId);
    if (remote && !preview) return;
    if (await reopenAttention(recordId, preview)) router.push("/atender");
  }

  if (!remote && (!isReady || (busy && records.length === 0))) {
    return <div className="workspace-loading" role="status"><span className="spinner" aria-hidden="true" /> Cargando historial guardado…</div>;
  }

  if (!remote && !records.length && syncError) {
    return (
      <div className="workspace-page history-page">
        <h1>No se pudo cargar el historial</h1>
        <p className="sync-error" role="alert">{syncError}</p>
        <button type="button" onClick={() => void loadRecords()}>Reintentar carga</button>
      </div>
    );
  }

  return (
    <div className="workspace-page history-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">Registros de tu cuenta de personal</p>
          <h1>Historial de trámites</h1>
          <p>Consulta y revisa las atenciones realizadas.</p>
        </div>
        <button type="button" className="history-demo-note" disabled={busy}
          onClick={() => {
            if (!remote) { void loadRecords(); return; }
            clearSyncError();
            retry();
          }}>
          <History size={15} aria-hidden="true" /> {busy ? "Espera…" : "Actualizar historial"}
        </button>
      </header>

      {syncError ? (
        <p className="sync-error" role="alert">
          {syncError} {pendingWork ? (
            <button type="button" onClick={() => { clearSyncError(); router.push("/atender"); }}>Volver a la atención actual</button>
          ) : (
            <span>Usa el botón de actualización para volver a intentarlo.</span>
          )}
        </p>
      ) : null}

      <HistoryFilters filters={filters} onChange={changeFilters} onClear={clearFilters} />

      {notice ? <p role="status">Cambió el historial. Se volvió a la primera página para evitar filas repetidas.</p> : null}
      {remote && !result ? (
        <p role="status">Cargando la página del historial…</p>
      ) : result?.error ? (
        <p role="alert" className="sync-error">
          {result.error} <button type="button" onClick={retry}>Reintentar carga</button>
        </p>
      ) : (
        <div className="history-layout">
          <HistoryTable
            records={pageRecords}
            total={result?.data?.total ?? filteredRecords.length}
            selectedId={effectiveSelectedId}
            page={safePage}
            pageSize={PAGE_SIZE}
            onSelect={(record: HistoryRecord) => setSelectedId(record.id)}
            onPageChange={(next) => { dismiss(); setPage(next); }}
            onClearFilters={clearFilters}
          />
          <HistoryDetailPanel key={effectiveSelectedId} record={selectedRecord} onReopen={handleReopen} busy={busy} />
        </div>
      )}
    </div>
  );
}

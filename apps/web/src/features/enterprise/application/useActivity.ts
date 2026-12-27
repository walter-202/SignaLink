import { useMemo, useState } from "react";
import { allCases, indexCases, summarize, type Filters } from "../domain/activity";
import type { CaseSummary } from "../types";
export function useActivity(cases: CaseSummary[], onlyActive = false) {
  const [filters, set] = useState({ ...allCases, status: onlyActive ? "active" : "" });
  const index = useMemo(() => indexCases(cases), [cases]);
  const result = useMemo(() => summarize(index, filters), [index, filters]);
  function change(patch: Partial<Filters>) {
    set((prev) => ({ ...prev, ...patch }));
  }
  return { filters, result, change, reset: () => set(allCases) };
}

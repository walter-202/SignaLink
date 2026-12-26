import { describe, expect, it } from "vitest";
import { filterHistory } from "./filter-history";
import { MOCK_HISTORY, MOCK_HISTORY_ANCHOR } from "../mocks/history.mock";

describe("filterHistory", () => {
  it("includes the full selected calendar range and sorts newest first", () => {
    const results = filterHistory(MOCK_HISTORY, {
      query: "",
      status: "all",
      dateRange: "30days",
    }, MOCK_HISTORY_ANCHOR);

    expect(results).toHaveLength(17);
    expect(results[0]?.id).toBe("AT-2024-0018");
    expect(results.at(-1)?.id).toBe("AT-2024-0002");
  });

  it.each([7, 30])("includes exactly %i local dates including today", (days) => {
    const rows = Array.from({ length: 32 }, (_, i) => ({
      ...MOCK_HISTORY[0]!, startedAt: new Date(2026, 11, 24 - i, 0).toISOString(),
    }));
    expect(filterHistory(rows, {
      query: "", status: "all", dateRange: days === 7 ? "7days" : "30days",
    }, new Date(2026, 11, 24, 12))).toHaveLength(days);
  });

  it("searches by reference, procedure, and conversation content", () => {
    expect(filterHistory(MOCK_HISTORY, { query: "0017", status: "all", dateRange: "all" })[0]?.id).toBe("AT-2024-0017");
    expect(filterHistory(MOCK_HISTORY, { query: "nacimiento", status: "all", dateRange: "all" })[0]?.procedureType).toBe("Certificado de nacimiento");
    expect(filterHistory(MOCK_HISTORY, { query: "documento de identidad", status: "all", dateRange: "all" })).toHaveLength(1);
  });

  it("applies status and today filters together", () => {
    const results = filterHistory(MOCK_HISTORY, {
      query: "",
      status: "active",
      dateRange: "today",
    }, MOCK_HISTORY_ANCHOR);

    expect(results.map((record) => record.id)).toEqual(["AT-2024-0018"]);
  });
});

import { describe, expect, it } from "vitest";
import { nextHistoryWindow } from "./history-window";

const first = { page: 1, total: 4, snapshot: "2026-12-01T00:00:00.111111Z", items: [{ id: "A" }, { id: "B" }] };
const second = { ...first, page: 2, items: [{ id: "C" }, { id: "D" }] };
const saved = nextHistoryWindow(undefined, first)!;

describe("history page consistency", () => {
  it("accepts a distinct second page and revisiting an unchanged first page", () => {
    const later = nextHistoryWindow(saved, second)!;
    expect(later.pages.size).toBe(2);
    expect(nextHistoryWindow(later, first)).toEqual(later);
  });
  it("rejects a shifted page before displaying a duplicate even when the total stays constant", () => {
    expect(nextHistoryWindow(saved, { ...second, items: [{ id: "B" }, { id: "C" }] })).toBeNull();
  });
  it("resets on a changed total or snapshot, and allows a new search", () => {
    expect(nextHistoryWindow(saved, { ...second, total: 5 })).toBeNull();
    expect(nextHistoryWindow(saved, { ...second, snapshot: "2026-12-01T00:00:00.111112Z" })).toBeNull();
    expect(nextHistoryWindow(undefined, first)).toEqual(saved);
  });
});

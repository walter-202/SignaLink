interface Page {
  page: number;
  total: number;
  snapshot: string;
  items: readonly { id: string }[];
}

export interface HistoryWindow {
  snapshot: string;
  total: number;
  pages: Map<number, string[]>;
}

// Each search owns a server timestamp and the references shown on each visited page.
// An update to status, notes or messages can change membership despite the insertion cutoff.
export function nextHistoryWindow(previous: HistoryWindow | undefined, page: Page): HistoryWindow | null {
  if (previous && (page.snapshot !== previous.snapshot || page.total !== previous.total)) return null;
  const ids = page.items.map((row) => row.id);
  const pages = new Map(previous?.pages);
  for (const [number, prior] of pages) {
    if (number === page.page) {
      if (prior.length !== ids.length || prior.some((id, i) => id !== ids[i])) return null;
    } else if (prior.some((id) => ids.includes(id))) return null;
  }
  pages.set(page.page, ids);
  return { snapshot: page.snapshot, total: page.total, pages };
}

// Only idle overlays may back off. The active recognizer keeps its model's cadence.
export function previewCadence(baseMs: number) {
  let empty = 0, slow = 0, fast = 0, busy = false;
  return {
    interval() {
      return Math.max(baseMs, empty >= 4 ? 250 : 0, busy ? 200 : 0);
    },
    observe(hasHands: boolean, elapsedMs: number) {
      empty = hasHands ? 0 : Math.min(4, empty + 1);
      slow = elapsedMs >= 70 ? slow + 1 : 0;
      fast = elapsedMs < 45 ? fast + 1 : 0;
      if (slow >= 2) busy = true;
      if (fast >= 6) busy = false;
    },
  };
}

import type { LandmarkFrame, LandmarkPoint } from "../sign-recognition/domain/landmarks";

// Positions are normalized with respect to the source video.
// Holistic does not report reliable visibility scores on hand points.
function inside(p?: LandmarkPoint) {
  return !!p && p.x >= 0.02 && p.x <= 0.98 && p.y >= 0.02 && p.y <= 0.98;
}

function complete(hand: LandmarkPoint[] | null): hand is LandmarkPoint[] {
  if (hand?.length !== 21) return false;
  for (const point of hand) if (!inside(point)) return false;
  return true;
}

function framed({ pose }: LandmarkFrame) {
  // A seated signer can be visible from the shoulders up without showing the hips.
  return [0, 11, 12].every(index => {
    const point = pose?.[index];
    return inside(point) && (point?.visibility ?? 1) >= 0.5;
  });
}

function moved(a: LandmarkPoint[] | null, b: LandmarkPoint[] | null) {
  if (!complete(a) || !complete(b)) return false;
  let distance = 0;
  for (let i = 0; i < a.length; i++) {
    distance += Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y);
  }
  return distance / a.length >= 0.012;
}

// Informational only. A static sign need not have a high motion score.
export function measureFrames(samples: LandmarkFrame[]) {
  let hands = 0, framing = 0, motion = 0;
  for (let i = 0; i < samples.length; i++) {
    const frame = samples[i];
    if (complete(frame.leftHand) || complete(frame.rightHand)) hands++;
    if (framed(frame)) framing++;
    const prev = samples[i - 1];
    if (prev && (moved(frame.leftHand, prev.leftHand) || moved(frame.rightHand, prev.rightHand))) motion++;
  }
  const frames = samples.length;
  const percent = (n: number, total: number) => total > 0 ? Math.round(n * 100 / total) : 0;
  return { frames, hands: percent(hands, frames), framing: percent(framing, frames),
    motion: percent(motion, frames - 1) };
}

export function sampleInterval(durationMs?: number) {
  return Math.max(100, Number.isFinite(durationMs) ? durationMs! / 100 : 100);
}

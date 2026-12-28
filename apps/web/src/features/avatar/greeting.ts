import { MathUtils, Quaternion, Vector3, type AnimationClip } from "three";

// Add a small coordinated weight shift without mutating the GLTFLoader cache.
// The original timing, arm, palm and finger tracks are left intact.
export function softenGreeting(source: AnimationClip): AnimationClip {
  if (source.name !== "HOLA") return source;
  const clip = source.clone();
  const axis = new Vector3(0, 0, 1),
    delta = new Quaternion(),
    q = new Quaternion();
  const roll: Record<string, number> = {
    "Spine.quaternion": 0.75,
    "Chest.quaternion": 0.85,
    "LeftClavicle.quaternion": -1.9,
    "RightClavicle.quaternion": -0.65,
    "Neck.quaternion": -1.2,
  };
  for (const track of clip.tracks) {
    const amplitude = roll[track.name];
    if (!amplitude) continue;
    for (let i = 0; i < track.times.length; i++) {
      const phase = track.times[i] / clip.duration;
      const weight = Math.sin(Math.PI * phase) ** 2;
      const shift = weight * (1 + 0.25 * Math.sin(4 * Math.PI * phase));
      delta.setFromAxisAngle(axis, MathUtils.degToRad(amplitude * shift));
      q.fromArray(track.values, i * 4)
        .multiply(delta)
        .normalize()
        .toArray(track.values, i * 4);
    }
  }
  return clip;
}

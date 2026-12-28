import { Object3D, MathUtils, Quaternion, Vector3, type AnimationClip } from "three";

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

// Two rigid links. Preserve the source bend plane and recover the signed palm
// orientation after solving the elbow. The V5 skeleton has unit scale.
function swing(bone: Object3D, from: Vector3, to: Vector3) {
  const delta = new Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
  const parent = bone.parent!.getWorldQuaternion(new Quaternion());
  bone.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent)).normalize();
}

function reach(upper: Object3D, forearm: Object3D, hand: Object3D, offset: Vector3) {
  const a = upper.getWorldPosition(new Vector3());
  const b = forearm.getWorldPosition(new Vector3());
  const c = hand.getWorldPosition(new Vector3());
  const orientation = hand.getWorldQuaternion(new Quaternion());
  const u = b.distanceTo(a),
    v = c.distanceTo(b);
  const axis = c.clone().add(offset).sub(a);
  if (Math.min(axis.length(), u, v) < 1e-6) return;
  const d = MathUtils.clamp(axis.length(), Math.abs(u - v) + 1e-6, u + v - 1e-6);
  axis.normalize();
  const pole = b.clone().sub(a);
  pole.addScaledVector(axis, -pole.dot(axis));
  if (pole.lengthSq() < 1e-10) return;
  const along = (u * u - v * v + d * d) / (2 * d);
  const bend = Math.sqrt(Math.max(0, u * u - along * along));
  const joint = axis.clone().multiplyScalar(along).addScaledVector(pole.normalize(), bend);
  swing(upper, b.clone().sub(a), joint);
  const target = a.clone().addScaledVector(axis, d);
  const actual = forearm.getWorldPosition(new Vector3());
  swing(forearm, hand.getWorldPosition(new Vector3()).sub(actual), target.sub(actual));
  hand.quaternion
    .copy(forearm.getWorldQuaternion(new Quaternion()).invert().multiply(orientation))
    .normalize();
}

// Only copy the small chain leading to the wrist, never mesh buffers or the
// live model. Bake once on load so pause, reduced speed and scrubbing agree.
function animateArm(clip: AnimationClip, scene: Object3D) {
  const hand = scene.getObjectByName("LeftHand");
  if (hand?.parent?.name !== "LeftLowerArm" || hand.parent.parent?.name !== "LeftUpperArm") return;
  const tracks = new Map(clip.tracks.map((t) => [t.name, t]));
  const times = tracks.get("LeftHand.quaternion")?.times;
  if (!times || times.length < 3) return;
  const chain = [];
  let child: Object3D | undefined;
  for (let node: Object3D | null = hand; node; node = node.parent) {
    const bone = new Object3D();
    bone.position.copy(node.position);
    bone.quaternion.copy(node.quaternion);
    if (child) bone.add(child);
    child = bone;
    const track = tracks.get(node.name + ".quaternion");
    if (!track) continue;
    if (
      track.getValueSize() !== 4 ||
      track.times.length !== times.length ||
      !times.every((t, i) => track.times[i] === t)
    )
      return;
    chain.push({ bone, track });
  }
  if (chain.length < 3 || chain[1].bone !== chain[0].bone.parent || chain[2].bone !== chain[1].bone.parent)
    return;
  for (let i = 1; i < times.length - 1; i++) {
    const t = times[i] / clip.duration;
    const envelope = MathUtils.smoothstep(t, 0.08, 0.32) * (1 - MathUtils.smoothstep(t, 0.73, 0.94));
    if (!envelope) continue;
    for (const { bone, track } of chain) bone.quaternion.fromArray(track.values, i * 4);
    const phase = (2 * Math.PI * (t - 0.25)) / 0.38;
    const offset = new Vector3(
      0.047 * Math.sin(phase),
      0.012 * Math.cos(2 * phase),
      0.062 + 0.012 * Math.sin(phase - 0.6),
    ).multiplyScalar(envelope);
    reach(chain[2].bone, chain[1].bone, chain[0].bone, offset);
    for (const { bone, track } of chain.slice(0, 3)) bone.quaternion.toArray(track.values, i * 4);
  }
}

const cues = [
  ["DEMO_EYE_BLINK", 0.115, 0.205, 0.96],
  ["DEMO_BROW_LIFT", 0.105, 0.545, 0.48],
  ["DEMO_CHEEK_SMILE", 0.16, 0.93, 0.68],
] as const;

export function prepareGreeting(
  source: AnimationClip,
  scene: Object3D,
  animations: readonly AnimationClip[],
): AnimationClip {
  if (source.name !== "HOLA") return source;
  const clip = softenGreeting(source);
  animateArm(clip, scene);
  // V5 holds the arm up until 1.725 s, leaving only 275 ms for the return.
  // Give the descent 350 ms. Keep all joints synchronized and the full 2 s.
  if (clip.duration === 2) {
    for (const { times } of clip.tracks) {
      for (let i = 0; i < times.length; i++) {
        const t = times[i];
        if (t > 1.6)
          times[i] =
            t <= 1.725
              ? MathUtils.mapLinear(t, 1.6, 1.725, 1.6, 1.65)
              : MathUtils.mapLinear(t, 1.725, 2, 1.65, 2);
      }
    }
  }
  // Reuse the authored target channels, including the neutral mouth weight.
  // These timings apply only to this demonstration, never to the alphabet.
  for (const [name, start, end, gain] of cues) {
    const demo = animations.find((a) => a.name === name);
    if (!demo || demo.duration <= 0) continue;
    for (const original of demo.tracks) {
      if (
        !original.name.endsWith(".morphTargetInfluences") ||
        clip.tracks.some((t) => t.name === original.name)
      )
        continue;
      const track = original.clone();
      track.scale(((end - start) * clip.duration) / demo.duration).shift(start * clip.duration);
      for (let i = 0; i < track.values.length; i++) track.values[i] *= gain;
      clip.tracks.push(track);
    }
  }
  return clip;
}

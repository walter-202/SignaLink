// Run from apps/web with Node 24: node qa/avatar-playback.mjs. No browser or network.
// Compare the shipped asset with the exact adjustment used by GltfAvatar.
import { softenGreeting } from "../src/features/avatar/greeting.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { AnimationMixer, Box3, LoopOnce, MathUtils, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const base = new URL("../public/avatars/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("signalink_avatar_v5_refined.manifest.json", base), "utf8"));
const bytes = readFileSync(new URL("signalink_avatar_v5_refined.glb", base));
assert.equal(manifest.version, "v5.32");
assert.equal(manifest.notValidatedLSB, true);
assert.equal(bytes.length, manifest.bytes);
assert.equal(createHash("sha256").update(bytes).digest("hex"), manifest.sha256);

const { scene, animations, parser } = await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  "",
);
assert.equal(parser.json.skins.length, 1);
assert.equal(animations.length, 42);
assert.deepEqual(
  animations.map((clip) => clip.name),
  manifest.clips,
);
assert.equal(new Set(manifest.clips).size, 42);
for (const clip of animations) assert.ok(clip.duration > 0 && clip.validate(), clip.name);

const bones = scene.getObjectsByProperty("isBone", true);
assert.equal(bones.length, 43);
const meshes = scene.getObjectsByProperty("isSkinnedMesh", true);
assert.deepEqual(meshes.map((m) => m.name).sort(), [...manifest.skinnedMeshNames].sort());
for (const mesh of meshes) {
  assert.equal(mesh.skeleton.bones.length, bones.length, mesh.name);
  assert.ok(
    mesh.skeleton.bones.every((b) => bones.includes(b)),
    mesh.name,
  );
}

const hello = animations.find((c) => c.name === "HOLA");
assert.equal(hello.duration, 2);
const snapshot = hello.clone();
const adjusted = softenGreeting(hello);
assert.notEqual(adjusted, hello);
assert.ok(adjusted.validate());
assert.equal(adjusted.duration, hello.duration);
assert.equal(adjusted.tracks.length, hello.tracks.length);
for (const clip of animations.filter((c) => c !== hello)) assert.equal(softenGreeting(clip), clip);

const expected = new Set(
  ["Spine", "Chest", "LeftClavicle", "RightClavicle", "Neck"].map((n) => n + ".quaternion"),
);
const changed = new Set();
for (const [i, track] of adjusted.tracks.entries()) {
  const original = snapshot.tracks[i];
  assert.equal(track.name, original.name);
  assert.deepEqual(track.times, original.times);
  assert.equal(track.getInterpolation(), original.getInterpolation());
  assert.notEqual(track.values.buffer, hello.tracks[i].values.buffer);
  if (expected.has(track.name)) {
    assert.notDeepEqual(track.values, original.values);
    changed.add(track.name);
  } else {
    // This includes every local rotation of the arms, wrists and fingers.
    assert.deepEqual(track.values, original.values, track.name);
  }
}
assert.deepEqual(changed, expected);

const hand = scene.getObjectByName("Left_SkinnedHandMesh");
const wrist = scene.getObjectByName("LeftHand");
const capture = () => {
  scene.updateMatrixWorld(true);
  return bones.flatMap((b) => b.matrixWorld.toArray());
};

function measure(clip) {
  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(clip);
  action.clampWhenFinished = true;
  action.setLoop(LoopOnce, 1).play();
  let completed = 0;
  mixer.addEventListener("finished", (event) => {
    if (event.action === action) completed++;
  });

  const axes = new Map(bones.map((b) => [b.name, 0]));
  const envelope = new Box3();
  const poses = [];
  const times = clip.tracks[0].times;
  assert.equal(times.length, 81);
  let previous = 0;
  let initial;
  for (const t of times) {
    mixer.update(t - previous);
    previous = t;
    const transform = capture();
    assert.ok(transform.every(Number.isFinite));
    initial ??= bones.map((b) => b.quaternion.clone().normalize());
    for (const [i, bone] of bones.entries()) {
      const angle = MathUtils.radToDeg(initial[i].angleTo(bone.quaternion.clone().normalize()));
      axes.set(bone.name, Math.max(axes.get(bone.name), angle));
    }
    const bounds = new Box3().setFromObject(hand, true);
    assert.ok(!bounds.isEmpty() && bounds.min.toArray().concat(bounds.max.toArray()).every(Number.isFinite));
    envelope.union(bounds);
    poses.push({
      t,
      transform,
      position: wrist.getWorldPosition(new Vector3()),
      rotation: wrist.quaternion.clone().normalize(),
    });
  }
  assert.equal(completed, 1);
  assert.equal(action.time, clip.duration);
  for (const name of ["LeftUpperArm", "LeftLowerArm", "LeftHand"]) assert.ok(axes.get(name) > 5, name);
  assert.ok(poses[0].position.distanceTo(poses[20].position) > 0.1, "La muñeca no subió");
  const hold = poses.filter((p) => p.t >= 0.5 && p.t <= 1.6 + 1e-6);
  assert.equal(hold.length, 45);
  const localDegrees = Math.max(...hold.map((p) => MathUtils.radToDeg(p.rotation.angleTo(hold[0].rotation))));
  assert.ok(localDegrees > 5, "La palma no cambia de orientación");
  const displacement = Math.max(...hold.map((p) => p.position.distanceTo(hold[0].position)));
  const pathLength = hold.slice(1).reduce((sum, p, i) => sum + p.position.distanceTo(hold[i].position), 0);

  action.reset().play();
  action.setEffectiveTimeScale(0.5);
  mixer.update(0.5);
  assert.equal(action.time, 0.25);
  const frozen = capture();
  action.paused = true;
  mixer.update(0.75);
  assert.equal(action.time, 0.25);
  assert.deepEqual(capture(), frozen);
  action.paused = false;
  mixer.update(0.5);
  assert.equal(action.time, 0.5);
  assert.notDeepEqual(capture(), frozen);
  assert.ok(wrist.getWorldPosition(new Vector3()).distanceTo(poses[20].position) < 1e-6);
  mixer.update(3.5);
  assert.equal(completed, 2);
  action.stop();
  assert.equal(action.time, 0);
  mixer.uncacheRoot(scene);

  const degrees = Object.fromEntries(
    [...axes].filter(([, v]) => v > 0.1).map(([name, v]) => [name, +v.toFixed(2)]),
  );
  return {
    poses,
    report: {
      seconds: clip.duration,
      samples: poses.length,
      maxLocalDegreesFromFirstPoseAbove0_1: degrees,
      leftHandBounds: { min: envelope.min.toArray(), max: envelope.max.toArray() },
      between0_5And1_6Seconds: {
        peakWristDistanceFromFirstSample: displacement,
        wristPathLength: pathLength,
        peakLocalRotationFromFirstSampleDegrees: localDegrees,
      },
    },
  };
}
const raw = measure(hello);
const live = measure(adjusted);
assert.deepEqual(hello.tracks, snapshot.tracks);
const originalWindow = raw.report.between0_5And1_6Seconds;
const liveWindow = live.report.between0_5And1_6Seconds;
assert.ok(originalWindow.peakWristDistanceFromFirstSample < 1e-6);
assert.ok(liveWindow.peakWristDistanceFromFirstSample > 0.001, "No se detectó el ajuste");
assert.equal(
  originalWindow.peakLocalRotationFromFirstSampleDegrees,
  liveWindow.peakLocalRotationFromFirstSampleDegrees,
);
for (const i of [0, raw.poses.length - 1]) {
  const baseline = raw.poses[i].transform;
  assert.ok(
    live.poses[i].transform.every((value, j) => Math.abs(value - baseline[j]) < 1e-6),
    "Cambio en pose límite",
  );
}
console.log(
  JSON.stringify(
    {
      version: manifest.version,
      sha256: manifest.sha256,
      clips: animations.length,
      joints: bones.length,
      meshes: meshes.length,
      distanceUnit: "glTF world space",
      modifiedTracks: [...changed],
      greeting: raw.report,
      runtimeGreeting: live.report,
      playback: "OK · velocidad media, pausa, reanudación, finalización y reinicio en ambos clips",
      validatedLSB: false,
    },
    null,
    2,
  ),
);

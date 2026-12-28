// Run from apps/web with Node 24: node qa/avatar-playback.mjs. No browser or network.
// Compare the shipped asset with the exact adjustment used by GltfAvatar.
import { prepareGreeting, softenGreeting } from "../src/features/avatar/greeting.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { AnimationMixer, Box3, LoopOnce, MathUtils, Quaternion, Vector3 } from "three";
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
const allTracks = animations.map((c) => c.clone().tracks);
const arm = scene.getObjectByName("LeftUpperArm");
const elbow = scene.getObjectByName("LeftLowerArm");
const face = meshes.filter((m) => m.morphTargetInfluences);
const weights = () => Object.fromEntries(face.map((m) => [m.name, [...m.morphTargetInfluences]]));
const expressiveParts = animations
  .filter((c) => ["DEMO_BROW_LIFT", "DEMO_EYE_BLINK", "DEMO_CHEEK_SMILE"].includes(c.name))
  .flatMap((c) => c.tracks.map((track) => track.name.split(".")[0]));
assert.equal(expressiveParts.length, 9);
const hand = scene.getObjectByName("Left_SkinnedHandMesh");
const wrist = scene.getObjectByName("LeftHand");
const capture = () => {
  scene.updateMatrixWorld(true);
  return [...bones.flatMap((b) => b.matrixWorld.toArray()), ...face.flatMap((m) => m.morphTargetInfluences)];
};

const rest = capture();
const adjusted = softenGreeting(hello);
const baked = prepareGreeting(hello, scene, animations);
assert.notEqual(baked, hello);
assert.ok(baked.validate());
assert.equal(baked.name, hello.name);
assert.equal(baked.duration, hello.duration);
assert.deepEqual(capture(), rest, "Preparar el saludo alteró el rig en reposo");
for (const clip of animations.filter((c) => c !== hello)) {
  assert.equal(prepareGreeting(clip, scene, animations), clip);
}

const expected = new Set(
  ["Spine", "Chest", "LeftClavicle", "RightClavicle", "Neck", "LeftUpperArm", "LeftLowerArm", "LeftHand"].map(
    (n) => n + ".quaternion",
  ),
);
const changed = new Set();
const tracks = new Map(baked.tracks.map((t) => [t.name, t]));
assert.equal(tracks.size, baked.tracks.length);
assert.equal(tracks.size, hello.tracks.length + expressiveParts.length);
for (const original of hello.tracks) {
  const track = tracks.get(original.name);
  assert.ok(track, original.name);
  assert.deepEqual(track.times, baked.tracks[0].times);
  assert.deepEqual(track.times.slice(0, 65), original.times.slice(0, 65));
  assert.equal(track.times.at(-1), hello.duration);
  assert.ok(track.times.every((t, i) => !i || t > track.times[i - 1]));
  assert.equal(track.getInterpolation(), original.getInterpolation());
  assert.notEqual(track.values.buffer, original.values.buffer);
  if (!expected.has(track.name)) {
    // All fingers, including opposition of the thumb, must retain their local pose.
    assert.deepEqual(track.values, original.values, track.name);
  } else {
    assert.notDeepEqual(track.values, original.values, track.name);
    changed.add(track.name);
  }
}
assert.deepEqual(changed, expected);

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
      world: wrist.getWorldQuaternion(new Quaternion()).normalize(),
      shoulder: arm.getWorldPosition(new Vector3()),
      elbow: elbow.getWorldPosition(new Vector3()),
      face: weights(),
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
  // Pause a second time at peak expression and verify the morphs freeze too.
  const peak = poses.reduce((best, pose) =>
    pose.face.HeadFaceSculpted_Skinned[0] > best.face.HeadFaceSculpted_Skinned[0] ? pose : best,
  );
  action.reset().setEffectiveTimeScale(1).play();
  mixer.update(peak.t);
  const expression = capture();
  assert.deepEqual(expression, peak.transform);
  action.paused = true;
  mixer.update(0.3);
  assert.deepEqual(capture(), expression);
  action.paused = false;
  mixer.update(clip.duration);
  assert.equal(completed, 2);
  action.stop();
  assert.equal(action.time, 0);
  mixer.uncacheRoot(scene);
  assert.deepEqual(capture(), rest, "El mezclador dejó una pose residual");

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
const soft = measure(adjusted);
const live = measure(baked);
assert.deepEqual(
  animations.map((c) => c.tracks),
  allTracks,
  "Se modificó el GLB compartido",
);
const hold = (result) => result.report.between0_5And1_6Seconds;
assert.ok(hold(raw).peakWristDistanceFromFirstSample < 1e-6);
assert.ok(hold(soft).peakWristDistanceFromFirstSample > 0.001);
assert.ok(hold(live).wristPathLength > hold(soft).wristPathLength, "Falta trayectoria IK de muñeca");
for (const i of [0, raw.poses.length - 1]) {
  const baseline = raw.poses[i].transform;
  assert.ok(
    live.poses[i].transform.every((value, j) => Math.abs(value - baseline[j]) < 1e-6),
    "Cambio en pose límite",
  );
}
const palmError = Math.max(
  ...live.poses.map((p, i) => MathUtils.radToDeg(p.world.angleTo(soft.poses[i].world))),
);
assert.ok(palmError < 0.001, "El IK cambió la orientación global prevista de la palma");
const lengths = (p) => [p.shoulder.distanceTo(p.elbow), p.elbow.distanceTo(p.position)];
const reference = lengths(raw.poses[0]);
const lengthError = Math.max(
  ...live.poses.flatMap((p) => lengths(p).map((v, i) => Math.abs(v - reference[i]))),
);
assert.ok(lengthError < 1e-6, "El IK estiró el brazo o el antebrazo");
const maxReturnSpeed = (result) =>
  Math.max(
    ...result.poses.slice(65).map((p, i) => {
      const prior = result.poses[64 + i];
      return p.position.distanceTo(prior.position) / (p.t - prior.t);
    }),
  );
const returnSpeed = { torso: maxReturnSpeed(soft), ik: maxReturnSpeed(live) };
assert.ok(returnSpeed.ik < 0.85 * returnSpeed.torso);
const peakWeights = {};
for (const m of face) {
  const values = live.poses.map((p) => p.face[m.name]);
  assert.ok(
    values.flat().every((v) => v >= 0 && v <= 1),
    m.name,
  );
  if (!expressiveParts.includes(m.name)) {
    assert.ok(
      values.flat().every((v) => v === 0),
      m.name,
    );
    continue;
  }
  const peak = Math.max(...values.map(([v]) => v));
  assert.ok(peak > 0, m.name);
  // Referenced weights must actually deform the mesh, not just exist in the clip.
  assert.ok(
    m.geometry.morphAttributes.position[0].array.some((v) => v !== 0),
    m.name,
  );
  peakWeights[m.name] = peak;
}
assert.equal(Object.keys(peakWeights).length, expressiveParts.length);
for (const { face: pose } of live.poses)
  assert.equal(pose.HeadFaceSculpted_Skinned[1], 0, "Se abrió la boca");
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
      torsoOnly: soft.report,
      maxWorldPalmDeviationFromTorsoOnlyDegrees: palmError,
      maxArmLengthDeviation: lengthError,
      returnSpeed,
      peakWeights,
      runtimeGreeting: live.report,
      playback: "OK · velocidad media, pausa, reanudación, finalización y reinicio en las tres variantes",
      validatedLSB: false,
    },
    null,
    2,
  ),
);

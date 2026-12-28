"use client";

/* eslint-disable react-hooks/immutability -- AnimationAction is a Three.js imperative handle configured in effects. */

import { V5_URL } from "./motion-qa";
import { prepareGreeting } from "./greeting";
import { useAnimations } from "@react-three/drei/core/useAnimations";
import { useGLTF } from "@react-three/drei/core/Gltf";
import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  Box3,
  LoopOnce,
  LoopRepeat,
  MathUtils,
  PerspectiveCamera,
  type AnimationAction,
  type AnimationClip,
  type Group,
  Vector3,
} from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";

export type AvatarInspectionView = "front" | "signing" | "portrait" | "three-quarter" | "profile";

interface GltfAvatarProps {
  modelUrl: string;
  animationName: string;
  isPlaying: boolean;
  isLooping: boolean;
  speed: number;
  restartToken?: number;
  onAnimationsLoaded: (animations: AnimationClip[]) => void;
  onClipDurations?: (durations: Record<string, number>) => void;
  onPlaybackEnded: () => void;
  autoFrame?: boolean;
  seekTime?: number;
  inspectionView?: AvatarInspectionView;
}

function setActionPaused(
  action: AnimationAction | null | undefined,
  paused: boolean,
) {
  if (!action) return;
  action.paused = paused;
}

export default function GltfAvatar({
  modelUrl,
  animationName,
  isPlaying,
  isLooping,
  speed,
  restartToken,
  onAnimationsLoaded,
  onClipDurations,
  onPlaybackEnded,
  autoFrame = false,
  seekTime,
  inspectionView = "front",
}: GltfAvatarProps) {
  const root = useRef<Group>(null);
  const gltf = useGLTF(modelUrl);
  const instance = useMemo(() => clone(gltf.scene), [gltf.scene]);
  const bounds = useMemo(() => new Box3().setFromObject(instance), [instance]);
  const animations = useMemo(
    () => modelUrl === V5_URL
      ? gltf.animations.map(clip => prepareGreeting(clip, gltf.scene, gltf.animations))
      : gltf.animations,
    [gltf.animations, gltf.scene, modelUrl],
  );
  const { actions, mixer } = useAnimations(animations, root);
  const { camera, invalidate, size } = useThree();
  const action = animationName ? actions[animationName] : undefined;
  const isPlayingRef = useRef(isPlaying);
  const animationCallbacks = useRef({ onAnimationsLoaded, onClipDurations });

  useEffect(() => {
    animationCallbacks.current = { onAnimationsLoaded, onClipDurations };
  }, [onAnimationsLoaded, onClipDurations]);

  useLayoutEffect(() => {
    if (!autoFrame || !(camera instanceof PerspectiveCamera) || size.width <= 0 || size.height <= 0 || bounds.isEmpty()) return;
    const center = bounds.getCenter(new Vector3());
    const dimensions = bounds.getSize(new Vector3());
    const greeting=modelUrl===V5_URL && animationName==="HOLA" && inspectionView==="front";
    const signing = inspectionView === "signing" || greeting;
    const isHeadView = !signing && inspectionView !== "front";
    if(greeting){
      // Bound the entire V5 greeting, including fingertips at full extension.
      center.set(-0.20,1.39,0.135);
      dimensions.set(2.03,1.53,0.67);
    } else if (signing) {
      center.set(0, 1.36, 0.06);
      dimensions.set(0.86, 0.94, 0.54);
    } else if (isHeadView) {
      // Inspection presets frame the head and neck; the attention view keeps
      // the full signing space and never receives a different camera angle.
      const headHeight = Math.min(dimensions.y, 0.66);
      center.y = bounds.max.y - headHeight * 0.45;
      center.z = bounds.min.z + headHeight * 0.32;
      dimensions.set(headHeight * 0.94, headHeight, headHeight * 0.94);
    } else {
      // Leave room for fingers and crown in the full frontal signing space.
      center.y += dimensions.y * 0.075;
    }
    camera.fov = 32;
    const halfFovTangent = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const aspect = size.width / size.height;
    const fill = signing ? 0.90 : isHeadView ? 0.88 : 0.78;
    const verticalDistance = dimensions.y / (2 * halfFovTangent * fill);
    const horizontalDistance = dimensions.x / (2 * halfFovTangent * aspect * fill);
    const distance = Math.max(verticalDistance, horizontalDistance) + dimensions.z * (isHeadView ? 0.25 : 0.4);
    const direction = inspectionView === "profile"
      ? new Vector3(1, 0, 0)
      : inspectionView === "three-quarter"
        ? new Vector3(0.66, 0, 1).normalize()
        : new Vector3(0, 0, 1);
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    invalidate();
  }, [animationName, modelUrl, autoFrame, bounds, camera, inspectionView, invalidate, size.height, size.width]);

  useEffect(() => {
    animationCallbacks.current.onAnimationsLoaded(gltf.animations);
    animationCallbacks.current.onClipDurations?.(
      Object.fromEntries(
        gltf.animations.map((animation) => [
          animation.name,
          animation.duration,
        ]),
      ),
    );
  }, [gltf.animations]);

  useEffect(() => {
    if (!action) return;
    action.clampWhenFinished = !isLooping;
    action.setLoop(isLooping ? LoopRepeat : LoopOnce, isLooping ? Infinity : 1);
  }, [action, isLooping]);

  useEffect(() => {
    if (!action) return;
    action.reset();
    action.play();
    setActionPaused(action, !isPlayingRef.current);
    invalidate();
    return () => {
      action.stop();
    };
  }, [action, invalidate, restartToken]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    setActionPaused(action, !isPlaying);
    invalidate();
  }, [action, invalidate, isPlaying]);

  useEffect(() => {
    if (!action || seekTime === undefined) return;
    action.time = MathUtils.clamp(seekTime, 0, action.getClip().duration);
    mixer.update(0);
    invalidate();
  }, [action, invalidate, mixer, seekTime]);

  useEffect(() => {
    if (action) action.setEffectiveTimeScale(speed);
  }, [action, speed]);

  useEffect(() => {
    if (!action) return;
    const handleFinished = (event: { action: NonNullable<typeof action> }) => {
      if (event.action === action && !isLooping) onPlaybackEnded();
    };
    mixer.addEventListener("finished", handleFinished);
    return () => mixer.removeEventListener("finished", handleFinished);
  }, [action, isLooping, mixer, onPlaybackEnded]);

  return <primitive ref={root} object={instance} position={[0, 0, 0]} />;
}

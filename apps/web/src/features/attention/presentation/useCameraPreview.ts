"use client";
import { useState, useRef, useEffect } from "react";
import type { CameraStatus, UseCameraReturn } from "@/features/camera";
export function useCameraPreview(camera: UseCameraReturn) {
  const [videoElement, setVideoRef] = useState<HTMLVideoElement | null>(null);
  const [playback, setPlayback] = useState<{
    video: HTMLVideoElement;
    stream: MediaStream;
    ready: boolean;
  } | null>(null);
  const previousStatusRef = useRef<CameraStatus>("idle");
  useEffect(() => {
    const video = videoElement,
      stream = camera.stream;
    if (!video || !stream) return;
    let live = true;
    video.srcObject = stream;
    const finish = (ready: boolean) => {
      if (live) setPlayback({ video, stream, ready });
    };
    void video.play().then(
      () => finish(true),
      () => finish(false),
    );
    return () => {
      live = false;
      video.srcObject = null;
    };
  }, [camera.stream, videoElement]);
  useEffect(() => {
    if (camera.isActive && previousStatusRef.current !== "active") {
      document.getElementById("camera-live-stop")?.focus({ preventScroll: true });
    } else if (!camera.isActive && previousStatusRef.current === "active") {
      document.getElementById("camera-primary-action")?.focus({ preventScroll: true });
    }
    previousStatusRef.current = camera.status;
  }, [camera.isActive, camera.status]);

  const current = playback?.stream === camera.stream && playback?.video === videoElement;
  return {
    videoElement,
    setVideoRef,
    previewReady: !!(current && playback?.ready),
    previewFailed: !!(current && playback && !playback.ready),
  };
}

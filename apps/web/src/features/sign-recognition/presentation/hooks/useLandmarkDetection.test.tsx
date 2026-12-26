import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import type { LandmarkDetector } from "../../application/ports/landmark-detector";
import type { LandmarkFrame } from "../../domain/landmarks";
import { RecognitionPerformance } from "../../application/recognition-performance";
import { SignRecognitionContext } from "../SignRecognitionContext";
import { useLandmarkDetection } from "./useLandmarkDetection";

it("delivers every processed frame while throttling previews, and cancels on cleanup", async () => {
  const video = document.createElement("video");
  Object.defineProperties(video, {
    readyState: { value: 4 },
    videoWidth: { value: 640 },
    currentTime: { value: 0, writable: true },
  });
  let scheduled: VideoFrameRequestCallback;
  video.requestVideoFrameCallback = vi.fn((callback) => { scheduled = callback; return 1; });
  video.cancelVideoFrameCallback = vi.fn();
  const detector: LandmarkDetector = {
    initialize: vi.fn(async () => undefined),
    close: vi.fn(),
    isReady: () => true,
    detect: vi.fn((_video, timestampMs) => ({ pose: null, leftHand: null, rightHand: null, timestampMs })),
  };
  const factory = () => detector;
  const metrics = new RecognitionPerformance();
  const firstCallback = vi.fn();
  const extractFeatures = vi.fn(() => new Float32Array([9, 8, 7]));
  const secondCallback = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <SignRecognitionContext.Provider value={factory}>{children}</SignRecognitionContext.Provider>;
  const { result, rerender, unmount } = renderHook(({ onFrame }) => useLandmarkDetection({
    video, enabled: true, frameIntervalMs: 33, previewIntervalMs: 100, onFrame, metrics, extractFeatures,
  }), { wrapper, initialProps: { onFrame: firstCallback } });
  await waitFor(() => expect(result.current.status).toBe("ready"));
  function tick(now: number) {
    act(() => {
      video.currentTime = now / 1_000;
      scheduled(now, {} as VideoFrameCallbackMetadata);
    });
  }
  tick(0);
  const firstPreview = result.current.landmarks;
  tick(34);
  tick(68);
  expect(firstCallback).toHaveBeenCalledTimes(3);
  expect(firstCallback.mock.calls[2]?.[1]).toEqual(new Float32Array([9, 8, 7]));
  expect(extractFeatures).toHaveBeenCalledTimes(3);
  expect(result.current.landmarks).toBe(firstPreview);
  rerender({ onFrame: secondCallback });
  tick(102);
  expect(secondCallback).toHaveBeenCalledOnce();
  expect(result.current.landmarks).not.toBe(firstPreview);
  expect(detector.initialize).toHaveBeenCalledOnce();
  expect(metrics.snapshot().counters.frames).toBe(4);
  // An unchanged video frame must not be sent twice.
  act(() => scheduled(140, {} as VideoFrameCallbackMetadata));
  expect(detector.detect).toHaveBeenCalledTimes(4);
  unmount();
  expect(detector.close).toHaveBeenCalledOnce();
  expect(video.cancelVideoFrameCallback).toHaveBeenCalled();
  tick(180);
  expect(detector.detect).toHaveBeenCalledTimes(4);
});

it("keeps one async detection in flight, skips stale results and ignores a result after unmount", async () => {
  const video = document.createElement("video");
  Object.defineProperties(video, { readyState: { value: 4 }, videoWidth: { value: 640 }, currentTime: { value: 0, writable: true } });
  let scheduled!: VideoFrameRequestCallback;
  video.requestVideoFrameCallback = vi.fn((callback) => { scheduled = callback; return 1; });
  video.cancelVideoFrameCallback = vi.fn();
  let finish!: (frame: LandmarkFrame) => void;
  const detector: LandmarkDetector = {
    initialize: vi.fn(async () => undefined), close: vi.fn(), isReady: () => true,
    detect: vi.fn(() => new Promise<LandmarkFrame>((resolve) => { finish = resolve; })),
    diagnostics: () => ({ mode: "worker", delegate: "GPU", workerMs: 10, framePreparationMs: 2 }),
  };
  const factory = () => detector;
  const wrapper = ({ children }: { children: ReactNode }) => <SignRecognitionContext.Provider value={factory}>{children}</SignRecognitionContext.Provider>;
  const onFrame = vi.fn();
  const metrics = new RecognitionPerformance();
  const extractFeatures = () => new Float32Array(138);
  const { result, unmount } = renderHook(() => useLandmarkDetection({ video, enabled: true, metrics, extractFeatures, onFrame }), { wrapper });
  await waitFor(() => expect(result.current.status).toBe("ready"));
  const tick = (now: number) => act(() => { video.currentTime = now / 1_000; scheduled(now, {} as VideoFrameCallbackMetadata); });
  tick(0); tick(70); tick(140);
  expect(detector.detect).toHaveBeenCalledOnce();
  expect(metrics.snapshot().counters.landmarkBusy).toBe(2);
  await act(async () => { finish({ timestampMs: 1, pose: null, leftHand: null, rightHand: null }); });
  expect(onFrame).toHaveBeenCalledOnce();
  expect(metrics.snapshot().landmarkRuntime).toMatchObject({ mode: "worker", delegate: "GPU" });
  expect(metrics.snapshot().timings.landmarkWorkerMs?.p50).toBe(10);
  tick(210);
  Object.defineProperty(document, "hidden", { configurable: true, value: true });
  await act(async () => { finish({ timestampMs: 2, pose: null, leftHand: null, rightHand: null }); });
  expect(onFrame).toHaveBeenCalledOnce();
  expect(metrics.snapshot().counters.landmarkStale).toBe(1);
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
  tick(280);
  unmount();
  await act(async () => { finish({ timestampMs: 3, pose: null, leftHand: null, rightHand: null }); });
  expect(onFrame).toHaveBeenCalledOnce();
  expect(metrics.snapshot().counters.frames).toBe(1);
});

it("keeps a single detector across preview and capture and drops work from prior modes", async () => {
  const video = document.createElement("video");
  Object.defineProperties(video, { readyState: { value: 4 }, videoWidth: { value: 640 }, currentTime: { value: 0, writable: true } });
  let scheduled!: VideoFrameRequestCallback;
  video.requestVideoFrameCallback = vi.fn((callback) => { scheduled = callback; return 1; });
  video.cancelVideoFrameCallback = vi.fn();
  let finish!: (frame: LandmarkFrame) => void;
  const detector: LandmarkDetector = {
    initialize: vi.fn(async () => undefined), close: vi.fn(), isReady: () => true,
    detect: vi.fn(() => new Promise<LandmarkFrame>((resolve) => { finish = resolve; })),
  };
  const factory = () => detector;
  const wrapper = ({ children }: { children: ReactNode }) => <SignRecognitionContext.Provider value={factory}>{children}</SignRecognitionContext.Provider>;
  const extractFeatures = vi.fn(() => new Float32Array(138));
  const onFrame = vi.fn();
  const metrics = new RecognitionPerformance();
  const { result, rerender, unmount } = renderHook(({ captureActive }) => useLandmarkDetection({
    video, enabled: true, captureActive, frameIntervalMs: 33, onFrame, metrics, extractFeatures,
  }), { wrapper, initialProps: { captureActive: false } });
  await waitFor(() => expect(result.current.status).toBe("ready"));
  const tick = (now: number) => act(() => { video.currentTime = now / 1_000; scheduled(now, {} as VideoFrameCallbackMetadata); });
  const resolveFrame = (timestampMs: number) => act(async () => {
    finish({ timestampMs, pose: null, leftHand: null, rightHand: null });
  });
  tick(0);
  await resolveFrame(0);
  tick(33); tick(66); tick(99);
  expect(result.current.landmarks?.timestampMs).toBe(0);
  expect(detector.detect).toHaveBeenCalledOnce();
  expect(extractFeatures).not.toHaveBeenCalled();
  tick(100);
  rerender({ captureActive: true });
  await resolveFrame(100);
  expect(onFrame).not.toHaveBeenCalled();
  tick(133);
  await resolveFrame(133);
  tick(166);
  await resolveFrame(166);
  expect(onFrame).toHaveBeenCalledTimes(2);
  tick(199);
  rerender({ captureActive: false });
  rerender({ captureActive: true });
  await resolveFrame(199);
  expect(extractFeatures).toHaveBeenCalledTimes(2);
  expect(metrics.snapshot().counters.frames).toBe(2);
  expect(metrics.snapshot().counters.landmarkStale).toBe(2);
  expect(detector.initialize).toHaveBeenCalledOnce();
  unmount();
  expect(detector.close).toHaveBeenCalledOnce();
});

it("suspends offscreen preview, keeps foreground capture and invalidates a quick tab switch", async () => {
  const video = document.createElement("video");
  Object.defineProperties(video, {
    readyState: { value: 4 }, videoWidth: { value: 640 }, currentTime: { value: 0, writable: true },
  });
  const pending = new Map<number, VideoFrameRequestCallback>();
  let id = 0;
  video.requestVideoFrameCallback = (callback) => { pending.set(++id, callback); return id; };
  video.cancelVideoFrameCallback = (key) => { pending.delete(key); };
  const tick = (now: number) => act(() => {
    video.currentTime = now / 1_000;
    const callback = pending.get(id);
    pending.delete(id);
    callback?.(now, {} as VideoFrameCallbackMetadata);
  });
  let intersect!: (visible: boolean) => void;
  const disconnect = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      intersect = (visible) => callback([{ isIntersecting: visible }]);
    }
    observe = vi.fn();
    disconnect = disconnect;
  });
  const originalHidden = Object.getOwnPropertyDescriptor(document, "hidden");
  const hide = (hidden: boolean) => act(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  let finish!: (frame: LandmarkFrame) => void;
  const detector: LandmarkDetector = {
    initialize: vi.fn(async () => undefined), close: vi.fn(), isReady: () => true,
    detect: vi.fn(() => new Promise<LandmarkFrame>((resolve) => { finish = resolve; })),
  };
  const factory = () => detector;
  const wrapper = ({ children }: { children: ReactNode }) =>
    <SignRecognitionContext.Provider value={factory}>{children}</SignRecognitionContext.Provider>;
  const onFrame = vi.fn();
  const extractFeatures = vi.fn(() => new Float32Array(138));
  const resolveFrame = (timestampMs: number) => act(async () => {
    finish({ timestampMs, pose: null, leftHand: null, rightHand: null });
  });
  const { result, rerender, unmount } = renderHook(({ captureActive }) => useLandmarkDetection({
    video, enabled: true, captureActive, frameIntervalMs: 33, onFrame, extractFeatures,
  }), { wrapper, initialProps: { captureActive: false } });
  try {
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(pending.size).toBe(1);
    act(() => intersect(false));
    expect(pending.size).toBe(0);
    rerender({ captureActive: true });
    expect(pending.size).toBe(1);
    tick(0);
    hide(true);
    expect(pending.size).toBe(0);
    hide(false);
    expect(pending.size).toBe(1);
    await resolveFrame(0);
    expect(onFrame).not.toHaveBeenCalled();
    tick(34);
    await resolveFrame(34);
    expect(onFrame).toHaveBeenCalledOnce();
    rerender({ captureActive: false });
    expect(pending.size).toBe(0);
    act(() => intersect(true));
    expect(pending.size).toBe(1);
    expect(detector.initialize).toHaveBeenCalledOnce();
  } finally {
    unmount();
    if (originalHidden) Object.defineProperty(document, "hidden", originalHidden);
    else Reflect.deleteProperty(document, "hidden");
    vi.unstubAllGlobals();
  }
  expect(disconnect).toHaveBeenCalledOnce();
  expect(detector.close).toHaveBeenCalledOnce();
  expect(pending.size).toBe(0);
});


it("backs off after four empty previews but delivers active frames immediately at 33 ms", async () => {
  const video = document.createElement("video");
  Object.defineProperties(video, { readyState: { value: 4 }, videoWidth: { value: 640 }, currentTime: { value: 0, writable: true } });
  let scheduled!: VideoFrameRequestCallback;
  video.requestVideoFrameCallback = vi.fn(callback => { scheduled = callback; return 1; });
  video.cancelVideoFrameCallback = vi.fn();
  const detector: LandmarkDetector = {
    initialize: vi.fn(async () => undefined), close: vi.fn(), isReady: () => true,
    detect: vi.fn((_video, timestampMs) => ({ timestampMs, pose: null, leftHand: null, rightHand: null })),
  };
  const factory = () => detector;
  const wrapper = ({ children }: { children: ReactNode }) => <SignRecognitionContext.Provider value={factory}>{children}</SignRecognitionContext.Provider>;
  const extractFeatures = vi.fn(() => new Float32Array(138));
  const onFrame = vi.fn();
  const { result, rerender, unmount } = renderHook(({ captureActive }) => useLandmarkDetection({
    video, enabled: true, captureActive, frameIntervalMs: 33, previewIntervalMs: 100, onFrame, extractFeatures,
  }), { wrapper, initialProps: { captureActive: false } });
  await waitFor(() => expect(result.current.status).toBe("ready"));
  const tick = (now: number) => { video.currentTime = now / 1000; scheduled(now, {} as VideoFrameCallbackMetadata); };
  act(() => { for (let i = 0; i < 10000; i += 10) tick(i); });
  expect(detector.detect).toHaveBeenCalledTimes(42);
  expect(onFrame).not.toHaveBeenCalled();
  rerender({captureActive:true});
  act(() => { for(let i = 0; i < 30; i++) tick(10000 + 33 * i); });
  expect(onFrame).toHaveBeenCalledTimes(30);
  expect(detector.initialize).toHaveBeenCalledOnce();
  unmount();
});

import { BrowserLandmarkDetector } from "../sign-recognition/infrastructure/browser-landmark-detector";
import { extractLsbFeatures, type LandmarkFrame } from "../sign-recognition/domain/landmarks";
import { measureFrames, sampleInterval } from "./quality-rules";

export type QualityResult = ReturnType<typeof measureFrames> & { features: number[][]; timeMs: number[] };

function summarize(samples: LandmarkFrame[], timeMs: number[]): QualityResult {
  if (!samples.length) throw Error("No se pudo decodificar ningún fotograma.");
  return {
    ...measureFrames(samples), timeMs,
    features: samples.map(frame => {
      const f = extractLsbFeatures(frame);
      if (f.length !== 138 || !f.every(Number.isFinite)) throw Error("Datos de detección inválidos.");
      return Array.from(f, n => Math.round(n * 1e5) / 1e5);
    }),
  };
}

// Decode forward. MediaRecorder WebM files need not expose a seekable duration.
// Initialize before playback so that the model load cannot skip the whole clip.
export async function analyze(media: Blob, signal: AbortSignal, durationMs?: number): Promise<QualityResult> {
  signal.throwIfAborted();
  const detector = new BrowserLandmarkDetector({ preferWorker: true });
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const url = URL.createObjectURL(media);
  const timeMs: number[] = [];
  const interval = sampleInterval(durationMs);
  const samples: LandmarkFrame[] = [];
  let timer = 0, callback = 0, fallback = 0;
  let stopped = false, pending = false, next = 0;
  let abort = () => {};
  const cancelFrame = () => {
    if (callback) video.cancelVideoFrameCallback(callback);
    window.clearTimeout(fallback);
    callback = fallback = 0;
  };

  try {
    await new Promise<void>((resolve, reject) => {
      abort = () => reject(new DOMException("Análisis cancelado.", "AbortError"));
      signal.addEventListener("abort", abort, { once: true });
      timer = window.setTimeout(() => reject(Error("El modelo tardó demasiado en iniciar.")), 75000);
      video.onerror = () => reject(Error("No se pudo leer el video."));
      video.onended = () => { if (!pending) resolve(); };

      function schedule() {
        if (stopped) return;
        if (video.ended || samples.length >= 100) return resolve();
        // Some browsers throttle callbacks for detached video elements.
        const supported = typeof video.requestVideoFrameCallback === "function";
        if (supported) {
          callback = video.requestVideoFrameCallback((_, meta) => {
            callback = 0;
            void sample(meta.mediaTime);
          });
        }
        fallback = window.setTimeout(() => void sample(video.currentTime), supported ? 180 : 35);
      }

      async function sample(time: number) {
        cancelFrame();
        if (stopped || pending) return;
        const stamp = Math.round(time * 1000);
        if (video.readyState < 2 || !Number.isFinite(stamp) || stamp < next) return schedule();
        pending = true;
        try {
          const frame = await detector.detect(video, stamp);
          if (stopped) return;
          samples.push(frame);
          timeMs.push(stamp);
          // Anchor sampling to the video clock, without replaying missed slots.
          next = Math.max(stamp + 1, (Math.floor(stamp / interval) + 1) * interval);
          pending = false;
          schedule();
        } catch (error) { reject(error); }
      }

      video.src = url;
      detector.initialize().then(async () => {
        if (stopped) return;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => reject(Error("Se agotó el tiempo de lectura del video.")), 30000);
        await video.play();
        if (!stopped) await sample(video.currentTime);
      }).catch(reject);
    });
    signal.throwIfAborted();
    return summarize(samples, timeMs);
  } finally {
    stopped = true;
    signal.removeEventListener("abort", abort);
    window.clearTimeout(timer);
    cancelFrame();
    video.onerror = video.onended = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
    detector.close();
  }
}

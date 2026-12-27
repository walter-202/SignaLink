import type { SignClassifier } from "./ports/sign-classifier";

// A model can finish loading after a route change or a camera restart.
export function prepareClassifier(
  create: () => Promise<SignClassifier>,
  onProgress: (message: string) => void,
  onReady: (classifier: SignClassifier) => void,
  onFailure: (cause: unknown) => void,
) {
  let stopped = false;
  let instance: SignClassifier | undefined;
  function release() {
    const current = instance;
    instance = undefined;
    current?.close();
  }
  void (async () => {
    try {
      const created = await create();
      instance = created;
      if (stopped) {
        release();
        return;
      }
      await created.initialize((message) => {
        if (!stopped) onProgress(message);
      });
      if (!stopped) onReady(created);
    } catch (cause) {
      release();
      if (!stopped) onFailure(cause);
    }
  })();
  return () => {
    stopped = true;
    release();
  };
}

import type { Job } from "../domain/neural";
export function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function filename(job: Job) {
  return "SignaLink-" + (job.synthetic ? "QA-" : "") + "v" + job.version + "-r" + job.revision;
}

export function metadata(job: Job) {
  const doc = {
    dataset: job.version,
    parent_id: job.parent_id,
    revision: job.revision,
    synthetic: job.synthetic,
    epochs: job.epochs,
    created_at: job.created_at,
    sha256: job.model_sha256,
    labels: job.metrics?.labels,
    input: { name: "input", shape: [1, 30, 138], dtype: "float32" },
    output: "logits",
    metrics: job.metrics,
  };
  save(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }), filename(job) + ".json");
}

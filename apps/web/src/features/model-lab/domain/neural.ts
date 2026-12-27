export type Dataset = {
  version: number;
  synthetic: boolean;
  samples: { gloss: string; participant: string; split: string }[];
};
export type Comparison = {
  samples: number;
  before: { accuracy: number; macro_f1: number };
  after: { accuracy: number; macro_f1: number };
  classes: { label: string; n: number; before: number; after: number }[];
  new_classes: { label: string; n: number; correct: number }[];
  regressed: boolean;
  regressions: string[];
};
export type Priority = {
  label: string;
  n: number;
  errors: number;
  uncertainty: number;
  priority: number;
  confused_with: string | null;
};
export type Metrics = {
  architecture?: string;
  active?: { policy: string; classes: Priority[]; truncated?: boolean; total?: number };
  replay?: {
    policy?: string;
    truncated?: boolean;
    total?: number;
    allocation?: { label: string; available: number; retained: number }[];
    limit: number;
    available: number;
    retained: number;
    added: number;
    used: number;
    selection_sha256: string;
  };
  resources?: { steps: number; train_tensor_bytes: number; fit_ms: number; cpu_ms: number };
  comparison?: Comparison;
  parent_revision?: number;
  parent_sha256?: string;
  history?: { epoch: number; train_loss: number; val_loss: number }[];
  best_epoch?: number;
  f1_by_label?: number[];
  accuracy: number;
  macro_f1: number;
  loss: number;
  parity_max_abs: number;
  train: number;
  validation: number;
  test: number;
  labels: string[];
};
export const states = {
  queued: "En cola",
  running: "En curso",
  succeeded: "Completado",
  failed: "Fallido",
  cancelled: "Cancelado",
  withdrawn: "Retirado",
};
export type Job = {
  id: string;
  version: number;
  revision: number;
  synthetic: boolean;
  epochs: number;
  status: keyof typeof states;
  created_at: string;
  metrics: Metrics | null;
  model_sha256: string | null;
  error: string | null;
  parent_id: string | null;
};

export type Parent = Pick<Job, "id" | "version" | "revision">;
export const architecture = "temporal-conv-16/v1";

export function readiness(data: Dataset) {
  const owners = new Map<string, string>(),
    labels = new Map<string, Set<string>>();
  for (const row of data.samples) {
    const who = row.participant.trim().toUpperCase();
    const sign = row.gloss.normalize("NFC").trim().replace(/\s+/gu, " ").toUpperCase();
    if (!sign || !who || !["train", "validation", "test"].includes(row.split))
      return "Revisa los datos incompletos.";
    if (owners.has(who) && owners.get(who) !== row.split)
      return "Un participante está en varios grupos. Revisa la versión.";
    owners.set(who, row.split);
    const parts = labels.get(sign) ?? new Set<string>();
    parts.add(row.split);
    labels.set(sign, parts);
  }
  if (labels.size < 2) return "Se necesitan dos señas como mínimo.";
  const missing = [...labels.values()].filter((p) => p.size < 3).length;
  if (missing)
    return (
      "Cada seña requiere entrenamiento, validación y prueba con personas distintas. Señas incompletas · " +
      missing
    );
  return "";
}

export const pct = (v: number) => v.toLocaleString("es-BO", { style: "percent", maximumFractionDigits: 1 });
export const count = (v: number, n: number) => Number.isSafeInteger(v) && v >= 0 && v <= n;
export const rate = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1;
export function validComparison(c: Comparison, m: Metrics) {
  if (
    !Number.isSafeInteger(c.samples) ||
    c.samples <= 0 ||
    ![c.before, c.after].every((s) => s && rate(s.accuracy) && rate(s.macro_f1)) ||
    !Array.isArray(c.classes) ||
    !Array.isArray(c.new_classes) ||
    !Array.isArray(c.regressions) ||
    typeof c.regressed !== "boolean" ||
    !Array.isArray(m.labels)
  )
    return false;
  const all = [...c.classes, ...c.new_classes];
  return (
    all.length === m.labels.length &&
    new Set(all.map((r) => r?.label)).size === all.length &&
    all.every(
      (r) => typeof r?.label === "string" && m.labels.includes(r.label) && count(r.n, m.test) && r.n > 0,
    ) &&
    c.classes.every((r) => count(r.before, r.n) && count(r.after, r.n)) &&
    c.new_classes.every((r) => count(r.correct, r.n)) &&
    c.classes.reduce((s, r) => s + r.n, 0) === c.samples &&
    all.reduce((s, r) => s + r.n, 0) === m.test
  );
}

export const pageSize = 10;

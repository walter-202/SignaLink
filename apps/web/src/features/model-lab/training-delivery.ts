import { levelIds, levels, type Level } from "../sign-recognition/application/recognition-levels";

export { levelIds, levels, type Level };

const MiB = 1024 * 1024;

// Provisional QA budgets. Unknown capability uses the smallest envelope.
export const deliveryProfiles = {
  economy: { title: "Ahorro", modelBytes: MiB, memoryBytes: 32 * MiB, p95Ms: 16 },
  standard: { title: "Estándar", modelBytes: 2 * MiB, memoryBytes: 48 * MiB, p95Ms: 25 },
  high: { title: "Alto rendimiento", modelBytes: 4 * MiB, memoryBytes: 64 * MiB, p95Ms: 33 },
} as const;

export type DeliveryDevice = {
  cores?: number;
  memoryGiB?: number;
  saveData?: boolean;
  online?: boolean;
  wasm?: boolean;
};
export type DeliveryModel = {
  labels: readonly string[];
  modelBytes: number;
  memoryBytes: number;
  p95Ms: number;
};
export type DeliveryPlan = {
  eligible: boolean;
  level: Level | null;
  profile: keyof typeof deliveryProfiles;
  reason: string;
  missing: string[];
};

function classify({ cores = 0, memoryGiB = 0, saveData }: DeliveryDevice): DeliveryPlan["profile"] {
  if (saveData || !Number.isSafeInteger(cores) || !Number.isFinite(memoryGiB) ||
      cores < 4 || memoryGiB < 4) return "economy";
  return cores >= 8 && memoryGiB >= 8 ? "high" : "standard";
}

// Only the language labels are learned by studio jobs. Space is a UI control.
// A partial section must never be advertised as a complete level.
function missingLabels(level: Level, available: Set<string>) {
  return levels[level].labels.filter(label => label !== " " && !available.has(label));
}

/**
 * Preflight one authorized QA revision before fetching it. Repeat with local
 * measurements after the benchmark. The browser retains a random cohort number.
 * This cannot approve a manifest for live use or grant access to its weights.
 */
export function planDelivery(
  requested: Level, model: DeliveryModel, device: DeliveryDevice, share: number, bucket: number,
): DeliveryPlan {
  const profile = classify(device);
  const budget = deliveryProfiles[profile];
  const stop = (reason: string, missing: string[] = []): DeliveryPlan =>
    ({ eligible: false, level: null, profile, reason, missing });

  if (!levelIds.includes(requested)) return stop("Selecciona un nivel de LSB.");
  if (!Number.isInteger(share) || share < 0 || share > 100 ||
      !Number.isInteger(bucket) || bucket < 0 || bucket >= 100)
    return stop("No se pudo verificar la asignación de QA.");
  if (share === 0) return stop("La distribución está pausada.");
  if (bucket >= share) return stop("Este navegador aún no está incluida en esta etapa de QA.");
  if (device.online === false) return stop("Conéctate para verificar la referencia de QA.");
  if (device.wasm === false) return stop("Este navegador no admite WebAssembly.");

  const labels = model?.labels;
  if (!Array.isArray(labels) || labels.length > 512 || new Set(labels).size !== labels.length ||
      labels.some(l => typeof l !== "string" || !l.trim() || l.length > 64 ||
        l !== l.normalize("NFC").trim().toUpperCase()))
    return stop("Revisa las etiquetas del modelo.");
  const available = new Set(labels);
  const basic = missingLabels("basic", available);
  if (basic.length) return stop("Faltan señas básicas en la referencia.", basic);

  // Changing the requested vocabulary cannot shrink an ONNX file.
  if (!Number.isSafeInteger(model.modelBytes) || model.modelBytes < 1 ||
      !Number.isSafeInteger(model.memoryBytes) || model.memoryBytes < model.modelBytes ||
      !Number.isFinite(model.p95Ms) || model.p95Ms < 0)
    return stop("Faltan mediciones válidas de tamaño, memoria o latencia.");
  if (model.modelBytes > budget.modelBytes) return stop("La descarga supera el límite del perfil.");
  if (model.memoryBytes > budget.memoryBytes) return stop("La memoria supera el límite del perfil.");
  if (model.p95Ms > budget.p95Ms) return stop("La latencia supera el límite del perfil.");

  const missing = missingLabels(requested, available);
  // Jobs and places are siblings. Fall back to their shared prerequisite.
  const level = !missing.length ? requested : missingLabels("daily", available).length ? "basic" : "daily";
  const reason = missing.length
    ? "Cobertura parcial. Se puede probar " + levels[level].title + "."
    : "La referencia cubre el nivel solicitado dentro del presupuesto de QA.";
  return { eligible: true, level, profile, reason, missing };
}

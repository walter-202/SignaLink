import { LSB_REFERENCE_V4 } from "../domain/model-catalog";
import type { SignModelManifest } from "../domain/sign-model";

// Exact classifier labels. The space is a control token, not a linguistic sign.
// Keep this contract independent of class order and future changes to a model.
const core = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "LL",
  "M", "N", "Ñ", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
  "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", " ",
  "HOLA", "BUENOS DIAS", "GRACIAS", "POR FAVOR",
] as const;
const daily = [...core, "YO", "NOMBRE", "ES", "MI", "TRABAJO", "VIVO"];
const jobs = ["ABOGADO", "DOCTOR", "ELECTRICISTA", "POLICIA", "PRESIDENTE", "PROFESOR"];
const places = ["LA PAZ", "SUCRE", "COCHABAMBA"];

export const levels = {
  basic: { title: "1 · Básico", labels: core, detail: "Alfabeto, números del 1 al 10, saludos y cortesía." },
  daily: { title: "2 · Presentación personal", labels: daily, detail: "Añade nombre, trabajo y residencia al básico." },
  jobs: { title: "3 · Profesiones", labels: [...daily, ...jobs], detail: "Incluye los niveles 1 y 2 y seis profesiones." },
  places: { title: "3 · Ciudades", labels: [...daily, ...places], detail: "Incluye los niveles 1 y 2, La Paz, Sucre y Cochabamba." },
  general: { title: "General · Todas las secciones", labels: [...daily, ...jobs, ...places], detail: "Incluye los tres niveles y ambas secciones." },
} as const;
export type Level = keyof typeof levels;
export const levelIds = Object.keys(levels) as Level[];

export function covers(model: SignModelManifest, level: Level) {
  if (!model.executionApproved || model.languageCode !== "LSB" || model.taskKind !== "isolated-sign") return false;
  const labels = new Set(model.labels);
  return levels[level].labels.every(label => labels.has(label));
}

// Input is the registry's available list, already checked against executable adapters.
// Allow only validated replacements or the exact existing experimental reference.
export function recommend(models: readonly SignModelManifest[], level: Level, saveResources: boolean) {
  return models.filter(model => covers(model, level) && (
    model.validationStatus === "validated" ||
    (model.id === LSB_REFERENCE_V4.id && model.version === LSB_REFERENCE_V4.version && model.sha256 === LSB_REFERENCE_V4.sha256)
  )).sort((a, b) =>
    Number(b.validationStatus === "validated") - Number(a.validationStatus === "validated") ||
    (saveResources ? a.modelBytes - b.modelBytes : b.labels.length - a.labels.length) ||
    a.modelBytes - b.modelBytes || a.id.localeCompare(b.id)
  )[0];
}

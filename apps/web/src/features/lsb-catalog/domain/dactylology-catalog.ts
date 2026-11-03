export type DactylologyKind = "letter" | "number";
export type DactylologyReadiness =
  | "provisional"
  | "movement-pending"
  | "reference-pending";

export interface DactylologyEntry {
  id: string;
  label: string;
  kind: DactylologyKind;
  clipId: string | null;
  readiness: DactylologyReadiness;
}

const STATIC_LETTERS = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "K", "L", "M", "N",
  "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y",
] as const;

const MOVING_LETTERS = ["CH", "J", "LL", "Ñ", "RR", "Z"] as const;

export const DACTYLOLOGY_CATALOG: readonly DactylologyEntry[] = [
  ...STATIC_LETTERS.map((label) => ({
    id: `letter:${label}`,
    label,
    kind: "letter" as const,
    clipId: `QA_DACTILO_${label}`,
    readiness: "provisional" as const,
  })),
  ...MOVING_LETTERS.map((label) => ({
    id: `letter:${label}`,
    label,
    kind: "letter" as const,
    clipId: null,
    readiness: "movement-pending" as const,
  })),
  ...Array.from({ length: 10 }, (_, index) => {
    const label = String(index + 1);
    return {
      id: `number:${label}`,
      label,
      kind: "number" as const,
      clipId: null,
      readiness: "reference-pending" as const,
    };
  }),
];

export const DACTYLOLOGY_SOURCE_NOTE =
  "Estudios visuales basados en la lámina dactilológica. Requieren validación con referencias LSB y personas usuarias.";

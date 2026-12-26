import { levels } from "../sign-recognition/application/recognition-levels";

// Spanish recording prompts, never additional outputs for the camera.
export const pilotTerms = ["TURNO", "AYUDA", "SÍ", "NO"] as const;
const basic = levels.basic.labels.filter(label => label !== " ");
const splits = ["train", "validation", "test"] as const;
const names = { train: "entrenamiento", validation: "validación", test: "prueba" };
type Sample = { gloss: string; participant: string; split: string };

export function planPilot(samples: readonly Sample[], goal: number) {
  if (!Number.isSafeInteger(goal) || goal < 3) throw Error("Meta de tomas inválida");
  const groups = new Map<string, Map<string, Set<string>>>();
  const counts = new Map<string, number>();
  const owners = new Map<string, string>();
  let conflict = false;
  for (const row of samples) {
    const gloss = row.gloss.normalize("NFC").trim().replace(/\s+/gu, " ").toUpperCase();
    const id = row.participant.trim().toUpperCase();
    if (!id || !gloss || !splits.some(s => s === row.split)) {
      conflict = true;
      continue;
    }
    if (owners.has(id) && owners.get(id) !== row.split) conflict = true;
    owners.set(id, row.split);
    counts.set(gloss, (counts.get(gloss) ?? 0) + 1);
    const people = groups.get(gloss) ?? new Map<string, Set<string>>();
    const ids = people.get(row.split) ?? new Set<string>();
    ids.add(id);
    people.set(row.split, ids);
    groups.set(gloss, people);
  }
  function inspect(label: string) {
    const group = groups.get(label);
    const missing = splits.filter(s => !group?.get(s)?.size).map(s => names[s]);
    const participants = new Set(Array.from(group?.values() ?? []).flatMap(ids => [...ids])).size;
    return {label, missing, participants};
  }
  const rows = pilotTerms.map(label => {
    const {missing, participants} = inspect(label);
    const count = counts.get(label) ?? 0;
    const deficit = Math.max(goal - count, missing.length);
    const next = conflict ? "Revisar la separación de participantes" :
      !count ? "Acordar la glosa y preparar tomas" :
      missing.length ? "Falta " + missing.join(", ") :
      deficit ? "Ampliar las tomas revisadas" : "Revisar resultados de validación";
    return {label, missing, participants, count, deficit, next};
  });
  const missingBasic = basic.filter(label => inspect(label).missing.length);
  return {
    rows, goal, conflict, missingBasic, totalBasic: basic.length,
    complete: !conflict && !missingBasic.length && rows.every(r => r.deficit === 0),
  };
}

// Exact model outputs, including the space control token. Never infer them from the training set.
export function pilotOutputs(labels: readonly string[]) {
  const outputs = new Set(labels);
  return {
    missingBasic: levels.basic.labels.filter(label => !outputs.has(label)),
    missingPilot: pilotTerms.filter(label => !outputs.has(label)),
    duplicate: outputs.size !== labels.length,
  };
}

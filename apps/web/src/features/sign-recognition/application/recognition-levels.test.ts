import { expect, it } from "vitest";
import { LSB_REFERENCE_V4 as v4 } from "../domain/model-catalog";
import type { SignModelManifest } from "../domain/sign-model";
import { covers, levelIds, levels, recommend } from "./recognition-levels";
import { previewCadence } from "./preview-cadence";

const basic: SignModelManifest = {
  ...v4, id: "basic-qa", validationStatus: "validated", labels: levels.basic.labels,
  outputClasses: levels.basic.labels.length, modelBytes: 1000,
};
const all: SignModelManifest = { ...v4, id: "complete-qa", validationStatus: "validated" };

it("retains the basic contract and exactly partitions all v4 outputs", () => {
  expect(levelIds.map(id => levels[id].labels.length)).toEqual([43, 49, 55, 52, 58]);
  expect([...levels.general.labels].sort()).toEqual([...v4.labels].sort());
  for (const id of levelIds) {
    expect(covers(v4, id)).toBe(true);
    expect(recommend([v4], id, true)).toBe(v4);
    expect(levels[id].labels).toEqual(expect.arrayContaining([...levels.basic.labels]));
  }
});

it("never trades a required label for a smaller model, even on constrained devices", () => {
  expect(recommend([basic, all], "basic", true)).toBe(basic);
  expect(recommend([basic, all], "basic", false)).toBe(all);
  expect(recommend([basic, all], "jobs", true)).toBe(all);
  expect(recommend([basic], "places", true)).toBeUndefined();
  for (const label of levels.basic.labels) {
    const missing = { ...basic, labels: basic.labels.filter(l => l !== label) };
    expect(recommend([missing], "basic", true)).toBeUndefined();
  }
});

it("rejects unapproved, foreign and experimental alternatives and keeps v4 as explicit fallback", () => {
  for (const candidate of [{...basic, executionApproved:false}, {...basic, languageCode:"ASL"},
    {...basic, validationStatus:"experimental" as const}, {...v4,sha256:"0".repeat(64)}]) {
    expect(recommend([candidate], "basic", true)).toBeUndefined();
  }
  expect(recommend([v4, basic], "general", true)).toBe(v4);
  expect(recommend([v4, basic], "basic", true)).toBe(basic);
});

it("slows empty previews and returns when hands reappear", () => {
  const preview = previewCadence(100);
  for(let i=0;i<4;i++) preview.observe(false, 10);
  expect(preview.interval()).toBe(250);
  preview.observe(true, 20);
  expect(preview.interval()).toBe(100);
});

it("requires sustained cost changes and respects the saving floor", () => {
  const preview = previewCadence(100);
  preview.observe(true, 72);
  expect(preview.interval()).toBe(100);
  preview.observe(true, 74);
  expect(preview.interval()).toBe(200);
  for(let i=0;i<5;i++) preview.observe(true, 40);
  expect(preview.interval()).toBe(200);
  preview.observe(true, 42);
  expect(preview.interval()).toBe(100);
  const saving = previewCadence(200);
  for(let i=0;i<10;i++) saving.observe(true, 12);
  expect(saving.interval()).toBe(200);
});

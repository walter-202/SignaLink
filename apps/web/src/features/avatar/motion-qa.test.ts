import { describe, expect, it } from "vitest";
import { MOTION_URL, V5_URL, motionStudies, resolveModel } from "./motion-qa";

describe("Avatar model selection", () => {
  it("keeps V5 by default and opts into motion only in QA", () => {
    expect(resolveModel(undefined, false)).toBe(V5_URL);
    expect(resolveModel(undefined, true)).toBe(MOTION_URL);
  });
  it("respects explicit overrides", () => {
    for (const qa of [false, true]) {
      expect(resolveModel("off", qa)).toBeNull();
      expect(resolveModel("/local.glb", qa)).toBe("/local.glb");
    }
  });
  it("pins manual review times", () => {
    expect(motionStudies.find(s => s.clip === "DEMO_POINT")?.time).toBe(1.25);
    expect(motionStudies.find(s => s.clip === "QA_DACTILO_S")?.time).toBe(0.55);
  });
});

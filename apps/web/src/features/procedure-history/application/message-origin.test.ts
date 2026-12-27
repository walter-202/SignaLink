import { describe, expect, it } from "vitest";
import { messageOrigin } from "./message-origin";

describe("messageOrigin", () => {
  it("preserves how a staff response was entered", () => {
    expect(messageOrigin({ sender: "staff", source: "typed" })).toBe("Personal de atención · texto");
    expect(messageOrigin({ sender: "staff", source: "dictation" })).toBe("Personal de atención · dictado del navegador");
    expect(messageOrigin({ sender: "staff", source: "frequent-phrase" })).toBe("Personal de atención · frase frecuente");
  });

  it("distinguishes a reviewed proposal from demonstration data", () => {
    expect(messageOrigin({ sender: "citizen", source: "reviewed-sign" })).toBe("Persona usuaria · propuesta de seña revisada");
    expect(messageOrigin({ sender: "citizen", source: "demo" })).toBe("Persona usuaria · demostración");
  });
});

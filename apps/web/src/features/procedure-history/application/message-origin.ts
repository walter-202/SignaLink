import type { ConversationMessage } from "../domain/types";

export function getMessageSourceLabel(source: ConversationMessage["source"]): string {
  switch (source) {
    case "reviewed-sign": return "seña revisada por personal";
    case "frequent-phrase": return "frase frecuente";
    case "dictation": return "dictado del navegador";
    case "typed": return "texto";
    case "demo": return "demostración";
    default: return "origen no especificado";
  }
}

export function messageOrigin({ sender, source }: Pick<ConversationMessage, "sender" | "source">): string {
  if (sender === "citizen" && source === "reviewed-sign") {
    return "Persona usuaria · propuesta de seña revisada";
  }
  const author = sender === "citizen" ? "Persona usuaria" : "Personal de atención";
  return author + " · " + getMessageSourceLabel(source);
}

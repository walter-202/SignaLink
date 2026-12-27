import type { ConversationMessage } from "@/features/procedure-history/domain/types";

export const interpreterRequest = "Quiero solicitar un intérprete de LSB.";

export type Guide = {
  phase: "welcome" | "camera" | "review" | "reply" | "read" | "done";
  request: string;
  responseId: string | null;
  previous: { request: string; reply: string } | null;
  support: "repeat" | "interpreter" | null;
};

export type GuideAction =
  | { type: "start" | "camera" | "back" | "review" | "accept" | "exit" | "reconsider" | "cancelFollowup" }
  | { type: "write"; value: string }
  | { type: "understood" | "followup" | "repeat" | "interpreter"; responseId: string };

// The written request and the person's feedback are local to the current exchange.
// Neither is a reviewed camera prediction or an official appointment.
export function transition(guide: Guide | null, action: GuideAction, last?: ConversationMessage): Guide | null {
  if (!guide) return action.type === "start"
    ? { phase: "welcome", request: "", previous: null, responseId: null, support: null } : null;
  if (action.type === "exit") return null;
  switch (guide.phase) {
    case "welcome":
      if (action.type === "cancelFollowup" && guide.previous && !guide.request.trim() &&
          last?.id === guide.responseId && last.sender === "staff" && last.state === "sent")
        return { ...guide, phase: "read", request: guide.previous.request, previous: null };
      if (action.type === "write") return { ...guide, request: action.value.slice(0, 500) };
      if (action.type === "camera") return { ...guide, phase: "camera" };
      if (action.type === "review" && guide.request.trim())
        return { ...guide, request: guide.request.trim(), phase: "review" };
      break;
    case "camera":
    case "review":
      if (action.type === "back") return { ...guide, phase: "welcome" };
      if (guide.phase === "review" && action.type === "accept")
        return { ...guide, phase: "reply", support: guide.request === interpreterRequest ? "interpreter" : null };
      break;
    case "done":
      if (action.type === "reconsider") return { ...guide, phase: "read" };
      break;
    case "read":
      if (!("responseId" in action) || action.responseId !== guide.responseId ||
          last?.id !== guide.responseId || last.sender !== "staff" || last.state !== "sent") break;
      if (action.type === "followup")
        return { ...guide, phase: "welcome", previous: {request: guide.request, reply: last.text},
          request: "", support: null };
      if (action.type === "understood") return { ...guide, phase: "done" };
      return { ...guide, phase: "reply", support: action.type };
  }
  return guide;
}

export function onSaved(guide: Guide | null, message: ConversationMessage): Guide | null {
  if (guide?.phase === "camera" && message.sender === "citizen" &&
      message.source === "reviewed-sign" && message.state === "confirmed")
    return { ...guide, phase: "reply", request: message.text };
  if (guide?.phase === "reply" && message.sender === "staff" &&
      message.state === "sent" && message.id !== guide.responseId)
    return { ...guide, phase: "read", responseId: message.id, previous: null, support: null };
  return guide;
}

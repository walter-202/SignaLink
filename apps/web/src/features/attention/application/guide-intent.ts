import type { Guide } from "./turn-guide";

const prompts = {
  greeting: ["Saludo", "Hola. ¿En qué te puedo ayudar?"],
  appointment: ["Pedir un turno", "¿Para qué trámite necesitas el turno?"],
  renewal: ["Renovar un documento", "¿Qué documento necesitas renovar?"],
  bookingRenewal: ["Turno para renovar un documento", "¿Qué documento quieres renovar con ese turno?"],
  requirements: ["Consultar requisitos", "¿De qué trámite necesitas conocer los requisitos?"],
  payment: ["Consultar el costo", "¿De qué trámite quieres saber el costo?"],
  help: ["Pedir ayuda", "¿Qué parte del trámite necesitas resolver?"],
  interpreter: ["Pedir un intérprete", "Voy a consultar si hay un intérprete de LSB disponible."],
  repeat: ["Otra explicación", "¿Qué parte quieres que explique primero?"],
  clarify: ["Hace falta aclarar el mensaje", "¿Puedes contarme qué necesitas con otras palabras o señas?"],
  short: ["Respuesta breve", "¿A qué te refieres? Puedes escribirlo o usar señas."],
} as const;

type Intent = keyof typeof prompts;
type Context = Pick<Guide, "request" | "support" | "previous">;

// Closed patterns over confirmed Spanish text or reviewed sequences of isolated labels.
// Unknown, compound and negated requests fall through to a clarification.
function normalize(text: string) {
  return text.normalize("NFC").toUpperCase().replace(/[¿?¡!.,;:]+/g, " ").trim().replace(/\s+/g, " ");
}

function match(text: string): Intent {
  const message = normalize(text);
  if (/^(HOLA|BUENOS D[IÍ]AS|BUENAS TARDES)$/.test(message)) return "greeting";
  const body = message.replace(/^(HOLA|BUENOS D[IÍ]AS|BUENAS TARDES) /, "")
    .replace(/^POR FAVOR /, "").replace(/ POR FAVOR$/, "");
  if (/^(SÍ|NO)$/.test(body)) return "short";
  if (/^(REPETIR|REPITE|NO ENTEND[IÍ]|PUEDES REPETIR|EXPL[IÍ]CAME DE OTRA FORMA)$/.test(body))
    return "repeat";
  if (/^(CU[AÁ]NTO CUESTA|COSTO|PRECIO)$/.test(body)) return "payment";
  if (/^(QU[EÉ] NECESITO|QU[EÉ] REQUISITOS NECESITO|REQUISITOS)$/.test(body)) return "requirements";

  const request = body.replace(/^YO /, "").replace(/^(QUIERO|NECESITO|QUISIERA) /, "")
    .replace(/^(SOLICITAR|PEDIR|SACAR) /, "").replace(/^UN /, "");
  if (request === "TURNO") return "appointment";
  if (/^TURNO (PARA )?RENOVAR ((MI|EL|UN) )?DOCUMENTO$/.test(request)) return "bookingRenewal";
  if (/^RENOVAR ((MI|EL|UN) )?DOCUMENTO$/.test(request)) return "renewal";
  if (/^INT[EÉ]RPRETE( DE LSB)?$/.test(request)) return "interpreter";
  if (/^AYUDA( PARA ELEGIR EL TR[AÁ]MITE)?$/.test(request)) return "help";
  if (request === "REQUISITOS") return "requirements";
  return "clarify";
}

export function suggestReply(guide: Context, previousAnswer?: string) {
  let intent = guide.support ?? match(guide.request);
  // Use a prior turn only for the specific question it actually answered.
  const linked = intent === "renewal" && guide.previous !== null &&
    match(guide.previous.request) === "appointment" &&
    normalize(guide.previous.reply) === normalize(prompts.appointment[1]);
  if (linked) intent = "bookingRenewal";
  const [title, draft] = prompts[intent];
  return {
    intent, title, linked,
    draft: normalize(previousAnswer ?? guide.previous?.reply ?? "") === normalize(draft) ? null : draft,
  };
}

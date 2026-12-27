import { expect, it } from "vitest";
import { suggestReply } from "./guide-intent";
import { appendRecognizedLabel, isCharacterLabel } from "./sign-transcript";

const suggest = (request: string) => suggestReply({request, previous:null, support:null});

it.each([
  ["HOLA YO TURNO POR FAVOR","appointment"],
  ["Quiero solicitar un turno.","appointment"],
  ["Quiero un turno para renovar mi documento.","bookingRenewal"],
  ["BUENOS DIAS","greeting"],
  ["Necesito ayuda para elegir el trámite.","help"],
  ["YO INTERPRETE POR FAVOR","interpreter"],
  ["¿Qué requisitos necesito?","requirements"],
  ["¿Cuánto cuesta?","payment"],
  ["No entendí.","repeat"],
  ["Sí","short"],
  ["NO","short"],
  ["si","clarify"],
  ["A TURNO B","clarify"],
  ["No quiero un turno","clarify"],
  ["TURNO AYUDA","clarify"],
  ["CANCELAR TURNO","clarify"],
  ["Yo ya tengo un turno","clarify"],
  ["TURNO O INTÉRPRETE","clarify"],
  ["No quiero un intérprete","clarify"],
  ["Quiero un turno para otra persona","clarify"],
])("suggests conservatively for %s",(text,intent)=>{
  expect(suggest(text).intent).toBe(intent);
});

it("reads a reviewed mixed sequence composed by the actual transcriber",()=>{
  const labels=["HOLA","YO","T","U","R","N","O","POR FAVOR"];
  const transcript=labels.reduce((text,label,i)=>
    appendRecognizedLabel(text,label,i>0&&isCharacterLabel(labels[i-1])), "");
  expect(transcript).toBe("HOLA YO TURNO POR FAVOR");
  expect(suggest(transcript).intent).toBe("appointment");
});

it("links only the matching prior exchange and never copies an unknown value",()=>{
  const previous={request:"Turno",reply:"¿Para qué trámite necesitas el turno?"};
  const base={request:"Renovar mi documento",support:null,previous};
  expect(suggestReply(base)).toMatchObject({intent:"bookingRenewal",linked:true});
  expect(suggestReply({...base,previous:{...previous,reply:"¿Dónde?"}}).linked).toBe(false);
  expect(suggestReply({...base,previous:{...previous,request:"No quiero turno"}}).linked).toBe(false);
  expect(suggestReply({...base,support:"interpreter"}).intent).toBe("interpreter");
  expect(suggestReply({...base,support:"repeat"}).intent).toBe("repeat");
  expect(suggestReply({...base,request:"Turno"}).draft).toBeNull();
  expect(suggest("nombre privado").draft).not.toContain("privado");
});

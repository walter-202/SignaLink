import { expect, it } from "vitest";
import { levels, covers, levelIds } from "../sign-recognition/application/recognition-levels";
import { LSB_REFERENCE_V4 } from "../sign-recognition/domain/model-catalog";
import { defaultNotes } from "./attention-catalog";
import { pilotTerms, planPilot, pilotOutputs } from "./training-priorities";

const basic = levels.basic.labels.filter(label => label !== " ");
const samples = [...basic,...pilotTerms].flatMap(gloss => Array.from({length:10}, (_, i) => ({
  gloss, participant:"P-"+i, split:i<6?"train":i<8?"validation":"test",
})));

it("keeps the existing basic contract in every section and the four prompts out of v4", () => {
  expect(basic).toHaveLength(42);
  expect(levelIds.every(id=>covers(LSB_REFERENCE_V4,id))).toBe(true);
  expect(pilotOutputs(LSB_REFERENCE_V4.labels)).toEqual({
    missingBasic:[], missingPilot:["TURNO","AYUDA","SÍ","NO"], duplicate:false,
  });
  expect(defaultNotes("TURNO").priority).toBe("Alta");
  for(const term of ["AYUDA","SÍ","NO"])expect(defaultNotes(term).priority).toBe("Obligatoria");
});

it("requires every basic gloss and counts the space only as a model control", () => {
  const plan=planPilot(samples,10);
  expect(plan.complete).toBe(true);
  expect(JSON.stringify(plan)).not.toContain("P-");
  const partial=planPilot(samples.filter(s=>s.gloss!=="Ñ"||s.split!=="test"),10);
  expect(partial.complete).toBe(false);
  expect(partial.missingBasic).toEqual(["Ñ"]);
  expect(pilotOutputs([...basic,...pilotTerms]).missingBasic).toEqual([" "]);
  expect(pilotOutputs([...levels.basic.labels,...pilotTerms,"NO"]).duplicate).toBe(true);
});

it("does not convert SI into SÍ or mix accented and unaccented examples", () => {
  const data=samples.map(s=>s.gloss==="SÍ"?{...s,gloss:"SI"}:s);
  expect(planPilot(data,10).rows.find(r=>r.label==="SÍ")).toMatchObject({count:0,deficit:10});
  expect(planPilot(data.map(s=>s.gloss==="SI"?{...s,gloss:"si\u0301"}:s),10).complete).toBe(true);
});

it("requires independent splits even when the numerical goal is reached", () => {
  const data=samples.map(s=>s.gloss==="TURNO"?{...s,participant:"P-0",split:"train"}:s);
  const plan=planPilot(data,10);
  expect(plan.complete).toBe(false);
  expect(plan.rows[0]).toMatchObject({count:10,participants:1,deficit:2,missing:["validación","prueba"]});
  expect(planPilot(samples,20).rows.every(r=>r.deficit===10)).toBe(true);
});

it("blocks leakage across different labels and malformed groups", () => {
  for(const row of [
    {participant:" p-0 ",gloss:"OTRA",split:"test"},
    {participant:"",gloss:"SÍ",split:"train"},
    {participant:"P-999",gloss:"NO",split:"unknown"},
  ]){
    expect(planPilot([...samples,row],10)).toMatchObject({conflict:true,complete:false});
  }
  expect(()=>planPilot(samples,0)).toThrow();
});

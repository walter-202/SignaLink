import {expect,it} from "vitest";
import {proposals} from "./catalog";
import {terms,situations,intentId,defaultNotes,essentials,parseDraft,serialize,summarize,reference,section} from "./attention-catalog";

it("maps all studio intents without treating Spanish prompts as recognized signs",()=>{
 expect(situations.map(intentId)).toEqual(proposals.map((_,i)=>i));
 expect(terms).not.toContain(" ");
 expect(terms.filter(t=>reference(t).inCamera)).toHaveLength(57);
 expect(terms).toHaveLength(new Set(terms).size);
 expect(essentials.every(t=>!reference(t).inCamera)).toBe(true);
 expect(section("Ñ")).toBe("Básico");
 expect(section("DOCTOR")).toBe("Profesiones");
});
it("separates written references, camera classes and provisional clips",()=>{
 expect(reference("SÍ")).toMatchObject({inCamera:false,page:58,preview:null});
 expect(reference("NO")).toMatchObject({inCamera:false,page:58,preview:null});
 expect(reference("HOLA")).toMatchObject({inCamera:true,page:56,preview:"Clip de demostración"});
 expect(reference("A").preview).toBe("Pose de deletreo");
 expect(reference("AYUDA").preview).toBeNull();
});
it("keeps compulsory entries and rejects arbitrary fields on import",()=>{
 const draft={AYUDA:defaultNotes("AYUDA")};
 expect(parseDraft(serialize(draft))).toEqual(draft);
 for(const patch of [{priority:"Normal"},{movement:"?"},{approved:true},{participant:"P-111"}]){
  expect(()=>parseDraft(JSON.stringify({schema:"signalink.attention-catalog/v1",edits:{AYUDA:{...draft.AYUDA,...patch}}}))).toThrow();
 }
 expect(()=>parseDraft(serialize({"SIN REVISAR":defaultNotes("X")}))).toThrow();
});
const sample={gloss:"sí",participant:"P-001",region:"LP",split:"test",variant:"A"};
const data={version:3,synthetic:true,samples:[sample,{...sample,split:"test"},{...sample,gloss:"SI"}]};
const job={version:3,revision:4,synthetic:true,metrics:{labels:["SÍ","NO"],f1_by_label:[0.6,0.5],
 active:{policy:"validation/v1",classes:[{label:"SÍ",confused_with:"NO"}]}}};
it("counts unique participants, preserves accents and does not serialize identifiers",()=>{
 const s=summarize(data,3,job);
 expect(s.stats.get("SÍ")).toMatchObject({count:2,people:1,variants:1,regions:1,f1:0.6,confusion:"NO"});
 expect(s.stats.get("NO")?.f1).toBeNull();
 expect(JSON.stringify([...s.stats])).not.toContain("P-001");
});
it("isolates versions and simulation, and rejects ambiguous score mappings",()=>{
 expect(()=>summarize(data,4,job)).toThrow();
 for(const j of [{...job,version:5},{...job,synthetic:false},{...job,metrics:{...job.metrics,labels:["SÍ","sí"]}}]){
  expect(summarize(data,3,j).stats.get("SÍ")?.f1).toBeNull();
 }
});

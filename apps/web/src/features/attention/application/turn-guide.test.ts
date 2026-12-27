import {beforeEach, expect, it, vi} from "vitest";
import {pendingConversation, useAttentionStore} from "./attention-store";
import {addAttentionMessage, finishAttentionRecord} from "../infrastructure/attention-repository";

vi.mock("../infrastructure/attention-repository", () => ({
  addAttentionMessage: vi.fn(), finishAttentionRecord: vi.fn(),
  createAttentionRecord: vi.fn(), listAttentionRecords: vi.fn(),
  reopenAttentionRecord: vi.fn(), updateAttentionRecord: vi.fn(),
}));
const state = useAttentionStore.getState;
const add = vi.mocked(addAttentionMessage);
const finish = vi.mocked(finishAttentionRecord);
beforeEach(() => {
  vi.resetAllMocks();
  useAttentionStore.setState({...useAttentionStore.getInitialState(), activeRecordId:"A", isReady:true,
    records:[{id:"A",databaseId:"db-a",sessionStartedAt:"session",notesRevision:0,status:"active",notes:"",
      procedureType:"Registro ciudadano",startedAt:"session",durationMinutes:0,messages:[]}]});
  add.mockImplementation(async (_,msg,id)=>({...msg,id,time:"10:11"}));
  finish.mockResolvedValue({durationMinutes:2,sessionStartedAt:"session"});
});
function enter() {
  const act=state().guideAction;
  act({type:"start"});
  act({type:"write",value:"  Quiero un turno.  "});
  act({type:"review"});
  act({type:"accept"});
  return act;
}
async function reply(text:string) {
  state().setDraft(text);
  await state().sendReply();
  return state().messages.at(-1)?.id ?? "";
}

it("never persists typed requests or local feedback as reviewed signs",async()=>{
  const act=enter();
  expect(state().guide?.request).toBe("Quiero un turno.");
  expect(add).not.toHaveBeenCalled();
  await state().finishAttention();
  expect(finish).not.toHaveBeenCalled();
  const responseId=await reply("Acércate a la mesa de información.");
  expect(pendingConversation(state())).toBeTruthy();
  act({type:"understood",responseId});
  expect(pendingConversation(state())).toBeNull();
  await state().finishAttention();
  expect(finish).toHaveBeenCalledOnce();
  expect(state().guide).toBeNull();
  expect(state().records[0].status).toBe("completed");
  expect(add).toHaveBeenCalledOnce();
  expect(state().messages[0]).toMatchObject({sender:"staff",source:"typed"});
});

it.each(["repeat","interpreter"] as const)("requires a new reply after %s",async(type)=>{
  const act=enter();
  const first=await reply("Primera respuesta");
  act({type,responseId:first});
  expect(state().guide).toMatchObject({phase:"reply",support:type});
  act({type:"understood",responseId:first});
  expect(pendingConversation(state())).toBeTruthy();
  const second=await reply("Nueva respuesta");
  act({type:"understood",responseId:first});
  expect(state().guide?.phase).toBe("read");
  act({type:"understood",responseId:second});
  expect(state().guide?.phase).toBe("done");
  act({type:"reconsider"});
  expect(pendingConversation(state())).toBeTruthy();
});

it("keeps the draft and request id when a save fails and requires a retry",async()=>{
  const act=enter();
  add.mockRejectedValueOnce(Error("Sin conexión"));
  await reply("Respuesta");
  expect(state().guide?.phase).toBe("reply");
  expect(state().draft).toBe("Respuesta");
  await state().sendReply();
  expect(add.mock.calls[1][2]).toBe(add.mock.calls[0][2]);
  act({type:"understood",responseId:state().messages[0].id});
  finish.mockRejectedValueOnce(Error("Reintenta"));
  await state().finishAttention();
  expect(state().records[0].status).toBe("active");
  expect(state().guide?.phase).toBe("done");
});

it("moves to staff only when the corrected camera message was saved",async()=>{
  const act=state().guideAction;
  act({type:"start"});act({type:"camera"});
  state().startContinuousCapture();
  state().appendModelCapture("HOLA",0.83);
  state().stopContinuousCapture();
  act({type:"exit"});
  expect(state().guide?.phase).toBe("camera");
  state().setCaptureText("Hola, solicito un turno.");
  add.mockRejectedValueOnce(Error("Sin conexión"));
  await state().confirmCapture();
  expect(state().guide?.phase).toBe("camera");
  await state().confirmCapture();
  expect(state().guide).toMatchObject({phase:"reply", request:"Hola, solicito un turno."});
  expect(state().messages).toMatchObject([{sender:"citizen",source:"reviewed-sign",state:"confirmed"}]);
});

it("does not discard pending work or fabricate understanding on exit",()=>{
  state().setDraft("Sin enviar");
  const act=state().guideAction;
  act({type:"start"});
  expect(state().guide).toBeNull();
  state().setDraft("");
  act({type:"start"});act({type:"review"});
  expect(state().guide?.phase).toBe("welcome");
  act({type:"exit"});
  expect(state().guide).toBeNull();
  expect(state().records[0].status).toBe("active");
  expect(add).not.toHaveBeenCalled();
});

it("allows a confirmed follow-up without reusing the old confirmation or storing the typed message",async()=>{
  const act=enter();
  const first=await reply("¿Para qué trámite necesitas el turno?");
  act({type:"followup",responseId:"old"});
  expect(state().guide?.phase).toBe("read");
  act({type:"followup",responseId:first});
  act({type:"cancelFollowup"});
  expect(state().guide).toMatchObject({phase:"read",request:"Quiero un turno.",previous:null});
  act({type:"followup",responseId:first});
  act({type:"write",value:"Sí"});
  act({type:"cancelFollowup"});
  expect(state().guide?.phase).toBe("welcome");
  act({type:"review"});act({type:"accept"});
  expect(state().guide).toMatchObject({phase:"reply",request:"Sí",previous:{request:"Quiero un turno."}});
  act({type:"understood",responseId:first});
  expect(pendingConversation(state())).toBeTruthy();
  const second=await reply("¿Qué documento necesitas renovar?");
  expect(state().guide?.previous).toBeNull();
  act({type:"understood",responseId:first});
  expect(state().guide?.phase).toBe("read");
  act({type:"understood",responseId:second});
  expect(state().guide?.phase).toBe("done");
  expect(state().messages.map(m=>m.sender)).toEqual(["staff","staff"]);
});

it("uses only confirmed camera follow-ups and clears context on exit",async()=>{
  const act=enter();
  const first=await reply("¿Para qué trámite necesitas el turno?");
  act({type:"followup",responseId:first});
  act({type:"camera"});
  state().startContinuousCapture();
  state().appendModelCapture("HOLA",0.9);
  state().stopContinuousCapture();
  state().setCaptureText("RENOVAR DOCUMENTO");
  expect(state().guide?.phase).toBe("camera");
  await state().confirmCapture();
  expect(state().guide).toMatchObject({phase:"reply",request:"RENOVAR DOCUMENTO",
    previous:{reply:"¿Para qué trámite necesitas el turno?"}});
  act({type:"exit"});act({type:"start"});
  expect(state().guide).toMatchObject({previous:null,request:""});
});

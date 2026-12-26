// From apps/web with CHROMIUM pointing at the local executable. No remote requests.
import {build} from "esbuild";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
const dir=mkdtempSync(join(tmpdir(),"review-"));
const fixture=String.raw`
import {createRoot} from "react-dom/client";
import Review from "./src/features/model-lab/Review";
import "./src/features/model-lab/lab.css";
const page=window.scenario;
window.calls=[];
const takes=window.takes=[1,0,0,0,0,0,2,3,1,0].map((intent,i)=>({
 id:"t"+i,intent,region:"LP",participant:"P"+i,revision:0,status:"pending",batch:1,
 duration_ms:1000,consent_confirmed:i!==5,sha256:String(i)
}));
const metrics=takes.map((t,i)=>({take_id:t.id,revision:0,passed:i!==3,decision:i===4?"approved":null,
 synthetic:true,frames:30,motion:35,framing:90,hands:87}));
const samples=takes.map((t,i)=>({participant:t.participant,intent:t.intent,gloss:i===7?"QA-Z":"QA-"+String.fromCharCode(65+t.intent),
 split:i===2?"test":i===9?"validation":"train"}));
samples.push({participant:"P0",intent:2,gloss:"QA-B",split:"train"});
const job={id:"job",version:1,revision:3,synthetic:true,metrics:{active:{policy:"validation/v1",classes:[
 {label:"QA-A",n:2,errors:2,uncertainty:0.6,priority:page==="bad"?9:0.86},
 {label:"QA-B",n:2,errors:0,uncertainty:0.5,priority:0.21}
]}}};
window.client={
 from(name){
  const q={select(s){this.detail=s;return this},eq(){return this},order(){return this},limit(){return this},
   in(){return {data:metrics}},single(){return {data:{can_review:page!=="viewer",synthetic_qa:true}}},
   maybeSingle(){
    window.calls.push(this.detail);
    return {data:page==="missing"||page==="retired"&&this.detail==="id"?null:job};
   },
   then(resolve){resolve({data:[]})}
  };return q;
 },
 rpc(name){
  window.calls.push(name);
  if(name==="studio_cohort_status")return {data:{items:0,same:false}};
  if(name==="studio_training_summary")return {data:{version:1,synthetic:true,samples}};
  throw Error("Unexpected write");
 }
};
createRoot(document.getElementById("root")).render(<Review datasets={false}/>);
`;
await build({stdin:{contents:fixture,resolveDir:process.cwd(),loader:"tsx"},bundle:true,jsx:"automatic",
 outfile:join(dir,"app.js"),define:{"process.env.NODE_ENV":'"production"'},
 plugins:[{name:"offline",setup(ctx){
 ctx.onResolve({filter:/^(?:@\/lib\/supabase\/client|\.\/(studio-db|quality|version-reader))$/},args=>({path:args.path,namespace:"mock"}));
 ctx.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
  export const createClient=()=>window.client, listTakes=async()=>window.takes,
   download=async()=>new Blob([]),analyze=async()=>{},exportVersion=async()=>{};
 `}));
 }}]});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const p=await browser.newPage({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390});
  p.setDefaultTimeout(5000);
  await p.route("**/*",route=>route.abort());
  for(const scenario of ["ok","retired","missing","bad","viewer"]){
   await p.goto("about:blank");
   await p.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><main class="slab" id="root"></main>');
   await p.evaluate(s=>window.scenario=s,scenario);
   await p.addStyleTag({path:join(dir,"app.css")});
   await p.addScriptTag({path:join(dir,"app.js")});
   const first=p.locator(".rv-list button").first();
   await first.waitFor();
   assert.match(await first.innerText(),/^P0/);
   const active=p.getByRole("button",{name:"Priorizar esta página"});
   if(scenario==="viewer"){assert.equal(await active.count(),0);continue}
   await active.click();
   if(scenario==="ok"){
    await p.getByTestId("active-reason").waitFor();
    assert.match(await first.innerText(),/^1 · P1/);
    assert.match(await p.locator(".rv-active").innerText(),/3 con prioridad/i);
    assert.match(await p.locator(".rv-active").innerText(),/ambigüedad \(1\)/);
    assert.match(await p.locator(".rv-active").innerText(),/falta de historial \(1\)/);
    assert.equal(await p.getByPlaceholder("Escribe la glosa revisada").inputValue(),"");
    assert(await p.getByRole("button",{name:"Aprobar"}).isDisabled());
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.SIGNALINK_CAPTURE==="1")await p.screenshot({path:"active-review-"+width+".png",fullPage:true});
    await p.getByRole("button",{name:"Volver al orden original"}).click();
   }else await p.getByText(/Se conserva el orden original/).waitFor();
   assert.match(await first.innerText(),/^P0/);
   assert(!(await p.evaluate(()=>window.calls)).includes("studio_decide"));
  }
  console.log("review",width,"ok");
  await p.close();
 }
}finally{await browser.close();rmSync(dir,{recursive:true,force:true})}

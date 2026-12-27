// Isolated Playwright run. Render the real laboratory page with simulated claims,
// membership, private test clip and MediaPipe metrics. No remote service or camera.
import assert from "node:assert/strict";
import {build} from "esbuild";
import {chromium} from "playwright-core";

const probe=process.env.RUN_INFERENCE_QA ? (await import("./inference-bridge.mjs")).probe : null;
const mock = `
const role=location.pathname.slice(1);
const reviewer=role==="reviewer";
const clip=new Blob(["synthetic"],{type:"video/webm"});
let metrics=[];
export const useOffline=()=>false;
export const isSupabaseConfigured=()=>role!=="setup";
export function redirect(path){throw Error(path)}
export function notFound(){throw Error("404")}
export function createClient(){
 return {
  auth:{async getClaims(){return {data:role==="logged-out"?null:{claims:{sub:role==="outside"?"unknown":"qa"}}}}},
  storage:{from:()=>({download:async()=>({data:clip})})},
  from(table){
   const q={
    select(columns){this.columns=columns;return this},
    eq(k,v){this[k]=v;return this},
    order(){return table==="studio_versions"?{data:[]}:this},
    in(){return {data:metrics}},
    async maybeSingle(){
     if(this.user_id!=="qa")throw Error("identity");
     if(table==="staff_access"&&this.is_active===true)return {data:role==="inactive"?null:{user_id:"qa"}};
     if(table!=="studio_members"||!this.columns.includes("can_review"))throw Error("membership");
     if(role==="unavailable")return {error:true};
     return {data:role==="staff"?null:{user_id:"qa",can_review:reviewer}};
    },
    async single(){return {data:{synthetic_qa:true,can_review:reviewer}}},
    async range(){
     const digest=await crypto.subtle.digest("SHA-256",await clip.arrayBuffer());
     const sha256=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
     return {data:[{id:"take",owner_id:"qa",intent:0,participant:"P-100",consent_ref:"C-123",region:"LP",
       revision:1,batch:3,created_at:"2026-12-20",status:"pending",duration_ms:1500,mime:clip.type,bytes:clip.size,sha256}]};
    }
   };
   return q;
  },
  async rpc(name,data){
   if(name==="studio_cohort_status")return {data:{same:false,items:0}};
   if(name!=="studio_analyze_v2"||data.p_id!=="take")throw Error("unexpected RPC");
   metrics=[{take_id:"take",revision:1,run:"qa",passed:true,hands:90,framing:80,frames:10,motion:50}];
   return {};
  }
 };
}
export async function analyze(){return {hands:90,framing:80,frames:10,motion:50,features:[],timeMs:[]}}
`;

const bundle=await build({
 stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
 import {createRoot} from "react-dom/client";
 import Page from "./src/app/(workspace)/laboratorio/page";
 const root=createRoot(document.getElementById("root"));
 window.cameraCalls=0;
 Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia(){
   window.cameraCalls++;throw new DOMException("Permission denied","NotAllowedError");
 }}});
 Page().then(node=>root.render(node)).catch(error=>root.render(<p id="denied">{error.message}</p>));
 `},
 write:false,bundle:true,jsx:"automatic",outfile:"app.js",
 define:{"process.env.NODE_ENV":'"production"',"process.env.SIGNALINK_LAB_ADMIN_IDS":'"qa"'},
 plugins:[{name:"local",setup(ctx){
  ctx.onResolve({filter:/^(next\/navigation|@\/lib\/supabase\/(server|config|client)|@\/components\/Pwa|\.\/quality)$/},
   ()=>({namespace:"fixture",path:"qa"}));
  ctx.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:mock}));
 }}]
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try {
 for(const width of [390,1440]){
  const mobile=width===390;
  const page=await browser.newPage({viewport:{width,height:844},isMobile:mobile,hasTouch:mobile});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("dialog",dialog=>dialog.accept());
  page.setDefaultTimeout(5000);
  await page.route("**/*",route=>route.request().url().startsWith("http://localhost/")?
   route.fulfill({contentType:"text/html; charset=utf-8",body:'<!DOCTYPE html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:8px;background:#f6f9fb;font:15px Arial}header{text-align:center;background:#fff2db;padding:8px}</style><header>QA aislada · Permisos y tomas simulados</header><main id="root"></main></html>'}):route.abort());
  if (probe) await page.route("**/api/laboratorio/inferencia", async route=>{
    const request=route.request();
    assert.equal(request.postData(),null);
    const res=await probe(new Request(request.url(), {method:request.method(),headers:request.headers()}));
    await route.fulfill({status:res.status,contentType:"application/json",body:await res.text()});
  });
  async function mount(role){
   await page.goto("http://localhost/"+role);
   await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".css")).text});
   await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js")).text});
   await page.locator("#root > *").first().waitFor();
  }
  const button=name=>page.getByRole("button",{name,exact:true});
  const field=name=>page.getByLabel(name,{exact:true});
  const tabs=async allowed=>{
   for(const tab of ["Catálogo","Estudio","Calidad","Revisión","Datasets","Entrenamiento"])
    assert.equal(await button(tab).count(),Number(allowed.includes(tab)),tab);
  };
  const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  for(const [role,result] of Object.entries({setup:"/login?setup=missing","logged-out":"/login",outside:"404",inactive:"404"})){
   await mount(role);
   assert.equal(await page.locator("#denied").innerText(),result);
  }
  await mount("staff");await tabs([]);
  await mount("unavailable");await tabs([]);
  await page.getByText(/No se pudo verificar tu acceso/).waitFor();
  await mount("recorder");await tabs(["Catálogo","Estudio","Calidad","Tareas"]);
  await button("Accesos y recursos").click();
  assert.equal(await button("Probar servidor").count(),0);
  await button("Estudio").click();
  await page.getByTestId("studio-row").waitFor();
  const camera=button("Activar cámara"), reason=page.locator("#st-ready");
  assert.ok(await camera.isDisabled());
  assert.match(await reason.innerText(),/intención/);
  await field("Intención").selectOption("0");
  for(const [name,prefix] of [["Participante","P-"],["Consentimiento","C-"]]){
   const input=field(name);
   for(const suffix of ["12","xxx","123456789"]){
    await input.fill(prefix+suffix);
    assert.equal(await input.inputValue(),prefix+suffix.toUpperCase());
    assert.equal(await input.getAttribute("aria-invalid"),"true");
    assert.match(await reason.innerText(),new RegExp(name));
    assert.ok(await camera.isDisabled());
   }
   await input.fill(prefix.toLowerCase()+"12345678");
   assert.equal(await input.inputValue(),prefix+"12345678");
   assert.equal(await input.getAttribute("aria-invalid"),"false");
  }
  for(const invalid of ["","0","1.5","1000"]){
   await field("Lote").fill(invalid);
   assert.match(await reason.innerText(),/1 al 999/);
   assert.ok(await camera.isDisabled());
  }
  await field("Lote").fill("999");
  assert.match(await reason.innerText(),/Autorización registrada/);
  await field("Autorización registrada").check();
  assert.ok(await camera.isEnabled());
  await field("Participante").fill("P-123");
  assert.ok(!await field("Autorización registrada").isChecked());
  assert.ok(await camera.isDisabled());
  await field("Autorización registrada").check();
  assert.equal(await page.evaluate(()=>window.cameraCalls),0);
  await fits();
  if(process.env.SIGNALINK_CAPTURE==="1")await page.screenshot({path:"Estudio-permisos-"+width+".png",fullPage:true});
  await camera.click();
  await page.getByText(/No se pudo abrir la cámara/).waitFor();
  assert.equal(await page.evaluate(()=>window.cameraCalls),1);
  assert.ok(await camera.isEnabled());
  for(const reviewer of [false,true]){
   if(reviewer){
    await mount("reviewer");
    await button("Accesos y recursos").click();
    await button("Probar servidor").waitFor();
    if(probe){
     await button("Probar servidor").click();
     await page.getByText(/lsb-reference-v4 · 58 clases/).waitFor();
     await fits();
     if(process.env.OFFICE_SHOTS)await page.screenshot({fullPage:true,path:process.env.OFFICE_SHOTS+"/SignaLink-Servidor-"+width+".png"});
    }
    await tabs(["Catálogo","Estudio","Revisión","Tareas","Datasets","Entrenamiento"]);
   }
   await button(reviewer?"Revisión":"Calidad").click();
   await button("Analizar con MediaPipe").click();
   await page.getByText("Calidad suficiente").waitFor();
   await fits();
   await button("Ir a Tareas").waitFor();
   assert.equal(await field("Glosa LSB").count(),0);
   assert.equal(await button("Aprobar").count(),0);
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(width,"OK · accesos, formulario, privacidad, permiso de cámara denegado y calidad por rol");
 }
}finally{await browser.close()}

// A workspace exit must give the user a chance to keep unfinished work.
import {build} from "esbuild";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";

const bundle=await build({
 stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
 import {createRoot} from "react-dom/client";
 import AppShell from "./src/components/layout/AppShell";
 import {useAttentionStore} from "./src/features/attention/application/attention-store";
 window.state=useAttentionStore;
 createRoot(document.getElementById("root")).render(<AppShell showLab><div data-unsaved-take="true"/></AppShell>);`},
 jsx:"automatic",bundle:true,write:false,outfile:"app.js",define:{"process.env.NODE_ENV":'"production"',"process.env":"{}"},
 plugins:[{name:"local",setup(ctx){
  ctx.onResolve({filter:/^(next\/(navigation|link)|@\/lib\/supabase\/client)$/},args=>({namespace:"local",path:args.path}));
  ctx.onLoad({filter:/.*/,namespace:"local"},()=>({resolveDir:process.cwd(),loader:"tsx",contents:`
    export default function Link(props){return <a {...props}/>}
    export const usePathname=()=>"/laboratorio";
    export const useRouter=()=>({replace:path=>window.destination=path,refresh(){}});
    export const createClient=()=>({auth:{signOut:async()=>({error:null})}});
  `}));
 }}]
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
  page.setDefaultTimeout(4500);
  await page.route("**/*",r=>r.fulfill({contentType:"text/html",body:'<div id="root"></div>'}));
  await page.goto("http://localhost/");
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js")).text});
  const exit=page.getByRole("button",{name:"Cerrar sesión",exact:true});
  const messages=[];
  page.on("dialog",async dialog=>{
   messages.push(dialog.message());
   if(messages.length===4)await dialog.accept();else await dialog.dismiss();
  });
  await page.getByRole("link",{name:"Atención",exact:true}).click();
  await exit.click();
  await page.evaluate(()=>{
   document.querySelector("[data-unsaved-take]").dataset.unsavedTake="false";
   window.state.setState({records:[{id:"a",status:"active"}],activeRecordId:"a",draft:"Consulta"});
   sessionStorage.setItem("signalink.clarifications.demo","synthetic");
  });
  await exit.click();
  assert.equal(await page.evaluate(()=>window.destination),undefined);
  await exit.click();
  await page.waitForFunction(()=>window.destination==="/login");
  assert.equal(messages.length,4);
  assert.ok(messages.slice(0,2).every(m=>m.includes("toma")));
  assert.ok(messages.slice(2).every(m=>m.includes("Atención")));
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("signalink.clarifications.demo")),null);
  await page.close();
  console.log(width,"OK · cancelar salida del estudio y cierre con borrador, confirmar y limpiar simulación");
 }
}finally{await browser.close()}

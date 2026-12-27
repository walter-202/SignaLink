// Exercise the production LoginForm with simulated authentication and navigation.
// No credentials, network calls or browser storage are required.
import assert from "node:assert/strict";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import {createRequire} from "node:module";
import {dirname} from "node:path";
const resolve=createRequire(import.meta.url).resolve;
// Resolve one React instance for the component and its UI dependencies.
const alias=Object.fromEntries(["react","react-dom"].map(name=>[name,dirname(resolve(name))]));

const adapter=`
window.login={submits:[],closed:0,refreshes:0};
export const useRouter=()=>({
  replace(path){window.login.destination=path},
  refresh(){window.login.refreshes++}
});
export const createClient=()=>({auth:{
  async signInWithPassword({email,password}){
    window.login.submits.push(email);
    if(email!=="usuario@example.invalid"||password!=="clave.simulada")return {error:{message:"incompleto"}};
    return {error:null}
  },
  async signOut(){window.login.closed++;return {error:null}}
}});
`;
const result=await build({
  alias,
  stdin:{contents:`
    import {createRoot} from "react-dom/client";
    import {LoginForm} from "./src/features/auth/presentation/LoginForm";
    createRoot(document.getElementById("root")).render(<LoginForm accessPending redirectTo={location.pathname}/>);
  `,resolveDir:process.cwd(),loader:"tsx"},
  write:false,bundle:true,outfile:"app.js",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
  plugins:[{name:"offline",setup(ctx){
    ctx.onResolve({filter:/^(?:@\/lib\/supabase\/client|next\/navigation)$/},args=>({path:args.path,namespace:"mock"}));
    ctx.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:adapter}));
  }}]
});

const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",r=>r.request().url().startsWith("http://localhost/")?
      r.fulfill({contentType:"text/html",body:'<!doctype html><html lang="es"><meta name="viewport" content="width=device-width, initial-scale=1"><main id="root"></main></html>'}):r.abort());
    for(const path of ["/laboratorio","/atender","/historial","/administracion","/reportes","/login"]){
      await page.goto("http://localhost"+path);
      await page.addScriptTag({content:result.outputFiles[0].text});
      const email=page.getByLabel("Correo electrónico");
      const password=page.getByLabel("Contraseña");
      const send=page.getByRole("button",{name:"Iniciar sesión"});
      await send.click();
      await email.fill("qa@");
      await password.fill("no");
      await send.click();
      await email.fill(" usuario@example.invalid ");
      await password.fill("");
      await send.click();
      assert.equal(await page.evaluate(()=>window.login.submits.length),0);

      await password.fill("no");
      await send.click();
      await page.getByRole("alert").waitFor();
      assert.equal(await page.evaluate(()=>window.login.destination),undefined);
      await page.getByRole("button",{name:"Cerrar sesión para usar otra cuenta"}).click();
      assert.equal(await email.inputValue(),"");
      assert.equal(await password.inputValue(),"");
      assert.equal(await page.evaluate(()=>window.login.closed),1);

      await email.fill(" usuario@example.invalid ");
      await password.fill("clave.simulada");
      await password.press("Enter");
      await page.waitForFunction(()=>window.login.destination!==undefined);
      assert.equal(await page.evaluate(()=>window.login.destination),path==="/login"?"/inicio":path);
      assert.deepEqual(await page.evaluate(()=>window.login.submits),["usuario@example.invalid","usuario@example.invalid"]);
    }
    assert.deepEqual(errors,[]);
    console.log(width,"LoginForm entradas inválidas, envío, cambio de cuenta y destinos internos OK");
    await page.close();
  }
}finally{await browser.close()}

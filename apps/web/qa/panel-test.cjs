const {chromium,request}=require("playwright"),fs=require("fs"),path=require("path"),assert=require("node:assert/strict");
const base="http://127.0.0.1:4193",qa=process.env.SIGNALINK_QA_URL;
assert(qa && qa === process.env.NEXT_PUBLIC_SUPABASE_URL && /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(qa), "Usa el proyecto de QA configurado");
const mode=process.argv[2], mobile=mode.includes("mobile");
assert(["panel-pc","panel-mobile","panel-edit"].includes(mode));
const out="evidence/"+mode;
const status=[],steps=[],errors=[];
const step=async s=>{steps.push(s);console.log(s)};
fs.mkdirSync(out,{recursive:true});
const user={email:process.env.SIGNALINK_QA_EMAIL,password:process.env.SIGNALINK_QA_PASSWORD};assert(user.email && user.password);
const trim=u=>u.pathname.replace(/(signalink-studio-qa)\/.*/,"$1/clip");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||path.resolve("chromium"),args:['--disable-background-networking','--disable-gpu','--disable-dev-shm-usage','--disk-cache-size=1048576']})
 const net=await request.newContext({baseURL:qa,timeout:40000,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
 const page=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:980},isMobile:mobile,hasTouch:mobile,permissions:[],serviceWorkers:'allow'});
 const touch=mobile?await page.context().newCDPSession(page):null;
 const restore=async()=>{if(touch)await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})};
 await restore();
 const shot=async name=>{await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:"instant"})});await page.waitForTimeout(280);await page.screenshot({path:out+'/'+name+'.png',fullPage:true,animations:'disabled'});await restore()};
 page.setDefaultTimeout(39000);
 page.on('response',r=>{const u=new URL(r.url());if(u.origin===base&&/mediapipe|holistic/.test(u.pathname))console.log(u.pathname,r.status())});
 page.on('worker',()=>console.log("worker started"));
 page.on('pageerror',e=>{errors.push(e.name);console.log('PageError',e.name,e.message.slice(0,100))})
 await page.route(qa+'/**',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==qa||!/^\/(auth\/v1\/(token|user|logout|\.well-known\/jwks\.json)|rest\/v1\/(staff_access|studio_members|studio_takes|studio_assessments|studio_versions|rpc\/(studio_analyze|studio_analyze_v2|studio_decide|studio_freeze|studio_freeze_v2|studio_sample_page|studio_cohort_status|studio_training_summary|studio_tag_variant))|storage\/v1\/object\/(authenticated\/)?signalink-studio-qa(\/.*)?)$/.test(u.pathname))return route.abort();
   try{
    const res=await net.fetch(req,{maxRedirects:0,headers:{...req.headers(),connection:"keep-alive"}});
    const key=[req.method(),trim(u),res.status()];status.push(key);console.log(...key,Date.now());
    if(res.status()>=400)try{const a=await res.json();console.log("Code",String(a.code||a.error||a.statusCode).slice(0,64))}catch{}
    const headers={...res.headers(),'access-control-allow-origin':base};
    await route.fulfill({response:res,headers});await res.dispose()
   }catch(e){console.log("Transport",String(e.message).split('\n')[0].slice(0,110));await route.abort().catch(()=>{})}
 });
 let passed=false;
 try{
   await page.goto(base+'/laboratorio');await page.locator('#staff-email').waitFor();
   await page.evaluate(()=>navigator.serviceWorker.ready.then(r=>r.scope));
   await step('Redirección anónima y service worker activo');
   await page.locator('#staff-email').fill(user.email);
   await page.locator('#staff-password').fill(user.password);
   await page.locator('.login-submit').click();
   await page.getByRole("button",{name:"Estudio",exact:true}).waitFor({timeout:60000});
   assert(status.some(([m,t,s])=>t==='/auth/v1/token'&&s===200));
   await step('Sesión real de personal con acceso al estudio');
   await require('./'+mode+'.cjs')({page,shot,step,base,assert});
   assert(status.some(([m,t,s])=>t==='/rest/v1/rpc/studio_training_summary'&&s===200));
   assert.equal(errors.length,0);
   const cached=await page.evaluate(async()=>{let n=0;for(const k of await caches.keys()){for(const r of await(await caches.open(k)).keys())if(/supabase\.co|^\/laboratorio|studio_takes/.test(new URL(r.url).pathname)||new URL(r.url).origin!==location.origin)n++}return n});
   assert.equal(cached,0);await step('Sin páginas del laboratorio ni objetos de Supabase en Cache Storage');
   await page.locator('[aria-label="Cerrar sesión"]').click();
   await page.locator('#staff-email').waitFor();
   await page.goto(base+'/laboratorio');await page.locator('#staff-email').waitFor();
   assert(status.some(([m,t,s])=>t==='/auth/v1/logout'&&s<300));
   await step("Cierre de sesión y redirección posterior comprobados");passed=true;
 }catch(e){
   console.log("Fallo",e.name,String(e.message).split('\n')[0].slice(0,120),String(e.stack).split('\n').filter(x=>x.includes('.cjs:')).slice(-2).map(l=>l.slice(-45)));
   console.log('Ruta',new URL(page.url()).pathname,await page.locator('.warning,.auth-message').allTextContents().catch(()=>[]));
   if(new URL(page.url()).pathname==='/laboratorio')await shot('diagnostico').catch(()=>{});
   await page.locator('[aria-label="Cerrar sesión"]').click({timeout:4000}).catch(()=>{});
   await page.locator('#staff-email').waitFor({timeout:9000}).catch(()=>{});
   process.exitCode=1;
 }finally{
   fs.writeFileSync(out+'/result.json',JSON.stringify({passed,mode,browser:b.version(),syntheticDataset:true,viewport:page.viewportSize(),steps,status,errors},null,2));await net.dispose();await b.close()
 }
})().catch(e=>{console.log('Error',e.name,String(e.message).slice(0,140));process.exitCode=1})

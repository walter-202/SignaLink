import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const temp=mkdtempSync(join(tmpdir(),"lsb-panel-"));
const mock="const data=Array.from({length:580},(_,i)=>({sha256:String(i).padStart(64,\"0\"),participant:\"P-\"+(100+i),region:\"LP\",gloss:i%2?\"A\":\"B\",split:i<500?\"train\":\"test\",variant:null}));\nconst meta={samples:data,version:1,synthetic:true,schema:\"signalink-lsb-138/v2\"};\nwindow.pages=0;\nexport function createClient(){\n const client={\n   from:()=>client,select:()=>client,is:()=>client,eq:()=>client,\n   order:async()=>({data:[{version:1}]}),single:async()=>({data:{payload:meta}}),\n   rpc:async(name,params)=>{\n    if(name===\"studio_training_summary\")return {data:meta};\n    if(name===\"studio_sample_page\"){\n      window.pages++;\n      return {data:data.slice(params.p_offset,params.p_offset+params.p_limit).map(row=>({...row,timeMs:[0,33,66,99],features:(row.gloss===\"A\"?[1,2,3,4]:[4,3,2,1]).map(n=>Array(138).fill(n))}))};\n    }\n    throw Error(name);\n   }\n };\n return client;\n}";
await build({stdin:{contents:"import {createRoot} from \"react-dom/client\";import Training from \"./src/features/model-lab/Training\";createRoot(document.getElementById(\"root\")).render(<Training/>);",resolveDir:process.cwd(),loader:'tsx'},bundle:true,outfile:join(temp,'app.js'),
 plugins:[{name:"synthetic-qa",setup(ctx){
  ctx.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:"client",namespace:"qa"}));
  ctx.onLoad({filter:/.*/,namespace:"qa"},()=>({contents:mock}));
 }}],jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
 page.setDefaultTimeout(6000);
 page.on('pageerror',e=>console.log(e.message));
 await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;font:14px sans-serif}button,select{font:inherit}</style><main id="root" class="slab"></main>');
 await page.addStyleTag({path:join(temp,"app.css")});
 await page.addScriptTag({path:join(temp,"app.js")});
 const btn=name=>page.getByRole("button",{name,exact:true});
 await btn("Participantes").click();
 assert.equal(await page.getByTestId("signer").count(),50);
 await btn("Ver más participantes").click();
 assert.equal(await page.getByTestId("signer").count(),100);
 await btn("Variantes").click();
 await page.locator("summary").first().click();
 await page.locator(".tr-editor").first().waitFor();
 assert.equal(await page.locator(".tr-editor").count(),25);
 await btn("Modelos").click();
 await btn("Comparar modelos").click();
 await page.getByTestId("temporal-score").waitFor();
 assert.match(await page.getByTestId("temporal-score").innerText(),/100/);
 assert.equal(await page.evaluate(()=>window.pages),19);
 const over=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 console.log({width,over,steps:19,scores:await page.getByTestId("results").innerText()});
 assert.ok(over<=1);
 await page.close();
}
} finally {await browser.close();rmSync(temp,{recursive:true,force:true})}

module.exports=async({page,shot,step,assert})=>{
const btn=name=>page.getByRole("button",{name,exact:true});
const ready=()=>page.getByTestId("panel-ready").waitFor();
await btn("Entrenamiento").click();await ready();
await page.getByLabel("Meta de tomas").selectOption("5");
await page.getByText(/Todas las señas visibles alcanzan/).waitFor();
await page.getByLabel("Buscar seña").fill("ZZZ");
await btn("Limpiar filtros").click();
assert.equal(await page.getByTestId("k-signs").innerText(),"6");
await step("Meta ajustable y recuperación tras búsqueda vacía");
await btn("Variantes").click();
const details=page.locator('.tr details').filter({hasText:/Documento/});
const summary=details.locator('summary');
await summary.click();
const entry=details.locator('input').first();
assert.equal(await entry.inputValue(),"");
await entry.fill("QA-REGIONAL");
async function save(){
 const done=page.waitForResponse(r=>r.url().includes("rpc/studio_training_summary"));
 await details.getByRole("button",{name:"Guardar"}).first().click();
 assert.equal((await done).status(),200);
 await ready();await summary.click()
}
await save();
assert.equal(await entry.inputValue(),"QA-REGIONAL");
await shot("01-etiqueta");
await step("Nueva etiqueta regional guardada y recuperada desde QA");
await entry.fill("");await save();assert.equal(await entry.inputValue(),"");
await step("Etiqueta eliminada sin modificar el dataset");
await page.getByLabel("Dataset",{exact:true}).selectOption("1");
await page.getByTestId('k-samples').filter({hasText:/^12$/}).waitFor();
await btn("Modelos").click();await btn("Comparar modelos").click();
await page.getByText(/Se necesitan dos glosas/).waitFor();assert.equal(await page.getByTestId("model-score").count(),0);
await shot("02-insuficiente");await step("La versión sin participantes de prueba no produce métricas");
}

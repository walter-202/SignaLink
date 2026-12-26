"use strict";

// El runner aporta una sesión temporal de QA y restaura el tacto tras cada captura.
module.exports = async ({ page, shot, step, assert }) => {
  const button = name => page.getByRole("button", { name, exact: true });
  const id = name => page.getByTestId(name);
  const wait = { timeout: 60000 };
  const labels = { "k-signs": 6, "k-people": 10, "k-regions": 3, "k-samples": 48 };

  async function checkMetric(name, value) {
    await id(name).filter({ hasText: new RegExp("^\\s*" + value + "\\s*$") }).waitFor(wait);
    assert.equal((await id(name).innerText()).trim(), String(value), name);
  }
  async function checkLayout() {
    const box = await page.evaluate(() => ({
      width: innerWidth, content: document.documentElement.scrollWidth,
      touch: navigator.maxTouchPoints
    }));
    assert.equal(page.viewportSize().width, 390);
    assert.equal(page.viewportSize().height, 844);
    assert.equal(box.width, 390, "Ancho móvil inesperado");
    assert(box.touch > 0, "Falta emulación táctil");
    assert(box.content <= box.width + 1, "La página rebasa la pantalla móvil");
  }
  async function capture(name) {
    await checkLayout();
    await shot(name);
    await checkLayout();
  }

  assert.equal(new URL(page.url()).pathname.replace(/\/$/, ""), "/laboratorio");
  await button("Entrenamiento").tap();
  await id("panel-ready").waitFor(wait);
  for (const [key, count] of Object.entries(labels)) await checkMetric(key, count);
  assert(await page.locator('.tr-progress b').evaluateAll(els=>els.every(el=>el.offsetHeight<24)));
  await capture("01-cobertura");
  await step("Cobertura móvil verificada con 6 señas, 10 participantes, 3 departamentos y 48 tomas");

  const search = page.getByLabel("Buscar seña", { exact: true });
  await search.tap();
  await search.fill("ayuda");
  await checkMetric("k-signs", 1);
  await checkLayout();
  await search.fill("");
  await checkMetric("k-signs", 6);
  await step("La búsqueda de ayuda filtra una seña y se recuperan las seis al limpiar");

  await button("Participantes").tap();
  await id("signer").nth(9).waitFor(wait);
  assert.equal(await id("signer").count(), 10);
  await capture("02-participantes");
  await step("Listado táctil de diez participantes");

  await button("Variantes").tap();
  await id("variants").waitFor(wait);
  await page.locator(".tr summary").filter({hasText:/Ayuda/}).tap();
  await page.locator(".tr details[open] input").first().waitFor();
  await capture("03-variantes");
  await step("Vista de variantes regionales abierta sin desbordamiento");

  const group=page.locator(".tr details").filter({hasText:/Fecha/});
  const summary=group.locator("summary");
  await summary.tap();
  const variant=group.locator('input').first();
  assert.equal(await variant.inputValue(),"");
  for(const label of ["QA-MOVIL",""]){
    await variant.fill(label);
    const done=page.waitForResponse(r=>r.url().includes("rpc/studio_training_summary"));
    await group.getByRole("button",{name:"Guardar"}).first().tap();
    assert.equal((await done).status(),200);
    await id("panel-ready").waitFor(wait);
    await summary.tap();
    assert.equal(await variant.inputValue(),label);
  }
  await step("Variante móvil guardada, leída y retirada de la versión sintética");
  await button("Modelos").tap();
  await button("Comparar modelos").tap();
  await id("results").waitFor(wait);
  await id("model-score").nth(1).waitFor(wait);
  assert.equal(await id("model-score").count(), 2);
  await capture("04-modelos");
  await step("Dos resultados de modelos en el navegador móvil táctil de 390 × 844");
};

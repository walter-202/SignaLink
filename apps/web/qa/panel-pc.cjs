"use strict";

// Ejecutar mediante el runner de QA en una cuenta de pruebas con las dos versiones sintéticas.
module.exports = async ({ page, shot, step, assert }) => {
  const button = name => page.getByRole("button", { name, exact: true });
  const field = name => page.getByLabel(name, { exact: true });
  const id = name => page.getByTestId(name);
  const timeout = 60000;

  async function metric(name, expected) {
    const target = id("k-" + name);
    await target.filter({ hasText: new RegExp("^\\s*" + expected + "\\s*$") }).waitFor({ timeout });
    assert.equal((await target.innerText()).trim(), String(expected), "Indicador " + name);
  }
  async function fit() {
    const { width, content } = await page.evaluate(() => ({
      width: window.innerWidth,
      content: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    }));
    assert.equal(width, 1440, "Ancho de escritorio inesperado");
    assert(content <= width + 1, "Desbordamiento horizontal en escritorio");
  }
  async function capture(name) {
    await fit();
    await shot(name);
  }
  async function choose(label, value) {
    await field(label).selectOption(value);
    assert.equal(await field(label).inputValue(), value);
  }

  assert.equal(new URL(page.url()).pathname.replace(/\/$/, ""), "/laboratorio");
  await button("Entrenamiento").click();
  await id("panel-ready").waitFor({ timeout });
  await metric("signs", 6);
  await metric("people", 10);
  await metric("regions", 3);
  await metric("samples", 48);
  await capture("01-cobertura");
  await step("Cobertura de 6 señas, 10 participantes, 3 departamentos y 48 tomas");

  await choose("Departamento", "LP");
  await metric("samples", 16);
  await capture("02-region");
  await choose("Departamento", "all");
  await metric("samples", 48);
  await step("La Paz filtra 16 tomas y al quitar el filtro se recuperan las 48");

  await button("Modelos").click();
  await button("Comparar modelos").click();
  await id("results").waitFor({ timeout });
  const scores = id("model-score");
  await scores.nth(1).waitFor({ timeout });
  assert.equal(await scores.count(), 2, "Se esperaban dos resultados de evaluación");
  for (const row of await scores.all()) assert(await row.isVisible());
  await capture("03-modelos");
  await step("Dos modelos con resultados visibles en escritorio");

  await choose("Dataset", "1");
  await metric("samples", 12);
  await button("Cobertura").click();
  await metric("samples", 12);
  await fit();
  await step("Dataset v1 con 12 tomas al volver a Cobertura y sin desbordamiento a 1440 px");
};

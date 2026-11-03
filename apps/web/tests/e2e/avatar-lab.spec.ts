import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("loads and plays the local V5.32 technical rig in the fixed-front lab", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const modelResponse = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/avatars/signalink_avatar_v5_refined.glb",
  );

  await page.goto("/avatar-lab?study=L");
  await expect(page.getByRole("heading", { name: "Laboratorio de avatar 3D" })).toBeVisible();
  await expect(page.getByText("V5.32 · rig glTF")).toBeVisible();
  await expect(page.getByText("43 articulaciones · 1 skin")).toBeVisible();
  await expect(page.getByText("17 técnicos · 24 letras provisionales", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/6 letras requieren clips con trayectoria/)).toBeVisible();
  await expect(page.getByText("No LSB validado", { exact: false })).toBeVisible();

  const response = await modelResponse;
  expect(response.status()).toBe(200);
  const downloadedModel = await response.body();
  const hash = (value: Buffer) => createHash("sha256").update(value).digest("hex");
  expect(hash(downloadedModel)).toBe(hash(readFileSync("public/avatars/signalink_avatar_v5_refined.glb")));

  const clipPicker = page.getByLabel("Clip técnico");
  const viewPicker = page.getByLabel("Vista de inspección");
  await expect(clipPicker.locator("option")).toHaveCount(42, { timeout: 30_000 });
  await expect(clipPicker).toHaveValue("QA_DACTILO_L");
  await expect(clipPicker.locator("option", { hasText: "DEMO_ELBOW_STRESS" })).toHaveCount(1);
  await expect(page.getByTestId("avatar-lab-viewer").locator("canvas")).toBeVisible();
  const canvas = page.getByTestId("avatar-lab-viewer").locator("canvas");
  const inspectionFrames: Buffer[] = [];
  for (const view of ["portrait", "three-quarter", "profile"]) {
    await viewPicker.selectOption(view);
    await page.waitForTimeout(250);
    inspectionFrames.push(await canvas.screenshot({ path: test.info().outputPath(`v5.32-face-${view}.png`) }));
  }
  expect(new Set(inspectionFrames.map((frame) => frame.toString("base64"))).size).toBe(3);
  await viewPicker.selectOption("front");
  const seek = page.getByLabel("Fotograma de inspección:", { exact: false });
  const webglReady = await page.getByTestId("avatar-lab-viewer").locator("canvas").evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    return canvas.width > 0 && canvas.height > 0
      && Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  });
  expect(webglReady).toBe(true);
  await seek.fill("0.8");
  await page.waitForTimeout(160);
  const initialLetterFrame = await canvas.screenshot();

  await clipPicker.selectOption("DEMO_ELBOW_STRESS");
  await page.getByRole("button", { name: "Reproducir clip" }).click();
  await expect(page.getByRole("button", { name: "Pausar clip" })).toBeVisible();
  await page.waitForTimeout(400);
  await expect(page.getByRole("button", { name: "Pausar clip" })).toBeVisible();
  // Pausing replaces the button's accessible name during the same click; invoke
  // the visible control directly so locator re-resolution cannot race that text change.
  await page.getByRole("button", { name: "Pausar clip" }).evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.getByRole("button", { name: "Reproducir clip" })).toBeVisible();
  await clipPicker.selectOption("DEMO_HEAD_TURN");
  const front = await canvas.screenshot();
  await seek.fill("1.2");
  await page.waitForTimeout(200);
  expect((await canvas.screenshot()).equals(front)).toBe(false);
  await page.screenshot({ path: test.info().outputPath("v5.32-head-turn.png") });
  await clipPicker.selectOption("DEMO_MOUTH_OPEN");
  await expect(seek).toHaveValue("0");
  const mouthClosed = await canvas.screenshot();
  await seek.fill("0.8");
  await page.waitForTimeout(100);
  expect((await canvas.screenshot()).equals(mouthClosed)).toBe(false);
  for (const facialClip of ["DEMO_BROW_LIFT", "DEMO_CHEEK_SMILE", "DEMO_EYE_BLINK"]) {
    await clipPicker.selectOption(facialClip);
    await expect(seek).toHaveValue("0");
    const restingFace = await canvas.screenshot();
    await seek.fill("0.8");
    await page.waitForTimeout(100);
    expect((await canvas.screenshot()).equals(restingFace)).toBe(false);
  }
  const postureFrames: Buffer[] = [];
  for (const clip of ["QA_DACTILO_A", "QA_DACTILO_B", "QA_DACTILO_C", "QA_DACTILO_L", "QA_DACTILO_N", "QA_DACTILO_Y"]) {
    await clipPicker.selectOption(clip);
    await page.getByLabel("Fotograma de inspección:", { exact: false }).fill("0.8");
    await page.waitForTimeout(120);
    postureFrames.push(await canvas.screenshot());
  }
  expect(new Set(postureFrames.map((frame) => frame.toString("base64"))).size).toBeGreaterThan(3);
  for (const clip of ["DEMO_FIST", "DEMO_WRIST_FLEX", "HOLA"]) {
    await clipPicker.selectOption(clip);
    await page.getByLabel("Fotograma de inspección:", { exact: false }).fill("0.8");
    await expect(canvas).toBeVisible();
  }
  await clipPicker.selectOption("QA_DACTILO_L");
  await seek.fill("0.8");
  await page.waitForTimeout(120);
  const finalLetterFrame = await canvas.screenshot();
  expect(finalLetterFrame.equals(initialLetterFrame)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("v5.32-dactilo-l.png") });
  await page.getByRole("button", { name: "Detener", exact: true }).click();
  await expect(page.getByLabel("Fotograma de inspección:", { exact: false })).toHaveValue("0");
  expect(pageErrors).toEqual([]);
});

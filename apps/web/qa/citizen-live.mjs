/**
 * Desde apps/web: node qa/citizen-live.mjs con Next ya iniciado en loopback.
 * Requiere playwright-core, Chromium, @supabase/supabase-js y una cuenta staff
 * desechable y exclusiva, sin historial ni acceso a información real.
 * Inyectar en el proceso SIGNALINK_QA_EMAIL, SIGNALINK_QA_PASSWORD,
 * SIGNALINK_QA_BASE_URL (ej. http://127.0.0.1:4193), SIGNALINK_QA_URL,
 * NEXT_PUBLIC_SUPABASE_URL (idéntica a QA) y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
 * Opcionales: CHROMIUM y SIGNALINK_EVIDENCE_DIR (directorio privado).
 * Usa la PWA para crear dos atenciones y seis mensajes sintéticos en total.
 * Cada sesión verifica recarga, cierre y logout. La comprobación independiente
 * usa el SDK con los permisos de esa misma cuenta y solo realiza lecturas.
 * No aprovisiona ni borra cuentas ni datos. Tras la prueba, verificar y retirar
 * únicamente los datos de esa cuenta mediante la administración autorizada.
 */
import { createHash } from "node:crypto";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";

const env = process.env;
const qa = env.SIGNALINK_QA_URL;
const base = env.SIGNALINK_QA_BASE_URL;
const email = env.SIGNALINK_QA_EMAIL;
const password = env.SIGNALINK_QA_PASSWORD;
const publicKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const out = env.SIGNALINK_EVIDENCE_DIR;
if (!email || !password || !publicKey || !qa || !base || !env.NEXT_PUBLIC_SUPABASE_URL) {
  console.error("QA omitida. Faltan parámetros de la PWA, proyecto o cuenta de prueba. No se inició sesión.");
  process.exit(2);
}
if (
  !/^http:\/\/(127\.0\.0\.1|localhost):[1-9]\d{0,4}$/.test(base) ||
  Number(base.split(":").at(-1)) > 65535 ||
  qa !== env.NEXT_PUBLIC_SUPABASE_URL ||
  !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(qa) ||
  !publicKey.startsWith("sb_publishable_")
) {
  console.error("Destino o clave pública no admitidos. No se inició sesión.");
  process.exit(2);
}

const replies = [
  "Hola",
  "Hola. Para recoger su tarjeta, presente su documento de identidad en la ventanilla 3.",
  "Lleve su documento de identidad a la ventanilla 3.",
];
const created = new Set();
let stage = "preparación";
let owner;
function verify(condition) {
  if (!condition) throw new Error("No se cumplió la comprobación");
}

// Use exact counts before retrieving any rows. Never print IDs, tokens, server
// payloads, request headers, Playwright error text or unmasked login fields.
async function verifyRecords(createClient) {
  const client = createClient(qa, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  verify(!signed.error && signed.data.user);
  try {
    const user = signed.data.user.id;
    owner ??= user;
    verify(user === owner);
    const staff = await client.from("staff_access").select("is_active").eq("user_id", user).single();
    verify(!staff.error && staff.data?.is_active === true);
    for (const [table, n] of [
      ["attentions", created.size],
      ["attention_messages", created.size * 3],
    ]) {
      const result = await client
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq("owner_id", user);
      verify(!result.error && result.count === n);
    }
    for (const id of created) {
      const record = await client
        .from("attentions")
        .select("status")
        .eq("owner_id", user)
        .eq("id", id)
        .single();
      verify(!record.error && record.data?.status === "completed");
      const messages = await client
        .from("attention_messages")
        .select("body,sender,state")
        .eq("owner_id", user)
        .eq("attention_id", id)
        .order("created_at")
        .order("id");
      verify(
        !messages.error &&
          messages.data?.length === 3 &&
          messages.data.every((m, i) => m.sender === "staff" && m.state === "sent" && m.body === replies[i]),
      );
    }
  } finally {
    verify(!(await client.auth.signOut({ scope: "local" })).error);
  }
}

async function run(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 900 },
    isMobile: width === 390,
    hasTouch: width === 390,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    locale: "es-BO",
    timezoneId: "America/La_Paz",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const dialog = page.getByRole("dialog");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  let errors = 0,
    loggedIn = false,
    glb = 0;
  page.on("pageerror", () => errors++);
  page.on("response", (r) => {
    if (r.url() === base + "/avatars/signalink_avatar_v5_refined.glb" && r.ok()) glb++;
  });
  // Do not replace any API response or allow a misconfigured build to send
  // credentials to another project.
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === base || (url.origin === qa && /^\/(auth|rest)\/v1\//.test(url.pathname)))
      return route.continue();
    return route.abort();
  });
  async function shot(name, focus) {
    stage = width + " · " + name;
    if (focus) await focus.scrollIntoViewIfNeeded();
    verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (await dialog.count())
      verify(
        await dialog
          .first()
          .evaluate((d) => d.contains(document.activeElement) && d.scrollWidth <= d.clientWidth + 1),
      );
    if (!out) return;
    // Limit captures to the workspace or the open dialog, never the account shell.
    const target = (await dialog.count()) ? dialog.first() : page.locator("main .workspace-page").first();
    verify(await target.isVisible());
    verify(!(await target.innerText()).toLowerCase().includes(email.toLowerCase()));
    await target.screenshot({
      path: join(out, "live-" + width + "-" + name + ".png"),
      animations: "disabled",
      mask: [page.locator(".attention-page-heading .eyebrow, input[type=email],input[type=password]")],
    });
  }
  const response = (path, method) =>
    page.waitForResponse(
      (r) =>
        new URL(r.url()).origin === qa &&
        new URL(r.url()).pathname === path &&
        r.request().method() === method,
    );
  async function request(path, method, action) {
    const [r] = await Promise.all([response(path, method), action()]);
    verify(r.ok());
    return r;
  }
  async function handBack(choice) {
    await click(choice);
    await dialog.getByRole("heading", { name: "Devuelva la pantalla al personal" }).waitFor();
    verify((await dialog.locator("canvas").count()) === 0);
    await shot("devolver-" + repliesShown);
    await click("Personal · Volver a la atención");
    await dialog.waitFor({ state: "hidden" });
  }
  let repliesShown = 0;
  async function logout() {
    await request("/auth/v1/logout", "POST", () => click("Cerrar sesión"));
    loggedIn = false;
    await page.waitForURL((u) => u.origin === base && u.pathname === "/login");
    await page.goto(base + "/atender");
    await page.locator("#staff-email").waitFor();
    verify(new URL(page.url()).pathname === "/login");
  }
  try {
    stage = width + " · inicio de sesión";
    await page.goto(base + "/atender");
    await page.locator("#staff-email").waitFor();
    const login = new URL(page.url());
    verify(login.origin === base && login.pathname === "/login");
    await page.locator("#staff-email").fill(email);
    await page.locator("#staff-password").fill(password);
    await request("/auth/v1/token", "POST", () => page.locator(".login-submit").click());
    loggedIn = true;
    await page.waitForURL((u) => u.origin === base && u.pathname === "/atender");
    const start = button("Iniciar atención");
    await start.or(button("Iniciar nueva atención")).first().waitFor();
    await shot("01");
    const begin = (await start.isVisible()) ? "Iniciar atención" : "Iniciar nueva atención";
    const creation = await request("/rest/v1/attentions", "POST", () => click(begin));
    const row = await creation.json();
    verify(row.id && !created.has(row.id) && row.status === "active");
    created.add(row.id);
    await button("Elegir canal").waitFor();
    await shot("02");
    await click("Elegir canal");
    await shot("03");
    await dialog.getByRole("button", { name: /Escribir mi consulta/ }).click();
    const query = dialog.getByRole("textbox", { name: "Mi consulta", exact: true });
    await query.fill("¿Dónde puedo recoger mi tarjeta?");
    await shot("04");
    await page.keyboard.press("Escape");
    await shot("05");
    await click("Seguir escribiendo");
    await click("Mostrar al personal");
    await click("Corregir consulta");
    await query.fill("¿Qué necesito para recoger mi tarjeta?");
    await click("Mostrar al personal");
    await shot("06");
    await click("Borrar y preparar respuesta");
    const draft = page.getByLabel("Respuesta para la conversación");
    const share = button("Mostrar al ciudadano");
    async function send() {
      await draft.fill(replies[repliesShown]);
      verify((await share.count()) === 0);
      if (!repliesShown) await shot("07", draft);
      const saved = await request("/rest/v1/attention_messages", "POST", () => click("Enviar respuesta"));
      const message = await saved.json();
      verify(
        message.attention_id === row.id && message.body === replies[repliesShown] && message.state === "sent",
      );
      repliesShown++;
      await share.waitFor();
      if (repliesShown === 1) await shot("08", share);
      await share.click();
      await dialog.locator("blockquote").waitFor();
      verify(
        (await dialog.innerText()).includes(replies[repliesShown - 1]) &&
          !(await dialog.innerText()).includes(row.reference),
      );
    }
    await send();
    await shot("09");
    verify(glb === 0);
    await click("Ver saludo animado");
    await button("Reproducir").waitFor();
    verify(glb === 1);
    const canvas = dialog.locator("canvas");
    const frame = async () =>
      createHash("sha256")
        .update(await canvas.screenshot())
        .digest("hex");
    const rest = await frame();
    await click("Más lento");
    await click("Reproducir");
    await page.waitForTimeout(1250);
    await click("Pausar");
    await page.waitForTimeout(180);
    const paused = await frame();
    await shot("10");
    verify(rest !== paused && paused === (await frame()));
    await click("Reproducir");
    await button("Repetir").waitFor();
    await shot("11");
    await click("Repetir");
    await button("Pausar").waitFor();
    await handBack("Sí, entendí");
    await send();
    verify((await button("Ver saludo animado").count()) === 0);
    await click("Ampliar texto");
    await shot("12");
    await handBack("Explícamelo de otra forma");
    await page.locator("#response-draft:focus").waitFor();
    await shot("13", draft);
    await send();
    await shot("14");
    await handBack("Pedir intérprete");
    await page.getByText(/Aún no se envió una solicitud/).waitFor();
    await shot("15", share);
    await share.click();
    await click("Sí, entendí");
    await click("Personal · Volver a la atención");
    await page.reload();
    await button("Elegir canal").waitFor();
    const messages = page.locator("#chat-area .message-text");
    verify(JSON.stringify(await messages.allTextContents()) === JSON.stringify(replies));
    verify((await share.count()) === 0);
    await shot("recarga", messages.first());
    await click("Finalizar atención");
    await button("Sí, finalizar").waitFor();
    await shot("16");
    await request("/rest/v1/attentions", "PATCH", () => click("Sí, finalizar"));
    await button("Iniciar nueva atención").waitFor();
    await shot("17");
    stage = width + " · salida";
    await logout();
    verify(!errors);
  } finally {
    if (loggedIn) {
      try {
        await logout();
      } catch {
        console.error("No se confirmó la salida de la cuenta de QA. Revisar la sesión antes de continuar.");
      }
    }
    await context.close();
  }
}

try {
  const { chromium } = await import("playwright-core");
  const { createClient } = await import("@supabase/supabase-js");
  if (out) await mkdir(out, { recursive: true, mode: 0o700 });
  stage = "cuenta temporal vacía y habilitada";
  await verifyRecords(createClient);
  stage = "Chromium";
  const browser = await chromium.launch({
    executablePath: env.CHROMIUM,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    for (const width of [1440, 390]) {
      await run(browser, width);
      stage = width + " · comprobación de registros cerrados";
      await verifyRecords(createClient);
      console.log(width, "OK · sesión real, avatar, tres mensajes persistentes, cierre y salida");
    }
  } finally {
    await browser.close();
  }
} catch {
  console.error("QA sin completar en " + stage + ". Atenciones creadas confirmadas: " + created.size);
  process.exitCode = 1;
}

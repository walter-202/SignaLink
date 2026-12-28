// Sample the actual viewer at fixed clip times using the same GLB and camera as the PWA.
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const out = process.env.SIGNALINK_EVIDENCE_DIR;
assert.ok(out, "Set SIGNALINK_EVIDENCE_DIR to an empty output directory");
mkdirSync(out, { recursive: true });
const path = "/avatars/signalink_avatar_v5_refined.glb",
  glb = readFileSync("public" + path);
assert.equal(
  createHash("sha256").update(glb).digest("hex"),
  "5969f25243f2d282fc7c6cf9608d4b7160f46c786ce2013aea4aa91269202a79",
);
const script = (
  await build({
    stdin: {
      loader: "tsx",
      resolveDir: process.cwd(),
      contents: `
 import {createRoot} from "react-dom/client";
 import {flushSync} from "react-dom";
 import Scene from "./src/features/avatar/AvatarScene";
 import {V5_URL} from "./src/features/avatar/motion-qa";
 const root=createRoot(document.getElementById("scene"));
 window.sample=(t,view)=>flushSync(()=>root.render(<Scene modelUrl={V5_URL} animationName="HOLA" isPlaying={false}
   isLooping={false} speed={1} autoFrame inspectionView={view} seekTime={t}
   onAnimationsLoaded={names=>{window.ready=names.includes("HOLA")}} onPlaybackEnded={()=>{}}/>));
 window.sample(0,"front");
 `,
    },
    bundle: true,
    write: false,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  })
).outputFiles[0].text;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 512 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost") return route.abort();
    if (url.pathname === path) return route.fulfill({ body: glb, contentType: "model/gltf-binary" });
    if (url.pathname === "/")
      return route.fulfill({
        contentType: "text/html",
        body: '<!DOCTYPE html><style>*{margin:0}#scene{height:100vh}</style><div id="scene"></div>',
      });
    return route.abort();
  });
  await page.goto("http://localhost/");
  await page.addScriptTag({ content: script });
  await page.waitForFunction(() => window.ready);
  const frame = async (t, view, file) => {
    await page.evaluate(
      async ([time, preset]) => {
        window.sample(time, preset);
        for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
      },
      [t, view],
    );
    return page.screenshot({ path: join(out, file + ".png") });
  };
  const faces = [];
  for (const [name, t] of [
    ["neutral", 0],
    ["blink", 0.31],
    ["brows", 0.601],
    ["cheeks", 1.004],
    ["end", 2],
  ]) {
    const png = await frame(t, "portrait", name);
    faces.push(createHash("sha256").update(png).digest("hex"));
  }
  assert.equal(new Set(faces.slice(0, 4)).size, 4);
  assert.equal(faces[0], faces.at(-1));
  console.log("Portrait and neutral return OK");
  for (let i = 0; i <= 60; i++) await frame(i / 30, "front", "pose-" + String(i).padStart(2, "0"));
  assert.deepEqual(errors, []);
  console.log("61 samples · 30 Hz · HOLA");
} finally {
  await browser.close();
}

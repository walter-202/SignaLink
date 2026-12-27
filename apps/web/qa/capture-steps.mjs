// Run from apps/web with Node 24 and CHROMIUM pointing to a local browser.
// Set SIGNALINK_EVIDENCE_DIR to a fresh folder to group multiple suites.
// Deliberately fail on collisions. A complete run writes one JSON index per viewport.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const base = resolve(process.env.SIGNALINK_EVIDENCE_DIR || "test-results");
mkdirSync(base, { recursive: true });
const output = process.env.SIGNALINK_EVIDENCE_DIR ? base : mkdtempSync(join(base, "evidence-"));
console.log("Output:", output);

function save(file, contents) {
  writeFileSync(join(output, file), contents, { flag: "wx" });
}

// Render actual links in isolated React mounts without starting a Next server.
export const shellPlugin = {
  name: "evidence-shell",
  setup(ctx) {
    ctx.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "local-link" }));
    ctx.onLoad({ filter: /.*/, namespace: "local-link" }, () => ({
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: "export default props => <a {...props}/>"
    }));
  }
};

export function styles(bundle) {
  return [
    readFileSync("src/design-system/tokens.css", "utf8"),
    readFileSync("src/app/globals.css", "utf8").replace(/^@import .*;$/gm, ""),
    bundle?.outputFiles.find(file => file.path.endsWith(".css"))?.text
  ].join("\n");
}

export function observe(page, prefix, count, index, { viewportOnly = false } = {}) {
  const { width, height } = page.viewportSize();
  const steps = [];

  async function evidence(id, target, role, title, action, outcome) {
    assert.equal(id, prefix + String(steps.length + 1).padStart(2, "0"));
    await target.waitFor({ state: "visible" });
    if (viewportOnly) {
      await target.evaluate(element => {
        const box = element.getBoundingClientRect();
        if (box.top < 75 || box.bottom > innerHeight - 25)
          element.scrollIntoView({ block: "center", behavior: "instant" });
      });
      await page.mouse.move(width - 1, height - 1);
    } else {
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id + " overflows");
    const box = await target.boundingBox();
    const fullPage = !viewportOnly && !(await page.getByRole("dialog").count());
    const png = await page.screenshot({ fullPage, animations: "disabled" });
    const imageHeight = png.readUInt32BE(20);
    assert.equal(png.readUInt32BE(16), width);
    if (!fullPage) assert.equal(imageHeight, height);
    assert.ok(box && box.width > 0 && box.height > 0 && box.x >= 0 && box.y >= 0 &&
      box.x + box.width <= width + 0.5 && box.y + box.height <= imageHeight + 0.5,
      id + " outside image " + JSON.stringify(box));
    const x = Math.round(box.x), y = Math.round(box.y);
    const focus = {
      x, y,
      w: Math.min(width - x, Math.round(box.width)),
      h: Math.min(imageHeight - y, Math.round(box.height))
    };
    const file = "E2E-" + id + "-" + width + ".png";
    save(file, png);
    steps.push({ id, file, role, title, action, outcome, width, height: imageHeight, focus });
    console.log(id, width, imageHeight, title);
  }

  function finish() {
    assert.equal(steps.length, count);
    save(index + "-" + width + ".json", JSON.stringify(steps, null, 2));
  }

  return { evidence, finish };
}

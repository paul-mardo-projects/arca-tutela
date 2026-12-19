import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PADLOCK_DIAL_ITEMS, digitToAngleRadians } from "../public/padlock-shader.mjs";
import { createArcaTutelaApp } from "../server/app.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Tarcza kłódki ma dokładnie 9 pozycji (8 sekcji + 1 'Nowe funkcjonalności wkrótce')", () => {
  assert.equal(PADLOCK_DIAL_ITEMS.length, 9);
  const digits = PADLOCK_DIAL_ITEMS.map((item) => item.digit);
  assert.deepEqual(digits, ["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  assert.equal(new Set(digits).size, 9);

  const soonItems = PADLOCK_DIAL_ITEMS.filter((item) => item.action === "soon");
  assert.equal(soonItems.length, 1);
  assert.match(soonItems[0].label, /Nowe funkcjonalności wkrótce/);

  const html = readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  for (const item of PADLOCK_DIAL_ITEMS) {
    if (item.action === "tab") {
      assert.ok(html.includes(`id="tab-${item.tab}"`), `Brak panelu #tab-${item.tab} w index.html`);
    }
  }
  assert.ok(html.includes('id="brand-home-link"'), "Brak linku tytułowego otwierającego kłódkę");
  assert.ok(html.includes('id="padlock-canvas"'), "Brak płótna #padlock-canvas");
  assert.ok(html.indexOf('id="padlock-canvas"') < html.indexOf('id="unlock-pass"'), "Pole hasła musi znajdować się pod kłódką");

  assert.equal(digitToAngleRadians(0), -Math.PI / 2);
  assert.ok(digitToAngleRadians(1) > digitToAngleRadians(0));
});

test("Serwer udostępnia /padlock-shader.mjs z poprawnym Content-Type i ścisłym CSP", async () => {
  const vaultDir = mkdtempSync(path.join(tmpdir(), "arca-padlock-test-"));
  const app = createArcaTutelaApp({ vaultDir, host: "127.0.0.1", port: 0 });
  const srv = await app.start();
  try {
    const res = await fetch(`http://127.0.0.1:${srv.port}/padlock-shader.mjs`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /^text\/javascript/);
    assert.equal(
      res.headers.get("content-security-policy"),
      "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    const body = await res.text();
    assert.ok(body.includes("PADLOCK_DIAL_ITEMS"));
  } finally {
    await srv.close();
    rmSync(vaultDir, { recursive: true, force: true });
  }
});

test("Statyczne zasady bezpieczeństwa i jakości shadera kłódki", () => {
  const shaderSrc = readFileSync(path.join(ROOT, "public/padlock-shader.mjs"), "utf8");
  const appSrc = readFileSync(path.join(ROOT, "public/app.mjs"), "utf8");
  const swSrc = readFileSync(path.join(ROOT, "public/pwa/sw.js"), "utf8");

  for (const [name, src] of [["padlock-shader.mjs", shaderSrc], ["app.mjs", appSrc]]) {
    assert.ok(!src.includes("innerHTML"), `${name} nie może używać innerHTML`);
    assert.ok(!src.includes("localStorage"), `${name} nie może używać localStorage`);
    assert.ok(!src.includes("sessionStorage"), `${name} nie może używać sessionStorage`);
    assert.ok(!src.includes("indexedDB"), `${name} nie może używać indexedDB`);
    assert.ok(!/https?:\/\//.test(src), `${name} nie może wywoływać zewnętrznych URL`);
  }

  assert.ok(shaderSrc.includes("prefers-reduced-motion"), "Brak obsługi prefers-reduced-motion");
  assert.ok(shaderSrc.includes("IntersectionObserver"), "Brak pauzy poza ekranem (IntersectionObserver)");
  assert.ok(shaderSrc.includes("visibilitychange"), "Brak pauzy przy ukrytej karcie (visibilitychange)");
  assert.ok(shaderSrc.includes("webglcontextlost"), "Brak obsługi utraty kontekstu WebGL");
  assert.ok(swSrc.includes('"/padlock-shader.mjs"'), "Service Worker powinien cacheować /padlock-shader.mjs");
});

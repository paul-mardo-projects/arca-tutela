import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createArcaTutelaApp } from "../server/app.mjs";
import { parsePoliciesCsv } from "../server/vault/csv-import.mjs";

test("CSV parser handles UTF-8 BOM, semicolons, quoted cells, and missing sums without fabricating 0", () => {
  const csv = [
    "\ufeffTowarzystwo;Rodzaj;Nr polisy;Od;Do;Skladka;Czestotliwosc;Suma",
    'Compensa;"Terminowe na zycie";CP-10;2026-01-01;2027-01-01;120,50;miesieczna;500000',
    "Link4;OC komunikacyjne;L4-20;2026-02-01;;950;roczna;",
  ].join("\r\n");

  const parsed = parsePoliciesCsv(csv);
  assert.equal(parsed.delimiter, ";");
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.validRecords.length, 2);
  assert.equal(parsed.validRecords[0].skladka.kwota, 120.5);
  assert.equal(parsed.validRecords[0].skladka.czestotliwosc, "M");
  assert.equal(parsed.validRecords[0].zakres[0].suma, 500000);
  assert.equal(parsed.validRecords[1].zakres, undefined);
  assert.ok(parsed.warnings.some((w) => w.includes("brak sumy")));
  assert.ok(parsed.warnings.some((w) => w.includes("brak daty")));
});

test("HTTP CSV import dryRun/commit and arca-brief/v1 export strip all PII/plate/VIN/policy numbers", async () => {
  const vaultDir = await mkdtemp(path.join(os.tmpdir(), "arca-csv-test-"));
  const app = createArcaTutelaApp({ host: "127.0.0.1", port: 0, vaultDir });
  const info = await app.start();
  try {
    const post = async (route, body, token) => {
      const res = await fetch(`${info.url}${route}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: info.url,
          ...(token ? { "X-ArcaTutela-Token": token } : {}),
        },
        body: JSON.stringify(body),
      });
      return { status: res.status, data: await res.json() };
    };

    const init = await post("/api/vault/init", { passphrase: "VeryStrongTestPassword!123" });
    assert.equal(init.status, 201);
    const token = init.data.sessionToken;

    const csvText = [
      "Towarzystwo,Produkt,Nr polisy,Od,Do,Suma,Nr rejestracyjny,VIN,Marka model,Rok produkcji",
      "InterRisk,Komunikacyjne,IR-SECRET-99,2026-01-01,2027-01-01,29876400,WX99999,JTDBR32E000000777,Toyota Corolla,2022",
    ].join("\n");

    const preview = await post("/api/vault/import-csv", { csvText, dryRun: true }, token);
    assert.equal(preview.status, 200);
    assert.equal(preview.data.count, 1);

    const commit = await post("/api/vault/import-csv", { csvText, dryRun: false }, token);
    assert.equal(commit.status, 201);
    assert.equal(commit.data.importedCount, 1);

    const brief = await post("/api/export/brief-v1", {}, token);
    assert.equal(brief.status, 200);
    assert.equal(brief.data.schema, "arca-brief/v1");
    assert.equal(brief.data.piiIncluded, false);
    const rawBrief = JSON.stringify(brief.data);
    assert.equal(rawBrief.includes("IR-SECRET-99"), false);
    assert.equal(rawBrief.includes("WX99999"), false);
    assert.equal(rawBrief.includes("JTDBR32E000000777"), false);
    assert.equal(brief.data.policies[0].pojazd.markaModel, "Toyota Corolla");
  } finally {
    await info.close();
    await rm(vaultDir, { recursive: true, force: true });
  }
});

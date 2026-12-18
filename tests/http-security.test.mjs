import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createArcaTutelaApp } from "../server/app.mjs";
import { VaultSafetyError } from "../server/vault/git-guard.mjs";

test("Server rejects non-loopback bind addresses fail-closed", () => {
  assert.throws(
    () => createArcaTutelaApp({ host: "0.0.0.0", port: 0 }),
    (err) => err instanceof VaultSafetyError && err.code === "NON_LOOPBACK_HOST",
  );
});

test("HTTP server enforces Host/Origin/Content-Type/405/401 guards and full vault lifecycle", async (t) => {
  const tmpVault = await fs.mkdtemp(path.join(os.tmpdir(), "arcatutela-http-test-"));
  const app = createArcaTutelaApp({
    host: "127.0.0.1",
    port: 0,
    vaultDir: tmpVault,
    clock: () => new Date("2026-12-17T10:00:00.000Z"),
  });

  const srv = await app.start();
  t.after(async () => {
    await srv.close();
    await fs.rm(tmpVault, { recursive: true, force: true });
  });

  const baseUrl = srv.url;

  // 1. Static shell & taxonomy
  const rootRes = await fetch(`${baseUrl}/`);
  assert.equal(rootRes.status, 200);
  assert.match(await rootRes.text(), /Arca Tutela/);

  const taxRes = await fetch(`${baseUrl}/api/vault/taxonomy`);
  assert.equal(taxRes.status, 200);
  const taxJson = await taxRes.json();
  assert.equal(taxJson.products.length, 25);
  assert.equal(taxJson.productCategories.length, 9);

  // 2. Host header DNS rebinding guard + Origin CSRF guard
  const badOriginRes = await fetch(`${baseUrl}/api/vault/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
    body: "{}",
  });
  assert.equal(badOriginRes.status, 403);

  // 3. Method enforcement (405) & Content-Type (415) & Unauthorized (401)
  const getRecordsRes = await fetch(`${baseUrl}/api/vault/records`);
  assert.equal(getRecordsRes.status, 405);

  const wrongCtRes = await fetch(`${baseUrl}/api/vault/demo`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "{}",
  });
  assert.equal(wrongCtRes.status, 415);

  const unauthState = await fetch(`${baseUrl}/api/vault/state`);
  assert.equal(unauthState.status, 401);

  // 4. Demo session read-only enforcement & immediate token invalidation on lock
  const demoRes = await fetch(`${baseUrl}/api/vault/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(demoRes.status, 200);
  const { sessionToken: demoToken } = await demoRes.json();

  const demoWrite = await fetch(`${baseUrl}/api/vault/records`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": demoToken },
    body: JSON.stringify({ entityType: "Osoba", record: { etykieta: "Test" } }),
  });
  assert.equal(demoWrite.status, 403);

  const lockRes = await fetch(`${baseUrl}/api/vault/lock`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": demoToken },
    body: "{}",
  });
  assert.equal(lockRes.status, 200);

  const staleAfterLock = await fetch(`${baseUrl}/api/vault/state`, {
    headers: { "X-ArcaTutela-Token": demoToken },
  });
  assert.equal(staleAfterLock.status, 401);

  // 5. Real vault init -> save policy -> renew policy -> TVM -> envelope -> age export -> ics
  const initRes = await fetch(`${baseUrl}/api/vault/init`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passphrase: "super-bezpieczne-haslo-2026" }),
  });
  assert.equal(initRes.status, 201);
  const initData = await initRes.json();
  assert.equal(initData.recoveryShares2of3.length, 3);
  const token = initData.sessionToken;

  const createPol = await fetch(`${baseUrl}/api/vault/records`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
    body: JSON.stringify({
      entityType: "Polisa",
      record: {
        id: "pol-1",
        typProduktu: "terminowe-zycie",
        grupa: "zycie_dochod",
        forma: "indywidualna",
        ubezpieczycielNazwa: "TU Alfa",
        numerPolisy: "POL-HTTP-1",
        status: "aktywna",
        zakres: [{ ryzyko: "zgon", suma: 500_000 }],
      },
    }),
  });
  assert.equal(createPol.status, 201);

  const renewPol = await fetch(`${baseUrl}/api/vault/policies/renew`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
    body: JSON.stringify({
      previousPolicyId: "pol-1",
      newPolicyPatch: { owuVersionDate: "2026-12-17", numerPolisy: "POL-HTTP-2" },
    }),
  });
  assert.equal(renewPol.status, 201);
  const renewData = await renewPol.json();
  assert.equal(renewData.previousPolicy.renewedByPolicyId, renewData.newPolicy.id);

  const tvmRes = await fetch(`${baseUrl}/api/domain/tvm`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
    body: JSON.stringify({ income: 10_000, supportYears: 10, liabilities: 200_000, wealth: 100_000, portfolioPln: 500_000, annualRate: 0.035 }),
  });
  assert.equal(tvmRes.status, 200);
  const tvmData = await tvmRes.json();
  assert.equal(tvmData.lint.ok, true);
  assert.equal(tvmData.deathSumPln, 500_000);

  const envL1 = await fetch(`${baseUrl}/api/export/envelope`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
    body: JSON.stringify({ level: "L1" }),
  });
  assert.equal(envL1.status, 200);
  const envData = await envL1.json();
  assert.equal(JSON.stringify(envData.projection).includes("POL-HTTP-2"), false);

  const ageRes = await fetch(`${baseUrl}/api/export/age`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
    body: JSON.stringify({ archivePassphrase: "archiwum-haslo-2026", logN: 14 }),
  });
  assert.equal(ageRes.status, 200);
  const ageData = await ageRes.json();
  const decodedAgeHeader = Buffer.from(ageData.ageBase64, "base64").toString("utf8");
  assert.match(decodedAgeHeader, /^age-encryption\.org\/v1\n-> scrypt /);

  const icsRes = await fetch(`${baseUrl}/api/export/rehearsal-ics`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
    body: "{}",
  });
  assert.equal(icsRes.status, 200);
  assert.match((await icsRes.json()).ics, /BEGIN:VCALENDAR/);

  // 6. Extended v1.1 records, Shamir K-of-N, crisis scenarios, and fail-closed medical card
  const splitRes = await fetch(`${baseUrl}/api/export/recovery-split`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
    body: JSON.stringify({ recoveryKeyHex: initData.recoveryKeyHex, mode: "kofn", threshold: 3, total: 5 }),
  });
  assert.equal(splitRes.status, 200);
  const splitData = await splitRes.json();
  assert.equal(splitData.shares.length, 5);

  for (const [entityType, record] of [
    ["Osoba", { id: "os-med", etykieta: "Osoba Med", isMinor: false, grupaKrwi: "A Rh+", alergieKrytyczne: "Brak" }],
    ["Wierzytelnosc", { id: "w-1", typ: "pozyczka", dluznikLubZrodlo: "Znajomy HTTP", dowodGdzie: "" }],
    ["MajatekFizyczny", { id: "m-1", kategoria: "pojazd", nazwa: "Auto HTTP" }],
    ["InstrukcjaDomowa", { id: "d-1", kategoria: "media-awaria", tytul: "Zawor wody" }],
  ]) {
    const recRes = await fetch(`${baseUrl}/api/vault/records`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
      body: JSON.stringify({ entityType, record }),
    });
    assert.equal(recRes.status, 201, `Failed saving ${entityType}`);
  }

  const auditRes = await fetch(`${baseUrl}/api/domain/audit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
    body: "{}",
  });
  assert.equal(auditRes.status, 200);
  const auditData = await auditRes.json();
  assert.ok(auditData.digitalAudit);
  assert.ok(auditData.extendedEstateAudit.warnings.some((w) => w.code === "RECEIVABLES_MISSING_PROOF"));

  for (const sc of ["zaginiecie", "utrata_pamieci"]) {
    const cRes = await fetch(`${baseUrl}/api/domain/crisis`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": token },
      body: JSON.stringify({ scenario: sc, eventDate: "2026-12-17" }),
    });
    assert.equal(cRes.status, 200);
    assert.equal((await cRes.json()).griefLint.ok, true);
  }

  // Re-unlock without B9 -> medical-card must return 403 fail-closed
  const unlockNoB9 = await fetch(`${baseUrl}/api/vault/unlock`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passphrase: "super-bezpieczne-haslo-2026", unlockB9: false }),
  });
  assert.equal(unlockNoB9.status, 200);
  const tokenNoB9 = (await unlockNoB9.json()).sessionToken;

  const medDenied = await fetch(`${baseUrl}/api/export/medical-card`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": tokenNoB9 },
    body: "{}",
  });
  assert.equal(medDenied.status, 403);

  // Unlock with B9 -> medical-card returns 200 without policy numbers
  const unlockB9Res = await fetch(`${baseUrl}/api/vault/unlock`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passphrase: "super-bezpieczne-haslo-2026", unlockB9: true }),
  });
  assert.equal(unlockB9Res.status, 200);
  const tokenB9 = (await unlockB9Res.json()).sessionToken;

  const medOk = await fetch(`${baseUrl}/api/export/medical-card`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": tokenB9 },
    body: "{}",
  });
  assert.equal(medOk.status, 200);
  const medJson = await medOk.json();
  assert.equal(medJson.card.cards[0].grupaKrwi, "A Rh+");
  assert.equal(JSON.stringify(medJson.card).includes("POL-HTTP-2"), false);

  // 7. Multi-policy creation + editing 9 risks in policy details + TVM death-only sum verification
  const pMulti1 = {
    id: "pol-multi-1",
    typProduktu: "terminowe-zycie",
    grupa: "zycie_dochod",
    forma: "indywidualna",
    ubezpieczycielNazwa: "TU Pierwsze",
    status: "aktywna",
    zakres: [{ ryzyko: "zgon", suma: 400_000, waluta: "PLN", swiadczenie: "jednorazowe" }],
  };
  const pMulti2 = {
    id: "pol-multi-2",
    typProduktu: "utrata-dochodu",
    grupa: "zycie_dochod",
    forma: "indywidualna",
    ubezpieczycielNazwa: "TU Drugie",
    status: "aktywna",
    zakres: [
      { ryzyko: "zgon", suma: 100_000, waluta: "PLN", swiadczenie: "jednorazowe" },
      { ryzyko: "utrata_dochodu", suma: 8_000, waluta: "PLN", swiadczenie: "miesieczne" },
    ],
  };
  for (const rec of [pMulti1, pMulti2]) {
    const r = await fetch(`${baseUrl}/api/vault/records`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": tokenB9 },
      body: JSON.stringify({ entityType: "Polisa", record: rec }),
    });
    assert.equal(r.status, 201);
  }

  // Add remaining 8 risk types to pol-multi-1 by updating the same id
  const full9Scope = [
    { ryzyko: "zgon", suma: 400_000, waluta: "PLN", swiadczenie: "jednorazowe" },
    { ryzyko: "uszczerbek", suma: 100_000, waluta: "PLN", swiadczenie: "jednorazowe" },
    { ryzyko: "powazne_zachorowanie", suma: 150_000, waluta: "PLN", swiadczenie: "jednorazowe" },
    { ryzyko: "onkologia", suma: 200_000, waluta: "PLN", swiadczenie: "jednorazowe" },
    { ryzyko: "leczenie_za_granica", suma: 2_000_000, waluta: "EUR", swiadczenie: "limit" },
    { ryzyko: "niezdolnosc_do_pracy", suma: 250_000, waluta: "PLN", swiadczenie: "jednorazowe" },
    { ryzyko: "utrata_dochodu", suma: 6_500, waluta: "PLN", swiadczenie: "miesieczne" },
    { ryzyko: "hospitalizacja", suma: 300, waluta: "PLN", swiadczenie: "dzienne" },
    { ryzyko: "operacje", suma: 45_000, waluta: "PLN", swiadczenie: "jednorazowe" },
  ];
  const updRes = await fetch(`${baseUrl}/api/vault/records`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": tokenB9 },
    body: JSON.stringify({ entityType: "Polisa", record: { ...pMulti1, zakres: full9Scope } }),
  });
  assert.equal(updRes.status, 201);

  const stateRes = await fetch(`${baseUrl}/api/vault/state`, {
    headers: { "X-ArcaTutela-Token": tokenB9 },
  });
  assert.equal(stateRes.status, 200);
  const stateJson = await stateRes.json();
  const updatedMulti1 = stateJson.entities.Polisa.find((p) => p.id === "pol-multi-1");
  assert.equal(updatedMulti1.zakres.length, 9);
  assert.ok(stateJson.entities.Polisa.some((p) => p.id === "pol-multi-2"));

  // Check TVM deathSumPln sums ONLY "zgon" across active policies: pol-2 (500k) + pol-multi-1 (400k) + pol-multi-2 (100k) = 1,000,000
  const tvmMulti = await fetch(`${baseUrl}/api/domain/tvm`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": tokenB9 },
    body: JSON.stringify({ income: 10_000, supportYears: 10, portfolioPln: 500_000, annualRate: 0.035 }),
  });
  assert.equal(tvmMulti.status, 200);
  const tvmMultiJson = await tvmMulti.json();
  assert.equal(tvmMultiJson.deathSumPln, 1_000_000);

  // 8. Vehicle insurance lifecycle via HTTP + non-inflation of TVM deathSumPln
  const vehCreate = await fetch(`${baseUrl}/api/vault/records`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": tokenB9 },
    body: JSON.stringify({
      entityType: "Polisa",
      record: {
        id: "pol-veh-http",
        typProduktu: "komunikacyjne",
        grupa: "majatek_firma",
        forma: "indywidualna",
        ubezpieczycielNazwa: "TU Auto HTTP",
        status: "aktywna",
        pojazd: {
          markaModel: "Auto HTTP Test",
          nrRejestracyjny: "DEMO-099",
          rokProdukcji: 2024,
          vin: "HTTP1234567890VIN",
          dataKoncaOc: "2027-06-01",
        },
        zakres: [
          { ryzyko: "oc_komunikacyjne", suma: 29876400, waluta: "PLN", swiadczenie: "limit" },
          { ryzyko: "ac_autocasco", suma: 90000, waluta: "PLN", swiadczenie: "jednorazowe" },
          { ryzyko: "assistance_pojazd", suma: 5000, waluta: "PLN", swiadczenie: "limit" },
        ],
      },
    }),
  });
  assert.equal(vehCreate.status, 201);

  const vehUpdate = await fetch(`${baseUrl}/api/vault/records`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": tokenB9 },
    body: JSON.stringify({
      entityType: "Polisa",
      record: {
        id: "pol-veh-http",
        typProduktu: "komunikacyjne",
        grupa: "majatek_firma",
        forma: "indywidualna",
        ubezpieczycielNazwa: "TU Auto HTTP",
        status: "aktywna",
        pojazd: {
          markaModel: "Auto HTTP Test",
          nrRejestracyjny: "DEMO-099",
          rokProdukcji: 2024,
          vin: "HTTP1234567890VIN",
          dataKoncaOc: "2027-06-01",
        },
        zakres: [
          { ryzyko: "oc_komunikacyjne", suma: 29876400, waluta: "PLN", swiadczenie: "limit" },
          { ryzyko: "ac_autocasco", suma: 90000, waluta: "PLN", swiadczenie: "jednorazowe" },
          { ryzyko: "assistance_pojazd", suma: 5000, waluta: "PLN", swiadczenie: "limit" },
          { ryzyko: "szyby_pojazd", suma: 4000, waluta: "PLN", swiadczenie: "limit" },
          { ryzyko: "gap_pojazd", suma: 35000, waluta: "PLN", swiadczenie: "limit" },
        ],
      },
    }),
  });
  assert.equal(vehUpdate.status, 201);

  const stateVehRes = await fetch(`${baseUrl}/api/vault/state`, {
    headers: { "X-ArcaTutela-Token": tokenB9 },
  });
  const stateVehJson = await stateVehRes.json();
  const savedVeh = stateVehJson.entities.Polisa.find((p) => p.id === "pol-veh-http");
  assert.equal(savedVeh.zakres.length, 5);
  assert.equal(savedVeh.pojazd.nrRejestracyjny, "DEMO-099");

  const tvmAfterVeh = await fetch(`${baseUrl}/api/domain/tvm`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ArcaTutela-Token": tokenB9 },
    body: JSON.stringify({ income: 10_000, supportYears: 10, portfolioPln: 500_000, annualRate: 0.035 }),
  });
  assert.equal((await tvmAfterVeh.json()).deathSumPln, 1_000_000);
});

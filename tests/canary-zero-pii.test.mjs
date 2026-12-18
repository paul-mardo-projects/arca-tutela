import test from "node:test";
import assert from "node:assert/strict";
import { createDemoVaultData } from "../samples/demo-vault.mjs";
import {
  assertNoForbiddenSecrets,
  ENTITY_TYPES,
  projectCatalogEgress,
  projectForLevel,
  projectWalletMedicalCard,
  SchemaError,
  SecretForbiddenError,
  validateEntityClassification,
  validatePolicyRecord,
} from "../server/vault/schema.mjs";

test("Zero Bank Passwords rejects forbidden keys and values fail-closed", () => {
  for (const key of ["hasloBankowe", "pinKarty", "seedPhrase", "mnemonic", "blikCode", "totpSecret"]) {
    assert.throws(
      () => assertNoForbiddenSecrets({ [key]: "wartosc" }),
      (err) => err instanceof SecretForbiddenError && err.code === "ZERO_BANK_PASSWORDS",
    );
  }
  assert.throws(
    () => assertNoForbiddenSecrets({ notatkaDlaRodziny: "-----BEGIN PRIVATE KEY-----" }),
    (err) => err instanceof SecretForbiddenError && err.code === "ZERO_BANK_PASSWORDS",
  );
});

test("Fail-closed x-klasa rejects unclassified extra fields and guards B9 in L0/L1/L2", () => {
  assert.throws(
    () =>
      validateEntityClassification("Polisa", {
        typProduktu: "terminowe-zycie",
        tajneNieznanePole: "wyciek",
      }),
    (err) => err instanceof SchemaError && err.code === "UNCLASSIFIED_FIELD",
  );

  const syntheticVault = {
    Osoba: [
      {
        id: "c1",
        etykieta: "Osoba Zaufana",
        isEmergencyContact: true,
        telefonAwaryjny: "600-000-001",
        peselMaska: "KANAREK_B_PESEL",
      },
    ],
    Polisa: [
      {
        id: "p1",
        typProduktu: "terminowe-zycie",
        grupa: "zycie_dochod",
        forma: "indywidualna",
        ubezpieczycielNazwa: "TU Przykład",
        numerPolisy: "KANAREK_B_NR_POLISY",
        ankietaZdrowia: "KANAREK_B9_DIAGNOZA",
        kartaZgonuNotatka: "KANAREK_B9_KARTA",
      },
    ],
  };

  const l0 = JSON.stringify(projectForLevel(syntheticVault, "L0"));
  assert.equal(l0.includes("KANAREK_B_"), false);
  assert.equal(l0.includes("KANAREK_B9_"), false);
  assert.equal(l0.includes("Osoba Zaufana"), true);

  const l1 = JSON.stringify(projectForLevel(syntheticVault, "L1"));
  assert.equal(l1.includes("TU Przykład"), true);
  assert.equal(l1.includes("KANAREK_B_NR_POLISY"), false);
  assert.equal(l1.includes("KANAREK_B9_"), false);

  const l2 = JSON.stringify(projectForLevel(syntheticVault, "L2"));
  assert.equal(l2.includes("KANAREK_B_NR_POLISY"), true);
  assert.equal(l2.includes("KANAREK_B9_"), false);

  assert.throws(
    () => projectForLevel(syntheticVault, "L3", { allowSensitiveB9: false }),
    (err) => err instanceof SchemaError && err.code === "ACCESS_DENIED_B9",
  );

  const l3 = JSON.stringify(projectForLevel(syntheticVault, "L3", { allowSensitiveB9: true }));
  assert.equal(l3.includes("KANAREK_B9_DIAGNOZA"), true);
});

test("Catalog egress projects strictly non-PII allowlist fields", () => {
  const egress = projectCatalogEgress({
    typProduktu: "nfz-dostep",
    kategoriaProduktu: "osobowe",
    ubezpieczycielNazwa: "TU Prywatne",
    numerPolisy: "TAJNY-NUMER-999",
    owuVersionDate: "2026-01-01",
    ankietaZdrowia: "choroba przewlekla",
    zalaczniki: [{ id: "demo-1", filename: "tajna-polisa.pdf" }],
    katalogUuid: "11111111-1111-4111-8111-111111111111",
  });
  assert.deepEqual(Object.keys(egress).sort(), ["katalogUuid", "kategoria", "toryWiedzy", "typProduktu"]);
  assert.equal(egress.kategoria, "osobowe");
  assert.equal(JSON.stringify(egress).includes("TAJNY-NUMER"), false);
  assert.equal(JSON.stringify(egress).includes("tajna-polisa"), false);
  assert.equal(JSON.stringify(egress).includes("choroba"), false);
});

test("Demo vault obeys Zero-PII invariants and valid policy schemas", () => {
  const demo = createDemoVaultData();
  const raw = JSON.stringify(demo);
  assert.equal(raw.includes("@"), false);
  assert.equal(/\b\d{11}\b/.test(raw), false);
  assert.equal(/\bPL\s?\d{2}(?:\s?\d{4}){6}\b/i.test(raw), false);

  for (const pol of demo.entities.Polisa) {
    validatePolicyRecord(pol, demo.entities.Polisa);
  }
  for (const entityType of ENTITY_TYPES) {
    const list = demo.entities[entityType] ?? [];
    for (const rec of list) {
      validateEntityClassification(entityType, rec);
    }
  }
});

test("PAN 16-digit card blocker allows last4, protects pinSciezkaMenedzer pointer, and guards B9 wallet card", () => {
  assert.throws(
    () =>
      validateEntityClassification("Zobowiazanie", {
        typ: "karta",
        podpieteSubskrypcje: "4111 2222 3333 4444",
      }),
    (err) => err instanceof SecretForbiddenError && err.code === "ZERO_BANK_PASSWORDS",
  );
  assert.throws(
    () =>
      validateEntityClassification("Zobowiazanie", {
        typ: "karta",
        kartaOstatnie4Cyfry: "12345",
      }),
    (err) => err instanceof SchemaError && err.code === "INVALID_CARD_LAST4",
  );
  assert.doesNotThrow(() =>
    validateEntityClassification("Zobowiazanie", {
      typ: "karta",
      kartaOstatnie4Cyfry: "4242",
    }),
  );

  assert.doesNotThrow(() =>
    validateEntityClassification("CyfroweZycie", {
      platforma: "apple",
      pinSciezkaMenedzer: "Bitwarden -> Telefon PIN",
    }),
  );
  assert.throws(
    () =>
      validateEntityClassification("CyfroweZycie", {
        platforma: "apple",
        pinSciezkaMenedzer: "pin: 9999",
      }),
    (err) => err instanceof SecretForbiddenError && err.code === "ZERO_BANK_PASSWORDS",
  );

  const synthetic = {
    Osoba: [
      {
        id: "o1",
        etykieta: "Osoba X",
        isEmergencyContact: true,
        telefonAwaryjny: "nr-001",
        grupaKrwi: "KANAREK_B9_ARH_PLUS",
        alergieKrytyczne: "Brak",
        peselMaska: "KANAREK_B_PESEL",
      },
    ],
    Polisa: [{ id: "p1", typProduktu: "terminowe-zycie", numerPolisy: "KANAREK_B_POL" }],
    Wierzytelnosc: [{ id: "w1", typ: "pozyczka", dluznikLubZrodlo: "KANAREK_B_DLUZNIK", dowodGdzie: "Segregator" }],
    MajatekFizyczny: [{ id: "m1", kategoria: "pojazd", nazwa: "KANAREK_B_AUTO", dataPrzegladuLubOc: "2027-01-01" }],
    InstrukcjaDomowa: [{ id: "h1", kategoria: "media-awaria", tytul: "Zawor wody", krokiAwaryjne: "KANAREK_B_KROKI" }],
  };

  for (const lvl of ["L0", "L1", "L2"]) {
    assert.equal(JSON.stringify(projectForLevel(synthetic, lvl)).includes("KANAREK_B9_ARH_PLUS"), false);
  }
  assert.equal(JSON.stringify(projectForLevel(synthetic, "L1")).includes("KANAREK_B_DLUZNIK"), false);
  assert.equal(JSON.stringify(projectForLevel(synthetic, "L2")).includes("KANAREK_B_DLUZNIK"), true);

  assert.throws(
    () => projectWalletMedicalCard(synthetic, { allowSensitiveB9: false }),
    (err) => err instanceof SchemaError && err.code === "ACCESS_DENIED_B9",
  );
  const wallet = JSON.stringify(projectWalletMedicalCard(synthetic, { allowSensitiveB9: true }));
  assert.equal(wallet.includes("KANAREK_B9_ARH_PLUS"), true);
  assert.equal(wallet.includes("KANAREK_B_POL"), false);
  assert.equal(wallet.includes("KANAREK_B_PESEL"), false);

  // Polisa.pojazd & Polisa.zalaczniki are Class B: absent in L0/L1, visible in L2
  const vehVault = {
    Osoba: synthetic.Osoba,
    Polisa: [
      {
        id: "p-veh",
        kategoriaProduktu: "komunikacyjne",
        typProduktu: "komunikacyjne",
        ubezpieczycielNazwa: "TU Auto",
        numerPolisy: "KANAREK_B_OC",
        pojazd: { markaModel: "Auto Demo", nrRejestracyjny: "KANAREK_B_PLATE", vin: "KANAREK123VIN" },
        zalaczniki: [{ id: "att-1", filename: "KANAREK_B_ZALACZNIK.pdf" }],
      },
    ],
  };
  assert.equal(JSON.stringify(projectForLevel(vehVault, "L0")).includes("KANAREK_B_PLATE"), false);
  assert.equal(JSON.stringify(projectForLevel(vehVault, "L0")).includes("KANAREK_B_ZALACZNIK"), false);
  assert.equal(JSON.stringify(projectForLevel(vehVault, "L1")).includes("KANAREK_B_PLATE"), false);
  assert.equal(JSON.stringify(projectForLevel(vehVault, "L1")).includes("KANAREK123VIN"), false);
  assert.equal(JSON.stringify(projectForLevel(vehVault, "L1")).includes("KANAREK_B_ZALACZNIK"), false);
  assert.equal(JSON.stringify(projectForLevel(vehVault, "L2")).includes("KANAREK_B_PLATE"), true);
  assert.equal(JSON.stringify(projectForLevel(vehVault, "L2")).includes("KANAREK123VIN"), true);
  assert.equal(JSON.stringify(projectForLevel(vehVault, "L2")).includes("KANAREK_B_ZALACZNIK"), true);
});

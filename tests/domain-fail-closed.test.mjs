import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { findProductById, getProductCategories, getTaxonomy, typProduktuVm, validateNoExtraKeys } from "../server/domain/taxonomy.mjs";
import { formatNeutralGap, formatOwuFact, lintKnfIdd, sortInsurersNeutral } from "../server/domain/knf-guard.mjs";
import { obliczPotrzebeKapitalowa, projectPortfolio, simulateNetWithdrawal, UKNF_NEUTRAL_DISCLAIMER } from "../server/domain/tvm.mjs";
import { verifyAndMatchSnapshot } from "../server/domain/catalog-offline.mjs";
import {
  evaluateBrokerTaxAsset,
  evaluateDigitalLegacyAudit,
  evaluateExtendedEstateAudit,
  evaluateFamilyAndMinorRisks,
  evaluateFuneralAllowance,
  evaluateJdgSuccession,
  evaluateLimitation819,
  evaluateMortgageSwap,
} from "../server/domain/deadlines.mjs";
import { SchemaError, validatePolicyRecord } from "../server/vault/schema.mjs";

test("Taxonomy & typProduktuVm enforce 9 product categories, 25 canonical products and fail-closed mapping", () => {
  const tax = getTaxonomy();
  assert.equal(tax.products.length, 25);
  assert.equal(getProductCategories().length, 9);
  assert.ok(findProductById("terminowe-zycie"));
  assert.ok(findProductById("oc"));
  assert.equal(findProductById("nieistniejacy"), null);

  assert.equal(typProduktuVm({ ryzyko: "zgon", kategoria: "terminowe", podstawowa: true }), "life_term");
  assert.equal(typProduktuVm({ ryzyko: "zgon", kategoria: "terminowe", podstawowa: false }), null);
  assert.equal(typProduktuVm({ ryzyko: "ndp", wariantNdp: "wlasny_zawod" }), "ndp");
  assert.equal(typProduktuVm({ ryzyko: "ndp", wariantNdp: "z_niesamodzielnoscia" }), "ndp_niesamodzielnosc");
  assert.equal(typProduktuVm({ ryzyko: "pz" }), "ci");
  assert.equal(typProduktuVm({ ryzyko: "toString" }), null);

  assert.throws(
    () =>
      validatePolicyRecord({
        id: "pol-bad-cat",
        kategoriaProduktu: "nieznana_kategoria",
        typProduktu: "terminowe-zycie",
      }),
    (err) => err instanceof SchemaError && err.code === "UNKNOWN_PRODUCT_CATEGORY",
  );

  assert.equal(validateNoExtraKeys({ a: 1 }, ["a", "b"]).ok, true);
  assert.equal(validateNoExtraKeys({ a: 1, extra: 2 }, ["a", "b"]).ok, false);
});

test("KNF/IDD & UKNF neutrality guards block ranking, advice, and evaluative sorting", () => {
  assert.equal(lintKnfIdd("Ranking najlepszych polis: polecamy wariant X").ok, false);
  assert.throws(() => sortInsurersNeutral([{ nazwa: "B" }, { nazwa: "A" }], "score"), RangeError);
  assert.deepEqual(sortInsurersNeutral([{ nazwa: "B" }, { nazwa: "A" }], "alpha").map((x) => x.nazwa), ["A", "B"]);

  const gap = formatNeutralGap({ deathSumPln: 300_000, capitalNeedPln: 1_200_000 });
  assert.equal(lintKnfIdd(gap).ok, true);
  assert.equal(formatOwuFact({ paramName: "Karencja", value: "90 dni" }).status, "BRAK_DANYCH");
  assert.equal(
    formatOwuFact({ paramName: "Karencja", value: "90 dni", page: 4, versionDate: "2026-01-01" }).status,
    "ZWERYFIKOWANE",
  );
});

test("TVM capital need and Belka 19% net withdrawal calculations remain consistent and neutral", () => {
  assert.equal(obliczPotrzebeKapitalowa({ income: 1000, supportYears: 1 }), 300_000);
  assert.equal(
    obliczPotrzebeKapitalowa({ income: 10_000, supportYears: 10, liabilities: 400_000, wealth: 100_000 }),
    1_500_000,
  );
  assert.ok("error" in obliczPotrzebeKapitalowa({ income: 10_000, supportYears: 5, liabilities: -1 }));

  const sim = simulateNetWithdrawal({ portfolioPln: 1_000_000, annualRate: 0.04, gainShare: 0.5, years: 20 });
  assert.equal(sim.disclaimer, UKNF_NEUTRAL_DISCLAIMER);
  assert.equal(sim.netYear1Pln, 40_000);
  assert.ok(sim.grossYear1Pln > sim.netYear1Pln);
  assert.equal(projectPortfolio(100_000, 1000, 2).length, 3);
});

test("Offline OWU catalog matcher verifies SHA-256 fail-closed", () => {
  const snapshot = JSON.stringify({
    entries: [{ typProduktu: "terminowe-zycie", owuSymbol: "OWU-1", validFrom: "2025-01-01", validTo: "2027-01-01" }],
  });
  const sha = crypto.createHash("sha256").update(snapshot, "utf8").digest("hex");

  assert.equal(verifyAndMatchSnapshot(snapshot, "0".repeat(64), { owuVersionDate: "2026-05-01" }).status, "INTEGRITY_MISMATCH");
  assert.equal(
    verifyAndMatchSnapshot(snapshot, sha, { typProduktu: "terminowe-zycie", owuVersionDate: "2026-05-01" }).status,
    "MATCHED_OFFLINE",
  );
});

test("Legal & crisis fail-closed evaluators enforce KC/KRO/CEIDG/XTB/IBKR/OIPE invariants", () => {
  assert.equal(evaluateFuneralAllowance("2025-12-31").amountPln, 4000);
  assert.equal(evaluateFuneralAllowance("2026-01-01").amountPln, 7000);

  // Art. 118 KC calendar year-end + interrupted limitation 819 § 4 KC
  const activeEndYear = evaluateLimitation819({ eventDate: "2023-02-01", now: "2026-12-17" });
  assert.equal(activeEndYear.status, "AKTYWNE");
  assert.equal(activeEndYear.deadlineEndDate, "2026-12-31");

  const interrupted = evaluateLimitation819({ eventDate: "2020-01-10", claimFiledDate: "2021-05-01", now: "2026-12-17" });
  assert.equal(interrupted.status, "PRZERWANE_W_TOKU");
  assert.equal(interrupted.allowTimeBarredNotice, false);

  const uncertainOld = evaluateLimitation819({ eventDate: "2020-01-10", now: "2026-12-17" });
  assert.equal(uncertainOld.status, "NIEPEWNE_STOP");
  assert.equal(uncertainOld.allowTimeBarredNotice, false);

  // Mortgage swap requires bank written acceptance, cession, and 0 gap days
  assert.equal(
    evaluateMortgageSwap({
      hasBankWrittenAcceptance: true,
      hasCessionConfirmed: true,
      oldPolicyEndDate: "2026-06-30",
      newPolicyStartDate: "2026-07-01",
    }).safeToCancel,
    false,
  );
  assert.equal(
    evaluateMortgageSwap({
      hasBankWrittenAcceptance: true,
      hasCessionConfirmed: true,
      oldPolicyEndDate: "2026-06-30",
      newPolicyStartDate: "2026-06-30",
    }).safeToCancel,
    true,
  );

  // Minor beneficiary 102 KRO vs 831 § 3 KC & joint will art. 942 KC
  const fam = evaluateFamilyAndMinorRisks({
    persons: [{ id: "m1", isMinor: true }],
    policies: [{ id: "p1", isUfk: true, uposazeni: [{ osoba: "m1", udzialProc: 100 }] }],
    legalDocs: [{ id: "w1", typ: "testament-notarialny", testamentWspolny: true }],
  });
  assert.equal(fam.blockDirectMinorPayout, true);
  assert.ok(fam.warnings.some((w) => w.code === "STOP_SAD_OPIEKUNCZY"));
  assert.ok(fam.warnings.some((w) => w.code === "UFK_MARITAL_PROPERTY"));
  assert.ok(fam.warnings.some((w) => w.code === "INVALID_JOINT_WILL"));

  // CEIDG > 85/100 (85/100 fails) & 2026/507 effective 2028-11-01
  assert.equal(evaluateJdgSuccession({ shareNumerator: 85, shareDenominator: 100, appointedBeforeDeath: false }).eligible, false);
  assert.equal(evaluateJdgSuccession({ shareNumerator: 86, shareDenominator: 100, appointedBeforeDeath: false }).eligible, true);
  assert.equal(
    evaluateJdgSuccession({ appointedBeforeDeath: true, effectiveDate: "2028-11-01" }).requiresNoBanDeclaration2026_507,
    true,
  );
  assert.equal(evaluateJdgSuccession({ isDeceased: true }).allowLegacyPoAUse, false);

  // Broker tax fail-closed checks
  const oipe = evaluateBrokerTaxAsset({ klasa: "oipe", broker: "Finax", costBasisExported: false });
  assert.equal(oipe.entersEstate, true);
  assert.equal(oipe.taxCalculationBlocked, true);

  const xtb = evaluateBrokerTaxAsset({ klasa: "rachunek-maklerski", broker: "XTB", costBasisExported: true });
  assert.equal(xtb.categoricalSettlementBlocked, true);

  const ibkr = evaluateBrokerTaxAsset({ klasa: "rachunek-maklerski", broker: "IBKR", czyUsSitus: true, wartoscUsd: 75_000 });
  assert.ok(ibkr.warnings.some((w) => w.includes("706-NA")));
  assert.equal(ibkr.taxCalculationBlocked, true);

  // Policy validation: beneficiary share sum != 100% & missing cession split
  assert.throws(
    () =>
      validatePolicyRecord({
        id: "p-bad",
        typProduktu: "terminowe-zycie",
        uposazeni: [{ osoba: "a", udzialProc: 70 }],
      }),
    (err) => err instanceof SchemaError && err.code === "BENEFICIARY_SHARE_NOT_100",
  );
  assert.throws(
    () =>
      validatePolicyRecord({
        id: "p-bank",
        typProduktu: "kredytowe",
        forma: "grupowa-bank",
      }),
    (err) => err instanceof SchemaError && err.code === "CESSION_SPLIT_REQUIRED",
  );
});

test("Digital legacy and extended estate audits cover family continuity checks without risky workarounds", () => {
  const dig = evaluateDigitalLegacyAudit({
    digitalItems: [
      { id: "d1", platforma: "google-workspace", maDrugiegoAdmina: false },
      { id: "d2", platforma: "apple", appleDataUrodzeniaSprawdzona: false, uzywaHideMyEmail: true, maZapasowyYubikeyLubKody: false },
      { id: "d3", platforma: "meta", maDrugiegoAdmina: false },
      { id: "d4", platforma: "microsoft" },
      { id: "d5", platforma: "menedzer-hasel", emergencyAccessStatus: "usuniety-przez-dostawce" },
      { id: "d6", platforma: "self-hosting" },
      { id: "d7", platforma: "chmura-backup", krytycznosc: "wysoka", platnoscZRachunkuWspolnego: false },
    ],
    standingOrders: [{ id: "z1", krytyczneDlaRodziny: true, kartaZRachunkuWspolnego: false }],
  });

  const digCodes = new Set(dig.warnings.map((w) => w.code));
  for (const expected of [
    "GOOGLE_WORKSPACE_NO_SECOND_ADMIN",
    "APPLE_BIRTHDATE_UNVERIFIED",
    "APPLE_KEYCHAIN_NOT_INHERITED",
    "APPLE_HIDE_MY_EMAIL_RISK",
    "META_PAGE_GROUP_NO_SECOND_ADMIN",
    "MICROSOFT_INACTIVITY_2Y",
    "PASSWORD_MANAGER_NO_EMERGENCY_ACCESS",
    "MISSING_2FA_BACKUP_KEY",
    "SELF_HOSTING_NO_COORDINATOR",
    "CRITICAL_CLOUD_INDIVIDUAL_CARD",
  ]) {
    assert.ok(digCodes.has(expected), `Missing digital legacy audit code: ${expected}`);
  }
  assert.equal(JSON.stringify(dig).includes("banku zagraniczn"), false);

  const ext = evaluateExtendedEstateAudit({
    assets: [
      { id: "a1", klasa: "rachunek-bankowy", typRachunkuBankPotwierdzony56: false },
      { id: "a2", klasa: "tfi", beneficjentTrzeciaGrupa: true },
      { id: "a3", klasa: "bank-zagraniczny-fintech" },
      { id: "a4", klasa: "krypto", szacunkowaWartoscPln: 0 },
    ],
    physicalAssets: [
      { id: "m1", kategoria: "pojazd" },
      { id: "m2", kategoria: "bron" },
    ],
    legalDocs: [
      { id: "l1", typDzialalnosci: "spolka", umowaSpolkiArt183Sprawdzona: false },
      { id: "l2", typDzialalnosci: "jdg" },
    ],
    persons: [
      { id: "p1", isMinor: true, dzieckoWidoczneWIkp: false },
      { id: "p2", isMinor: false, zgodaIkpDokumentacja: false, peselZastrzezony: false },
    ],
    receivables: [{ id: "w1", dluznikLubZrodlo: "Ktos", dowodGdzie: "" }],
  });

  const extCodes = new Set(ext.warnings.map((w) => w.code));
  for (const expected of [
    "BANK_ART56_TYPE_UNVERIFIED",
    "TFI_TAX_GROUP_III_WARNING",
    "OUTSIDE_KIR_VISIBILITY",
    "CRYPTO_MISSING_VALUATION_OR_HELPER",
    "VEHICLE_OC_AUTORENEWAL",
    "FIREARMS_OR_HIGH_VALUE_NO_CONTACTS",
    "COMPANY_ART183_KSH_UNCHECKED",
    "JDG_NO_BACKUP_MANAGER",
    "IKP_MINOR_NOT_VERIFIED",
    "IKP_MEDICAL_CONSENT_MISSING",
    "PESEL_FREEZE_REMINDER",
    "RECEIVABLES_MISSING_PROOF",
  ]) {
    assert.ok(extCodes.has(expected), `Missing extended estate audit code: ${expected}`);
  }
  const tfiMsg = ext.warnings.find((w) => w.code === "TFI_TAX_GROUP_III_WARNING")?.message ?? "";
  assert.ok(tfiMsg.includes("NIE zwalnia"), "TFI Group III warning must fail-closed");
});

test("Taxonomy exposes all 9 policy risk types and validatePolicyRecord enforces zakres fail-closed", () => {
  const tax = getTaxonomy();
  const riskIds = tax.riskTypes.map((r) => r.id);
  assert.deepEqual(riskIds, [
    "zgon",
    "uszczerbek",
    "powazne_zachorowanie",
    "onkologia",
    "leczenie_za_granica",
    "niezdolnosc_do_pracy",
    "utrata_dochodu",
    "hospitalizacja",
    "operacje",
  ]);

  assert.doesNotThrow(() =>
    validatePolicyRecord({
      id: "pol-9-risks",
      typProduktu: "terminowe-zycie",
      zakres: [
        { ryzyko: "zgon", suma: 500000, waluta: "PLN", swiadczenie: "jednorazowe" },
        { ryzyko: "uszczerbek", suma: 100000, waluta: "PLN", swiadczenie: "jednorazowe" },
        { ryzyko: "powazne_zachorowanie", suma: 150000, waluta: "PLN", swiadczenie: "jednorazowe" },
        { ryzyko: "onkologia", suma: 200000, waluta: "PLN", swiadczenie: "jednorazowe", uwagi: "Wersja rozszerzona" },
        { ryzyko: "leczenie_za_granica", suma: 2000000, waluta: "EUR", swiadczenie: "limit" },
        { ryzyko: "niezdolnosc_do_pracy", suma: 300000, waluta: "PLN", swiadczenie: "jednorazowe" },
        { ryzyko: "utrata_dochodu", suma: 7000, waluta: "PLN", swiadczenie: "miesieczne" },
        { ryzyko: "hospitalizacja", suma: 300, waluta: "PLN", swiadczenie: "dzienne" },
        { ryzyko: "operacje", suma: 40000, waluta: "PLN", swiadczenie: "jednorazowe" },
      ],
    }),
  );

  assert.throws(
    () =>
      validatePolicyRecord({
        id: "pol-bad-risk",
        typProduktu: "terminowe-zycie",
        zakres: [{ ryzyko: "nieznane_ryzyko", suma: 10000 }],
      }),
    (err) => err instanceof SchemaError && err.code === "INVALID_RISK_SCOPE",
  );
  assert.throws(
    () =>
      validatePolicyRecord({
        id: "pol-neg-sum",
        typProduktu: "terminowe-zycie",
        zakres: [{ ryzyko: "zgon", suma: -100 }],
      }),
    (err) => err instanceof SchemaError && err.code === "INVALID_RISK_SCOPE",
  );
});

test("Vehicle policy risk catalog, pojazd validation, and OC/UFG deadlines work fail-closed", () => {
  const tax = getTaxonomy();
  assert.deepEqual(
    tax.vehicleRiskTypes.map((r) => r.id),
    [
      "oc_komunikacyjne",
      "ac_autocasco",
      "nnw_komunikacyjne",
      "assistance_pojazd",
      "szyby_pojazd",
      "opony_pojazd",
      "gap_pojazd",
    ],
  );

  assert.doesNotThrow(() =>
    validatePolicyRecord({
      id: "pol-veh-full",
      typProduktu: "komunikacyjne",
      pojazd: {
        markaModel: "Samochod Testowy",
        nrRejestracyjny: "TEST-001",
        rokProdukcji: 2023,
        vin: "TEST1234567890VIN",
        dataKoncaOc: "2027-01-01",
        dataPrzegladu: "2027-02-01",
        leasingLubCesja: "Leasing Demo",
      },
      zakres: [
        { ryzyko: "oc_komunikacyjne", suma: 29876400, waluta: "PLN", swiadczenie: "limit" },
        { ryzyko: "ac_autocasco", suma: 80000, waluta: "PLN", swiadczenie: "jednorazowe" },
        { ryzyko: "nnw_komunikacyjne", suma: 50000, waluta: "PLN", swiadczenie: "jednorazowe" },
        { ryzyko: "assistance_pojazd", suma: 5000, waluta: "PLN", swiadczenie: "limit" },
        { ryzyko: "szyby_pojazd", suma: 4000, waluta: "PLN", swiadczenie: "limit" },
        { ryzyko: "opony_pojazd", suma: 2000, waluta: "PLN", swiadczenie: "limit" },
        { ryzyko: "gap_pojazd", suma: 40000, waluta: "PLN", swiadczenie: "limit" },
      ],
    }),
  );

  assert.throws(
    () =>
      validatePolicyRecord({
        id: "pol-veh-bad-year",
        typProduktu: "komunikacyjne",
        pojazd: { rokProdukcji: 1850 },
      }),
    (err) => err instanceof SchemaError && err.code === "INVALID_VEHICLE_DATA",
  );
  assert.throws(
    () =>
      validatePolicyRecord({
        id: "pol-veh-extra",
        typProduktu: "komunikacyjne",
        pojazd: { tajnePole: "x" },
      }),
    (err) => err instanceof SchemaError && err.code === "INVALID_VEHICLE_DATA",
  );

  const missingOc = evaluateExtendedEstateAudit({
    policies: [{ id: "auto-missing", typProduktu: "komunikacyjne", status: "aktywna", pojazd: { markaModel: "Auto A" } }],
    now: "2026-12-17",
  });
  const missingCodes = new Set(missingOc.warnings.map((w) => w.code));
  assert.ok(missingCodes.has("VEHICLE_POLICY_NO_OC_END_DATE"));
  assert.ok(missingCodes.has("VEHICLE_POLICY_AUTO_RENEWAL_NOTICE"));

  const expiringOc = evaluateExtendedEstateAudit({
    policies: [{ id: "auto-soon", typProduktu: "komunikacyjne", status: "aktywna", pojazd: { nrRejestracyjny: "WA01", dataKoncaOc: "2026-12-25" } }],
    now: "2026-12-17",
  });
  assert.ok(expiringOc.warnings.some((w) => w.code === "VEHICLE_OC_EXPIRING_SOON"));
});

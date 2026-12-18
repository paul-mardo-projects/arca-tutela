import assert from "node:assert/strict";
import test from "node:test";
import { buildSyntheticEncryptedPdf, decryptPdfBufferInRam, isPdfEncrypted } from "../server/vault/pdf-decrypt.mjs";
import { extractDocumentText, OcrPolicyError } from "../server/vault/policy-ocr.mjs";
import { parseInsurerPolicyText } from "../server/vault/policy-ocr-parser.mjs";

const THIRTEEN_INSURERS = [
  ["compensa", "Compensa TU S.A.\nNr polisy: CP-2026-01\nOkres ochrony: 2026-01-01 - 2027-01-01\nOC komunikacyjne: 29876400 PLN\nSkladka roczna: 1120 PLN", "komunikacyjne"],
  ["vienna-life", "Vienna Life TU S.A.\nNr polisy: VL-2026-02\nOkres ochrony: 2026-01-01 - 2036-01-01\nSmierc ubezpieczonego: 600000 PLN\nSkladka miesieczna: 150 PLN", "terminowe"],
  ["interrisk", "InterRisk TU S.A.\nNr polisy: IR-2026-03\nEDU Plus\nOkres ochrony: 2026-09-01 - 2027-08-31\nTrwaly uszczerbek: 100000 PLN\nSkladka roczna: 120 PLN", "osobowe"],
  ["link4", "Link4 TU S.A.\nNr polisy: L4-2026-04\nOkres ochrony: 2026-03-01 - 2027-02-28\nOC komunikacyjne: 29876400 PLN\nAutocasco: 55000 PLN\nSkladka roczna: 1890 PLN", "komunikacyjne"],
  ["generali", "Generali Zycie T.U. S.A.\nNr polisy: GEN-2026-05\nOkres ochrony: 2026-01-10 - 2036-01-10\nPowazne zachorowanie: 200000 PLN\nSkladka miesieczna: 95 PLN", "terminowe"],
  ["allianz", "Allianz Polska S.A.\nNr polisy: ALZ-2026-06\nOkres ochrony: 2026-02-01 - 2036-02-01\nSmierc ubezpieczonego: 800000 PLN\nLeczenie za granica: 2000000 EUR\nSkladka miesieczna: 210 PLN", "terminowe"],
  ["unum", "Unum Zycie TUiR S.A.\nNr polisy: UN-2026-07\nOkres ochrony: 2026-04-01 - 2041-04-01\nSmierc ubezpieczonego: 700000 PLN\nNiezdolnosc do pracy: 250000 PLN\nSkladka miesieczna: 180 PLN", "terminowe"],
  ["pru", "Prudential (Pru) Polska\nNr polisy: PRU-2026-08\nOkres ochrony: 2026-05-01 - 2046-05-01\nZgon ubezpieczonego: 500000 PLN\nNowotwor: 150000 PLN\nSkladka miesieczna: 165 PLN", "terminowe"],
  ["pzu", "PZU Zycie S.A.\nNr polisy: PZU-2026-09\nOkres ochrony: 2026-01-01 - 2027-01-01\nSmierc ubezpieczonego: 400000 PLN\nOperacje chirurgiczne: 30000 PLN\nSkladka miesieczna: 110 PLN", "terminowe"],
  ["warta", "TUiR Warta S.A.\nNr polisy: WRT-2026-10\nOkres ochrony: 2026-06-01 - 2027-05-31\nOC posiadacza pojazdu: 29876400 PLN\nAssistance: 10000 PLN\nSkladka roczna: 1450 PLN", "komunikacyjne"],
  ["nationale-nederlanden", "Nationale-Nederlanden TUnZ\nNr polisy: NN-2026-11\nOkres ochrony: 2026-01-15 - 2046-01-15\nSmierc ubezpieczonego: 900000 PLN\nOnkologia: 200000 PLN\nSkladka miesieczna: 195 PLN", "terminowe"],
  ["uniqa", "Uniqa TU S.A.\nNr polisy: UNQ-2026-12\nOkres ochrony: 2026-07-01 - 2027-06-30\nPowazne zachorowanie: 150000 PLN\nSkladka miesieczna: 88 PLN", "terminowe"],
  ["ergo-hestia", "STU Ergo Hestia S.A.\nNr polisy: EH-2026-13\nErgo 4\nOkres ochrony: 2026-08-01 - 2027-07-31\nNiezdolnosc do pracy: 300000 PLN\nSkladka roczna: 990 PLN", "mieszkaniowe"],
];

test("Password-protected PDF (AES-128 V=4/R=4 and RC4 V=2/R=3) decrypts in RAM and rejects wrong/missing password", async () => {
  for (const algorithm of ["aes128", "rc4"]) {
    const pdf = buildSyntheticEncryptedPdf(
      [
        "Unum Zycie TUiR S.A.",
        "Nr polisy: UN-ENC-2026",
        "Okres ochrony: 2026-01-01 - 2036-01-01",
        "Smierc ubezpieczonego: 550000 PLN",
        "Skladka miesieczna: 140 PLN",
      ],
      "TestHaslo#2026",
      { algorithm, compress: true },
    );
    assert.equal(isPdfEncrypted(pdf), true);

    await assert.rejects(
      () => extractDocumentText({ buffer: pdf, filename: "polisa.pdf" }),
      (err) => err instanceof OcrPolicyError && err.code === "DOCUMENT_ENCRYPTED",
    );

    const wrong = decryptPdfBufferInRam(pdf, "ZleHaslo");
    assert.equal(wrong.ok, false);
    assert.equal(wrong.code, "DOCUMENT_PASSWORD_INVALID");

    await assert.rejects(
      () => extractDocumentText({ buffer: pdf, filename: "polisa.pdf", password: "ZleHaslo" }),
      (err) => err instanceof OcrPolicyError && err.code === "DOCUMENT_PASSWORD_INVALID",
    );

    const ok = await extractDocumentText({ buffer: pdf, filename: "polisa.pdf", password: "TestHaslo#2026" });
    assert.equal(ok.status, "OK");
    assert.equal(ok.aiTokensUsed, 0);
    assert.match(ok.engineUsed, algorithm === "aes128" ? /aes128/ : /rc4/);

    const parsed = parseInsurerPolicyText(ok.text);
    assert.equal(parsed.profileId, "unum");
    assert.equal(parsed.confidence, "wysoka");
    assert.equal(parsed.proposal.zakres[0].suma, 550000);
  }
});

test("All 13 required Polish insurer profiles parse synthetically with 0 AI tokens and skip exclusion lines", () => {
  for (const [expectedProfile, sampleText, expectedCat] of THIRTEEN_INSURERS) {
    const res = parseInsurerPolicyText(`${sampleText}\nWylaczenia: zgon 999999 PLN nie obejmuje`);
    assert.equal(res.aiTokensUsed, 0);
    assert.equal(res.profileId, expectedProfile, expectedProfile);
    assert.equal(res.confidence, "wysoka", expectedProfile);
    assert.equal(res.proposal.kategoriaProduktu, expectedCat, expectedProfile);
    assert.ok(res.proposal.zakres.length >= 1, expectedProfile);
    assert.ok(res.proposal.zakres.every((z) => z.suma !== 999999), `${expectedProfile}: exclusion leaked`);
    assert.deepEqual(res.gaps, [], expectedProfile);
  }
});

test("Missing sums/dates remain null/empty with explicit gaps (never fabricated as 0)", () => {
  const res = parseInsurerPolicyText("Compensa TU S.A.\nBrak kwot i dat na tej stronie.");
  assert.equal(res.profileId, "compensa");
  assert.equal(res.confidence, "srednia");
  assert.equal(res.proposal.zakres.length, 0);
  assert.equal(res.proposal.okres, null);
  assert.ok(res.gaps.includes("SUMS_NOT_FOUND"));
  assert.ok(res.gaps.includes("DATES_NOT_FOUND"));
});

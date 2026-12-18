import assert from "node:assert/strict";
import test from "node:test";
import {
  AztecDecodeError,
  decodePolishDrAztecBase64,
  encodeSyntheticAztecPayload,
} from "../server/vault/aztec-dr-decoder.mjs";

test("Decodes tagged synthetic Polish DR Aztec payload and strips owner PII", () => {
  const b64 = encodeSyntheticAztecPayload(
    {
      nrRejestracyjny: "WX00123",
      marka: "TOYOTA",
      model: "COROLLA",
      vin: "JTDBR32E000000123",
      dataPierwszejRejestracji: "2022-05-10",
      rokProdukcji: 2022,
    },
    { tagged: true },
  );
  const res = decodePolishDrAztecBase64(b64);
  assert.equal(res.ok, true);
  assert.equal(res.piiStripped, true);
  assert.deepEqual(res.pojazd, {
    markaModel: "TOYOTA COROLLA",
    nrRejestracyjny: "WX00123",
    vin: "JTDBR32E000000123",
    rokProdukcji: 2022,
  });
  assert.equal(JSON.stringify(res).includes("HOLDER_DISCARDED_TEST"), false);
});

test("Decodes positional synthetic Polish DR Aztec payload without picking XXC1 header as plate", () => {
  const b64 = encodeSyntheticAztecPayload(
    {
      nrRejestracyjny: "WX00999",
      marka: "SKODA",
      model: "OCTAVIA",
      vin: "TMBJG7NE000000999",
      dataPierwszejRejestracji: "2021-03-14",
    },
    { tagged: false },
  );
  const res = decodePolishDrAztecBase64(b64);
  assert.equal(res.pojazd.nrRejestracyjny, "WX00999");
  assert.equal(res.pojazd.vin, "TMBJG7NE000000999");
  assert.equal(res.pojazd.markaModel, "SKODA OCTAVIA");
  assert.equal(res.pojazd.rokProdukcji, 2021);
});

test("Rejects empty, invalid Base64, or truncated Aztec streams fail-closed", () => {
  assert.throws(() => decodePolishDrAztecBase64(""), (e) => e instanceof AztecDecodeError);
  assert.throws(() => decodePolishDrAztecBase64("!!!invalid!!!"), (e) => e instanceof AztecDecodeError);
  const truncated = Buffer.from([100, 0, 0, 0, 0xff, 0x41]).toString("base64");
  assert.throws(() => decodePolishDrAztecBase64(truncated), (e) => e instanceof AztecDecodeError);
});

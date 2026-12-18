import assert from "node:assert/strict";
import test from "node:test";
import { buildDeadlinesIcs, buildExpiryTimeline } from "../server/domain/expiry-calendar.mjs";
import { generateQrSvg } from "../server/domain/qr-svg.mjs";

test("Expiry timeline classifies buckets cleanly and builds Zero-PII ICS with VALARMs", () => {
  const entities = {
    Polisa: [
      { id: "p1", status: "aktywna", ubezpieczycielNazwa: "PZU", kategoriaProduktu: "terminowe", typProduktu: "terminowe-zycie", numerPolisy: "SECRET-POL-1", okres: { koniec: "2026-12-10" } },
      { id: "p2", status: "aktywna", ubezpieczycielNazwa: "Link4", kategoriaProduktu: "komunikacyjne", typProduktu: "komunikacyjne", okres: { koniec: "2026-12-23" }, pojazd: { markaModel: "Auto Demo", dataPrzegladu: "2027-01-10" } },
      { id: "p3", status: "aktywna", ubezpieczycielNazwa: "Uniqa", kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe", okres: { koniec: "2027-02-15" } },
      { id: "p4", status: "zastapiona", renewedByPolicyId: "p1", okres: { koniec: "2026-12-20" } },
    ],
  };

  const tl = buildExpiryTimeline(entities, "2026-12-18");
  assert.deepEqual(tl.counts, { overdue: 1, within7: 1, within30: 1, within90: 1, later: 0 });
  const ics = buildDeadlinesIcs(tl.items, { includeDetails: false });
  assert.ok(ics.includes("BEGIN:VCALENDAR"));
  assert.ok(ics.includes("TRIGGER:-P30D"));
  assert.ok(ics.includes("TRIGGER:-P7D"));
  assert.equal(ics.includes("SECRET-POL-1"), false);
  assert.equal(ics.includes("Link4"), false);
});

test("Pure SVG QR generator produces deterministic matrix with valid finder patterns", () => {
  const a = generateQrSvg("ARCA-L0|ICE:+48000000000", { label: "Test QR" });
  const b = generateQrSvg("ARCA-L0|ICE:+48000000000", { label: "Test QR" });
  assert.equal(a.svg, b.svg);
  assert.ok(a.svg.startsWith("<svg "));
  assert.ok(a.svg.includes("</svg>"));
  // Top-left 7x7 finder pattern outer ring checks
  for (let i = 0; i < 7; i += 1) {
    assert.equal(a.matrix[0][i], 1);
    assert.equal(a.matrix[6][i], 1);
    assert.equal(a.matrix[i][0], 1);
    assert.equal(a.matrix[i][6], 1);
  }
  assert.throws(() => generateQrSvg("x".repeat(300)), /pojemność/);
});

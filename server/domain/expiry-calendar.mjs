const MS_PER_DAY = 86_400_000;

function toUtcDayMs(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr ?? ""));
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function escapeIcsText(val) {
  return String(val ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function bucketForDaysLeft(daysLeft) {
  if (daysLeft < 0) return "overdue";
  if (daysLeft <= 7) return "within7";
  if (daysLeft <= 30) return "within30";
  if (daysLeft <= 90) return "within90";
  return "later";
}

/**
 * Builds a unified expiry timeline (`overdue`, `within7`, `within30`, `within90`, `later`)
 * across active policies, vehicle OC/inspections, legal documents, and liabilities.
 * @param {Record<string, any[]>} entities
 * @param {Date | string} [referenceDate]
 */
export function buildExpiryTimeline(entities = {}, referenceDate = new Date()) {
  const refIso = referenceDate instanceof Date ? referenceDate.toISOString().slice(0, 10) : String(referenceDate).slice(0, 10);
  const refMs = toUtcDayMs(refIso);
  const items = [];

  for (const pol of entities.Polisa ?? []) {
    if (pol.status === "zastapiona" || pol.renewedByPolicyId) continue;
    const insurer = pol.ubezpieczycielNazwa ?? "Polisa";
    if (pol.okres?.koniec) {
      const ms = toUtcDayMs(pol.okres.koniec);
      if (ms !== null) {
        const daysLeft = Math.round((ms - refMs) / MS_PER_DAY);
        items.push({
          id: `pol-end-${pol.id}`,
          entityType: "Polisa",
          recordId: pol.id,
          kind: "koniec_polisy",
          date: pol.okres.koniec,
          daysLeft,
          bucket: bucketForDaysLeft(daysLeft),
          neutralLabel: `Odnowienie polisy (${pol.kategoriaProduktu ?? "ubezpieczenie"})`,
          detailLabel: `Koniec polisy: ${insurer} (${pol.typProduktu ?? "polisa"})`,
        });
      }
    }
    if (pol.pojazd?.dataKoncaOc && pol.pojazd.dataKoncaOc !== pol.okres?.koniec) {
      const ms = toUtcDayMs(pol.pojazd.dataKoncaOc);
      if (ms !== null) {
        const daysLeft = Math.round((ms - refMs) / MS_PER_DAY);
        items.push({
          id: `veh-oc-${pol.id}`,
          entityType: "Polisa",
          recordId: pol.id,
          kind: "koniec_oc",
          date: pol.pojazd.dataKoncaOc,
          daysLeft,
          bucket: bucketForDaysLeft(daysLeft),
          neutralLabel: "Koniec ubezpieczenia OC pojazdu",
          detailLabel: `OC pojazdu: ${pol.pojazd.markaModel ?? insurer}`,
        });
      }
    }
    if (pol.pojazd?.dataPrzegladu) {
      const ms = toUtcDayMs(pol.pojazd.dataPrzegladu);
      if (ms !== null) {
        const daysLeft = Math.round((ms - refMs) / MS_PER_DAY);
        items.push({
          id: `veh-insp-${pol.id}`,
          entityType: "Polisa",
          recordId: pol.id,
          kind: "przeglad_techniczny",
          date: pol.pojazd.dataPrzegladu,
          daysLeft,
          bucket: bucketForDaysLeft(daysLeft),
          neutralLabel: "Badanie techniczne pojazdu",
          detailLabel: `Przegląd techniczny: ${pol.pojazd.markaModel ?? "pojazd"}`,
        });
      }
    }
  }

  for (const debt of entities.Zobowiazanie ?? []) {
    if (!debt.dataKonca) continue;
    const ms = toUtcDayMs(debt.dataKonca);
    if (ms === null) continue;
    const daysLeft = Math.round((ms - refMs) / MS_PER_DAY);
    items.push({
      id: `debt-end-${debt.id}`,
      entityType: "Zobowiazanie",
      recordId: debt.id,
      kind: "koniec_zobowiazania",
      date: debt.dataKonca,
      daysLeft,
      bucket: bucketForDaysLeft(daysLeft),
      neutralLabel: "Termin spłaty zobowiązania",
      detailLabel: `Zobowiązanie: ${debt.typ ?? "kredyt"}`,
    });
  }

  items.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const counts = { overdue: 0, within7: 0, within30: 0, within90: 0, later: 0 };
  for (const item of items) counts[item.bucket] += 1;
  return { referenceDate: refIso, counts, items };
}

/**
 * Generates an RFC 5545 `.ics` calendar for expiry reminders.
 * Zero-PII by default (`includeDetails = false`): never puts names or policy numbers into calendar summaries.
 * @param {ReturnType<typeof buildExpiryTimeline>["items"]} items
 * @param {{ includeDetails?: boolean }} [opts]
 */
export function buildDeadlinesIcs(items, { includeDetails = false } = {}) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Arca Tutela//Local Deadlines//PL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];

  for (const item of items ?? []) {
    const dt = String(item.date ?? "").replace(/-/g, "");
    if (!/^\d{8}$/.test(dt)) continue;
    const summary = escapeIcsText(includeDetails ? item.detailLabel : item.neutralLabel);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.id}@arca-tutela.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dt}`,
      `SUMMARY:${summary}`,
      "DESCRIPTION:Przypomnienie wygenerowane lokalnie w Arca Tutela.",
      "BEGIN:VALARM",
      "TRIGGER:-P30D",
      "ACTION:DISPLAY",
      `DESCRIPTION:${summary} (za 30 dni)`,
      "END:VALARM",
      "BEGIN:VALARM",
      "TRIGGER:-P7D",
      "ACTION:DISPLAY",
      `DESCRIPTION:${summary} (za 7 dni)`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

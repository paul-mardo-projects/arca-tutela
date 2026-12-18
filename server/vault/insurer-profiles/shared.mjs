/**
 * Shared deterministic helpers for modular Polish insurer PDF/OCR parser profiles.
 * Zero external dependencies, zero AI tokens, strict evidence snippets (no guessing).
 */

export function normalizeText(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .toLowerCase();
}

export function parseMoney(segment, fallbackCurrency = "PLN") {
  const m = /(\d{1,3}(?:[\s\u00a0]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(PLN|EUR|USD|zł|zl)/i.exec(
    String(segment ?? ""),
  );
  if (!m) return null;
  const num = Number(m[1].replace(/[\s\u00a0]/g, "").replace(",", "."));
  if (!Number.isFinite(num) || num <= 0 || num > 100_000_000) return null;
  const rawCur = m[2].toUpperCase();
  const waluta = rawCur === "EUR" ? "EUR" : rawCur === "USD" ? "USD" : "PLN";
  return { suma: num, waluta: waluta || fallbackCurrency };
}

export function toIsoDate(raw) {
  const s = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = /^(\d{2})[./-](\d{2})[./-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

export function isExclusionLine(normLine) {
  return /\b(wylaczeni|nie\s+odpowiada|nie\s+obejmuje|karencj|odmowa)\b/i.test(normLine);
}

/**
 * Evaluates a declarative insurer layout profile against lines of a digital PDF or OCR text.
 * Never fabricates missing sums or dates (`null` / omitted when absent).
 */
export function runDeclarativeProfile(spec, lines, normLines) {
  const evidence = [];
  const zakres = [];
  const seenRisks = new Set();
  let numerPolisy = null;
  let owuSymbol = null;
  let owuVersionDate = null;
  let poczatek = null;
  let koniec = null;
  let skladka = null;
  let forma = spec.defaultForma ?? null;
  let kategoriaProduktu = spec.defaultCategory ?? null;
  let typProduktu = spec.defaultProduct ?? null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const nLine = normLines[i];
    if (isExclusionLine(nLine)) continue;

    if (!numerPolisy && spec.policyNumberRe) {
      const m = spec.policyNumberRe.exec(line);
      if (m && m[1] && !/^OWU[-/]/i.test(m[1])) {
        numerPolisy = m[1].trim();
        evidence.push({ field: "numerPolisy", snippet: line.slice(0, 120) });
      }
    }

    if (!owuSymbol && spec.owuRe) {
      const m = spec.owuRe.exec(line);
      if (m && m[1]) {
        owuSymbol = m[1].trim().slice(0, 64);
        evidence.push({ field: "owuSymbol", snippet: line.slice(0, 120) });
        const dMatch = /(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/.exec(line);
        if (dMatch) owuVersionDate = toIsoDate(dMatch[1]);
      }
    }

    if (!poczatek && !koniec && spec.periodRe) {
      const m = spec.periodRe.exec(nLine);
      if (m) {
        const d1 = toIsoDate(m[1]);
        const d2 = toIsoDate(m[2]);
        if (d1 && d2 && d1 <= d2) {
          poczatek = d1;
          koniec = d2;
          evidence.push({ field: "okres", snippet: line.slice(0, 120) });
        }
      }
    }

    if (!skladka && spec.premiumRe) {
      const m = spec.premiumRe.exec(nLine);
      if (m) {
        const money = parseMoney(line.slice(m.index), "PLN");
        if (money) {
          const czestotliwosc = /miesieczn|co\s*miesiac|\/\s*m\b/i.test(nLine)
            ? "M"
            : /kwartaln/i.test(nLine)
              ? "K"
              : /polroczn/i.test(nLine)
                ? "P"
                : "R";
          skladka = { kwota: money.suma, czestotliwosc };
          evidence.push({ field: "skladka", snippet: line.slice(0, 120) });
        }
      }
    }

    for (const rule of spec.risks ?? []) {
      if (seenRisks.has(rule.ryzyko)) continue;
      const m = rule.re.exec(nLine);
      if (!m) continue;
      const seg = line.slice(m.index).split("|")[0];
      let money = parseMoney(seg, rule.currency ?? "PLN");
      if (!money && i + 1 < lines.length && lines[i + 1].length <= 45 && !isExclusionLine(normLines[i + 1])) {
        money = parseMoney(lines[i + 1], rule.currency ?? "PLN");
      }
      if (!money) continue;
      seenRisks.add(rule.ryzyko);
      zakres.push({
        ryzyko: rule.ryzyko,
        suma: money.suma,
        waluta: money.waluta,
        swiadczenie: rule.payout ?? "jednorazowe",
      });
      evidence.push({ field: `zakres.${rule.ryzyko}`, snippet: seg.trim().slice(0, 120) });
    }
  }

  const fullNorm = normLines.join("\n");
  for (const hint of spec.productHints ?? []) {
    if (hint.re.test(fullNorm)) {
      if (hint.kategoriaProduktu) kategoriaProduktu = hint.kategoriaProduktu;
      if (hint.typProduktu) typProduktu = hint.typProduktu;
      if (hint.forma) forma = hint.forma;
      break;
    }
  }

  return {
    profileId: spec.profileId,
    insurerCanonical: spec.insurerCanonical,
    proposalPatch: {
      ...(numerPolisy ? { numerPolisy } : {}),
      ...(owuSymbol ? { owuSymbol } : {}),
      ...(owuVersionDate ? { owuVersionDate } : {}),
      ...(poczatek || koniec ? { okres: { poczatek, koniec } } : {}),
      ...(skladka ? { skladka } : {}),
      ...(forma ? { forma } : {}),
      ...(kategoriaProduktu ? { kategoriaProduktu } : {}),
      ...(typProduktu ? { typProduktu } : {}),
      ...(zakres.length ? { zakres } : {}),
    },
    evidence,
  };
}

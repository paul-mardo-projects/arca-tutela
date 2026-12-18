import { matchInsurerProfile } from "./insurer-profiles/index.mjs";
import { isExclusionLine } from "./insurer-profiles/shared.mjs";

/**
 * Deterministic zero-AI-token insurer PDF/OCR field & risk extractor for Arca Tutela.
 * Uses strict evidence snippets and explicit missing-field `gaps[]` without guessing values.
 */

const INSURER_DICTIONARY = [
  { canonical: "PZU Życie S.A.", aliases: ["pzu zycie", "powszechny zaklad ubezpieczen na zycie"] },
  { canonical: "PZU S.A.", aliases: ["pzu sa", "powszechny zaklad ubezpieczen", "pzu"] },
  { canonical: "Nationale-Nederlanden", aliases: ["nationale nederlanden", "nationale-nederlanden", "nn tunz", "ing tunz"] },
  { canonical: "Warta S.A.", aliases: ["warta", "tuir warta", "tunz warta", "warta ochrona"] },
  { canonical: "Generali", aliases: ["generali zycie", "generali t u", "generali"] },
  { canonical: "Uniqa", aliases: ["uniqa tu", "uniqa tunz", "uniqa"] },
  { canonical: "Ergo Hestia", aliases: ["ergo hestia", "stu er hestia", "hestia"] },
  { canonical: "Allianz", aliases: ["allianz polska", "tuz allianz", "allianz"] },
  { canonical: "Vienna Life", aliases: ["vienna life", "compensavienna", "viennalife"] },
  { canonical: "Compensa", aliases: ["compensa tu", "compensa"] },
  { canonical: "Link4", aliases: ["link4", "link 4"] },
  { canonical: "Unum Życie TUiR S.A.", aliases: ["unum zycie", "unum tuir", "unum"] },
  { canonical: "Pru (Prudential)", aliases: ["prudential", "pru plc", "pru polska"] },
  { canonical: "Signal Iduna", aliases: ["signal iduna"] },
  { canonical: "Saltus", aliases: ["saltus"] },
  { canonical: "InterRisk", aliases: ["interrisk", "inter risk"] },
  { canonical: "TUZ Ubezpieczenia", aliases: ["tuz ubezpieczenia", "tuz tuw"] },
  { canonical: "Squarelife", aliases: ["squarelife"] },
  { canonical: "Benefia", aliases: ["benefia"] },
  { canonical: "TU Europa", aliases: ["tu europa", "europa tunz"] },
  { canonical: "Cardif", aliases: ["cardif"] },
  { canonical: "Beesafe", aliases: ["beesafe"] },
  { canonical: "Trasti", aliases: ["trasti"] },
  { canonical: "Balcia", aliases: ["balcia"] },
  { canonical: "Lloyd's", aliases: ["lloyd s", "lloyds", "lloyd's"] },
];

const RISK_EXTRACTORS = [
  {
    ryzyko: "zgon",
    defaultCurrency: "PLN",
    defaultPayout: "jednorazowe",
    patterns: [
      /(?:smierc\s+ubezpieczonego|zgon(?:\s+ubezpieczonego)?|smierc\s+wskutek\s+nw|umowa\s+glowna[^\n]*zgon)/i,
    ],
  },
  {
    ryzyko: "uszczerbek",
    defaultCurrency: "PLN",
    defaultPayout: "jednorazowe",
    patterns: [/(?:trwaly\s+uszczerbek|uszczerbek\s+na\s+zdrowiu|\bnnw\b(?!\s*komunik))/i],
  },
  {
    ryzyko: "powazne_zachorowanie",
    defaultCurrency: "PLN",
    defaultPayout: "jednorazowe",
    patterns: [/(?:powazne\s+zachorowan|ciezkie\s+chorob)/i],
  },
  {
    ryzyko: "onkologia",
    defaultCurrency: "PLN",
    defaultPayout: "jednorazowe",
    patterns: [/(?:onkologi|nowotwor|rak|diagnoza\s+nowotworu)/i],
  },
  {
    ryzyko: "leczenie_za_granica",
    defaultCurrency: "EUR",
    defaultPayout: "limit",
    patterns: [/(?:leczenie\s+za\s+granic|best\s+doctors|global\s+health)/i],
  },
  {
    ryzyko: "niezdolnosc_do_pracy",
    defaultCurrency: "PLN",
    defaultPayout: "jednorazowe",
    patterns: [/(?:niezdolnosc\s+do\s+pracy|trwala\s+niezdolnosc|\bndp\b)/i],
  },
  {
    ryzyko: "utrata_dochodu",
    defaultCurrency: "PLN",
    defaultPayout: "miesieczne",
    patterns: [/(?:utrata\s+dochodu|luka\s+dochodu|swiadczenie\s+okresowe\s+b2b)/i],
  },
  {
    ryzyko: "hospitalizacja",
    defaultCurrency: "PLN",
    defaultPayout: "dzienne",
    patterns: [/(?:hospitalizac|pobyt\s+w\s+szpitalu|dzienne\s+swiadczenie\s+szpitalne)/i],
  },
  {
    ryzyko: "operacje",
    defaultCurrency: "PLN",
    defaultPayout: "jednorazowe",
    patterns: [/(?:operacje\s+chirurgiczn|zabieg\s+operacyjny|\boperacje\b)/i],
  },
  {
    ryzyko: "oc_komunikacyjne",
    defaultCurrency: "PLN",
    defaultPayout: "limit",
    patterns: [/(?:oc\s+posiadacza|odpowiedzialnosc\s+cywilna\s+posiadacza|ubezpieczenie\s+oc\s+(?:komunikacyjne|pojazdu)|obowiazkowe\s+oc|\boc\s+komunikacyjn)/i],
  },
  {
    ryzyko: "ac_autocasco",
    defaultCurrency: "PLN",
    defaultPayout: "jednorazowe",
    patterns: [/(?:autocasco|\bac\b[^\w]*(?:kradziez|wszystkie|suma)|ubezpieczenie\s+ac\b)/i],
  },
  {
    ryzyko: "nnw_komunikacyjne",
    defaultCurrency: "PLN",
    defaultPayout: "jednorazowe",
    patterns: [/(?:nnw\s+komunikacyjne|nnw\s+kierowcy|nnw\s+pasazer)/i],
  },
  {
    ryzyko: "assistance_pojazd",
    defaultCurrency: "PLN",
    defaultPayout: "limit",
    patterns: [/(?:assistance|auto\s+zastepcze|holowanie)/i],
  },
  {
    ryzyko: "szyby_pojazd",
    defaultCurrency: "PLN",
    defaultPayout: "limit",
    patterns: [/(?:ubezpieczenie\s+szyb|szyby\s+samochodowe|ochrona\s+szyb|\bszyby\b)/i],
  },
  {
    ryzyko: "opony_pojazd",
    defaultCurrency: "PLN",
    defaultPayout: "limit",
    patterns: [/(?:ubezpieczenie\s+opon|ochrona\s+opon)/i],
  },
  {
    ryzyko: "gap_pojazd",
    defaultCurrency: "PLN",
    defaultPayout: "limit",
    patterns: [/(?:\bgap\b|ochrona\s+wartosci\s+fakturowej)/i],
  },
];

/** Normalizes Polish diacritics cleanly. */
export function normalizeText(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/ą/g, "a").replace(/ę/g, "e").replace(/ć/g, "c")
    .replace(/ł/g, "l").replace(/ń/g, "n").replace(/ó/g, "o")
    .replace(/ś/g, "s").replace(/ż/g, "z").replace(/ź/g, "z")
    .replace(/Ą/g, "a").replace(/Ę/g, "e").replace(/Ć/g, "c")
    .replace(/Ł/g, "l").replace(/Ń/g, "n").replace(/Ó/g, "o")
    .replace(/Ś/g, "s").replace(/Ż/g, "z").replace(/Ź/g, "z");
}

function isValidIsoDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function toIsoDate(raw) {
  const s = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return isValidIsoDate(s) ? s : null;
  const dot = /^(\d{2})[./-](\d{2})[./-](\d{4})$/.exec(s);
  if (dot) {
    const candidate = `${dot[3]}-${dot[2]}-${dot[1]}`;
    return isValidIsoDate(candidate) ? candidate : null;
  }
  return null;
}

function parseMoneyFromLine(line, defaultCurrency = "PLN") {
  // Match amounts paired cleanly with PLN / zł / EUR / USD
  const m = /(\d{1,3}(?:[\s\u00a0.]\d{3})+|\d+)(?:[,.](\d{1,2}))?\s*(PLN|zł|zl|EUR|€|USD|\$)/iu.exec(line);
  if (!m) return null;
  const intPart = Number(m[1].replace(/[\s\u00a0.]/g, ""));
  if (!Number.isFinite(intPart) || intPart < 0 || intPart > 1_000_000_000) return null;
  const rawCur = m[3].toUpperCase();
  const waluta = rawCur === "EUR" || rawCur === "€" ? "EUR" : rawCur === "USD" || rawCur === "$" ? "USD" : defaultCurrency === "EUR" || defaultCurrency === "USD" ? "PLN" : "PLN";
  return { suma: intPart, waluta };
}

function detectInsurer(lines, normLines, evidence) {
  for (const ins of INSURER_DICTIONARY) {
    for (let idx = 0; idx < normLines.length; idx += 1) {
      const nLine = normLines[idx];
      if (ins.aliases.some((alias) => new RegExp(`(?:^|[^a-z0-9])${alias}(?:$|[^a-z0-9])`, "i").test(nLine))) {
        evidence.push({ field: "ubezpieczycielNazwa", snippet: lines[idx].slice(0, 120) });
        return ins.canonical;
      }
    }
  }
  return null;
}

function detectPolicyNumber(lines, evidence) {
  const reExplicit =
    /(?:numer\s+polisy|nr\.?\s+polisy|polisa\s+(?:nr\.?|numer)|certyfikat\s+(?:nr\.?|numer)|umowa\s+(?:ubezpieczenia\s+)?(?:nr\.?|numer)|\bnr\.?\s*[:#]?|\bnumer\s*[:#]?|polisa\s*[:#])\s*[:#]?\s*((?=[A-Z0-9./-]*\d)[A-Z0-9][A-Z0-9./-]{2,32})/i;
  for (const line of lines) {
    const m = reExplicit.exec(line);
    if (m) {
      evidence.push({ field: "numerPolisy", snippet: line.slice(0, 120) });
      return m[1].trim();
    }
  }
  // Fallback for headers like "POLISA KOMUNIKACYJNA DEMO-OCAC-501" without explicit "NR"
  const reHeaderFallback = /\b((?=[A-Z0-9/-]*\d{2,})(?=[A-Z0-9/-]*[A-Z])[A-Z0-9][A-Z0-9/-]{4,30})\b/g;
  for (const line of lines) {
    if (!/\b(polisa|certyfikat|umowa)\b/i.test(line)) continue;
    for (const m of line.matchAll(reHeaderFallback)) {
      const candidate = m[1].trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(candidate) || /^\d{2}[./-]\d{2}[./-]\d{4}$/.test(candidate)) continue;
      if (/^OWU[-/]/i.test(candidate)) continue;
      evidence.push({ field: "numerPolisy", snippet: line.slice(0, 120) });
      return candidate;
    }
  }
  return null;
}

function detectDates(lines, normLines, evidence) {
  let poczatek = null;
  let koniec = null;
  const rangeRe = /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i;

  for (let i = 0; i < normLines.length; i += 1) {
    const m = rangeRe.exec(normLines[i]);
    if (m) {
      const d1 = toIsoDate(m[1]);
      const d2 = toIsoDate(m[2]);
      if (d1 && d2 && d1 <= d2) {
        poczatek = d1;
        koniec = d2;
        evidence.push({ field: "okres", snippet: lines[i].slice(0, 120) });
        break;
      }
    }
  }

  if (!poczatek) {
    for (let i = 0; i < normLines.length; i += 1) {
      const mStart = /(?:poczatek|data\s*zawarcia|od\s*dnia)\s*[:#]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i.exec(normLines[i]);
      if (mStart) {
        const d1 = toIsoDate(mStart[1]);
        if (d1) {
          poczatek = d1;
          evidence.push({ field: "okres.poczatek", snippet: lines[i].slice(0, 120) });
          break;
        }
      }
    }
  }
  if (!koniec) {
    for (let i = 0; i < normLines.length; i += 1) {
      const mEnd = /(?:koniec\s*(?:oc|ochrony|ubezpieczenia)?|do\s*dnia)\s*[:#]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i.exec(normLines[i]);
      if (mEnd) {
        const d2 = toIsoDate(mEnd[1]);
        if (d2 && (!poczatek || poczatek <= d2)) {
          koniec = d2;
          evidence.push({ field: "okres.koniec", snippet: lines[i].slice(0, 120) });
          break;
        }
      }
    }
  }

  return { poczatek, koniec };
}

function detectPremium(lines, normLines, evidence) {
  for (let i = 0; i < normLines.length; i += 1) {
    if (!/\b(skladka|do\s+zaplaty)\b/i.test(normLines[i])) continue;
    const money = parseMoneyFromLine(lines[i], "PLN");
    if (!money) continue;
    const nLine = normLines[i];
    const czestotliwosc = /miesieczn|co\s*miesiac|\/\s*m/i.test(nLine)
      ? "M"
      : /roczn|jednoraz|\/\s*r/i.test(nLine)
        ? "R"
        : /kwartaln/i.test(nLine)
          ? "K"
          : null;
    evidence.push({ field: "skladka", snippet: lines[i].slice(0, 120) });
    return { kwota: money.suma, czestotliwosc: czestotliwosc ?? "R" };
  }
  return null;
}

function detectVehicleDetails(lines, normLines, endDate, evidence) {
  const fullNorm = normLines.join("\n");
  let nrRejestracyjny = null;
  let vin = null;
  let rokProdukcji = null;
  let markaModel = null;

  for (let i = 0; i < lines.length; i += 1) {
    const nLine = normLines[i];
    if (!nrRejestracyjny) {
      const mPlate = /(?:nr\s*rejestracyjny|numer\s*rejestracyjny|rejestracja)\s*[:#]?\s*([A-Z0-9][A-Z0-9 -]{2,14})/i.exec(nLine);
      if (mPlate) {
        nrRejestracyjny = mPlate[1].trim().toUpperCase();
        evidence.push({ field: "pojazd.nrRejestracyjny", snippet: lines[i].slice(0, 120) });
      }
    }
    if (!vin) {
      const mVin = /\bVIN\s*[:#]?\s*([A-HJ-NPR-Z0-9]{11,17})\b/i.exec(lines[i]);
      if (mVin) {
        vin = mVin[1].toUpperCase();
        evidence.push({ field: "pojazd.vin", snippet: lines[i].slice(0, 120) });
      }
    }
    if (!rokProdukcji) {
      const mYear = /(?:rok\s*produkcji|rocznik)\s*[:#]?\s*((?:19|20)\d{2})\b/i.exec(nLine);
      if (mYear) {
        const y = Number(mYear[1]);
        if (y >= 1900 && y <= 2100) {
          rokProdukcji = y;
          evidence.push({ field: "pojazd.rokProdukcji", snippet: lines[i].slice(0, 120) });
        }
      }
    }
    if (!markaModel) {
      const mModel = /(?:pojazd|marka\s*i\s*model|samochod)\s*[:#]\s*([^\n|]{3,80})/i.exec(lines[i]);
      if (mModel) {
        markaModel = mModel[1].trim().slice(0, 80);
        evidence.push({ field: "pojazd.markaModel", snippet: lines[i].slice(0, 120) });
      }
    }
  }

  const isVehicle =
    Boolean(nrRejestracyjny || vin) ||
    /\b(autocasco|oc\s+posiadacza|oc\s+komunikacyjn|komunikacyjn|numer\s*rejestracyjny)\b/i.test(fullNorm);
  if (!isVehicle) return null;

  const out = {};
  if (markaModel) out.markaModel = markaModel;
  if (nrRejestracyjny) out.nrRejestracyjny = nrRejestracyjny;
  if (rokProdukcji) out.rokProdukcji = rokProdukcji;
  if (vin) out.vin = vin;
  if (endDate) out.dataKoncaOc = endDate;
  return out;
}

function classifyPolicyProduct(normFull, zakres, hasVehicle) {
  const riskSet = new Set(zakres.map((z) => z.ryzyko));
  const hasVehicleRisks = [...riskSet].some((r) =>
    ["oc_komunikacyjne", "ac_autocasco", "nnw_komunikacyjne", "assistance_pojazd", "szyby_pojazd", "opony_pojazd", "gap_pojazd"].includes(r),
  );
  if (hasVehicle || hasVehicleRisks) {
    return { kategoriaProduktu: "komunikacyjne", typProduktu: "komunikacyjne", forma: "indywidualna" };
  }
  if (/grupa\s*otwarta|grupowe\s*pracownicze|pzu\s*zycie\s*p\s*plus|typ\s*p\b/i.test(normFull)) {
    return { kategoriaProduktu: "grupy_otwarte", typProduktu: "grupa-otwarta", forma: "grupowa-pracodawca" };
  }
  if (/kredyt\w*\s+hipotecz|cesj\w*\s+na\s+bank|polisa\s+kredytowa/i.test(normFull)) {
    return { kategoriaProduktu: "terminowe", typProduktu: "kredytowe", forma: "grupowa-bank" };
  }
  if (/nieruchomosc|mieszkan|ubezpieczenie\s+domu/i.test(normFull)) {
    return { kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe", forma: "indywidualna" };
  }
  if (/podroz|koszty\s+leczenia\s+w\s+podrozy|wyjazd\s+zagranic/i.test(normFull)) {
    return { kategoriaProduktu: "podrozne", typProduktu: "podrozne", forma: "indywidualna" };
  }
  if (/dzialalnosci\s+gospodarczej|\bmsp\b|oc\s+zawodowe/i.test(normFull)) {
    return { kategoriaProduktu: "msp", typProduktu: "msp", forma: "indywidualna" };
  }
  if (/ubezpieczenie\s+psa|ubezpieczenie\s+kota|zwierz/i.test(normFull)) {
    return { kategoriaProduktu: "zwierzeta", typProduktu: "zwierzeta", forma: "indywidualna" };
  }
  if (riskSet.has("zgon")) {
    return { kategoriaProduktu: "terminowe", typProduktu: "terminowe-zycie", forma: "indywidualna" };
  }
  if (riskSet.has("utrata_dochodu")) {
    return { kategoriaProduktu: "osobowe", typProduktu: "utrata-dochodu", forma: "indywidualna" };
  }
  if (riskSet.has("onkologia")) {
    return { kategoriaProduktu: "osobowe", typProduktu: "nowotwor", forma: "indywidualna" };
  }
  if (riskSet.has("leczenie_za_granica")) {
    return { kategoriaProduktu: "osobowe", typProduktu: "lzg", forma: "indywidualna" };
  }
  if (riskSet.has("powazne_zachorowanie")) {
    return { kategoriaProduktu: "osobowe", typProduktu: "pz", forma: "indywidualna" };
  }
  if (/\boc\s+w\s+zyciu\s+prywatnym/i.test(normFull)) {
    return { kategoriaProduktu: "oc", typProduktu: "oc", forma: "indywidualna" };
  }
  return { kategoriaProduktu: "osobowe", typProduktu: "osobowe", forma: "indywidualna" };
}

/**
 * Deterministic zero-AI parser converting PDF text layer / local OCR text into Arca Tutela policy form fields.
 * Never fabricates insurers, dates, or sums when absent (`gaps[]`).
 * @param {string} rawText
 */
export function parseInsurerPolicyText(rawText) {
  const cleanText = String(rawText ?? "").replace(/\r\n/g, "\n").trim();
  if (!cleanText) {
    return {
      aiTokensUsed: 0,
      profileId: "generic-fallback",
      confidence: "niska",
      proposal: {
        ubezpieczycielNazwa: null,
        numerPolisy: null,
        kategoriaProduktu: null,
        typProduktu: null,
        forma: "indywidualna",
        owuVersionDate: null,
        okres: null,
        skladka: null,
        pojazd: null,
        zakres: [],
      },
      evidence: [],
      gaps: ["SCAN_NO_TEXT_LAYER", "INSURER_NOT_FOUND", "POLICY_NUMBER_NOT_FOUND", "SUMS_NOT_FOUND", "DATES_NOT_FOUND"],
    };
  }

  const lines = cleanText.split("\n").map((l) => l.trim()).filter(Boolean);
  const normLines = lines.map((l) => normalizeText(l));
  const normFull = normLines.join("\n");
  const evidence = [];

  const ubezpieczycielNazwa = detectInsurer(lines, normLines, evidence);
  const profileResult = matchInsurerProfile(ubezpieczycielNazwa, lines, normLines);
  const profilePatch = profileResult?.proposalPatch ?? {};
  const profileId = profileResult?.profileId ?? "generic-fallback";
  const resolvedInsurer = ubezpieczycielNazwa ?? profileResult?.insurerCanonical ?? null;
  if (profileResult?.evidence?.length) evidence.push(...profileResult.evidence);
  const numerPolisy = profilePatch.numerPolisy ?? detectPolicyNumber(lines, evidence);
  const genericDates = detectDates(lines, normLines, evidence);
  const dates = {
    poczatek: profilePatch.okres?.poczatek ?? genericDates.poczatek,
    koniec: profilePatch.okres?.koniec ?? genericDates.koniec,
  };
  const skladka = profilePatch.skladka ?? detectPremium(lines, normLines, evidence);

  const zakres = [];
  const seenRisks = new Set();

  for (let i = 0; i < lines.length; i += 1) {
    const nLine = normLines[i];
    if (isExclusionLine(nLine)) continue;
    const origLine = lines[i];
    for (const ext of RISK_EXTRACTORS) {
      if (seenRisks.has(ext.ryzyko)) continue;
      let matchedPattern = null;
      for (const re of ext.patterns) {
        const m = re.exec(nLine);
        if (m) {
          matchedPattern = m;
          break;
        }
      }
      if (!matchedPattern) continue;

      const segmentOrig = origLine.slice(matchedPattern.index).split("|")[0];
      const segmentNorm = nLine.slice(matchedPattern.index).split("|")[0];
      let money = parseMoneyFromLine(segmentOrig, ext.defaultCurrency);
      if (!money && i + 1 < lines.length && lines[i + 1].length <= 45) {
        money = parseMoneyFromLine(lines[i + 1], ext.defaultCurrency);
      }
      if (!money) continue;

      const swiadczenie = /dzienn|za\s*dzien/i.test(segmentNorm)
        ? "dzienne"
        : /miesieczn|renta/i.test(segmentNorm)
          ? "miesieczne"
          : /limit|do\s*kwoty/i.test(segmentNorm)
            ? "limit"
            : ext.defaultPayout;

      seenRisks.add(ext.ryzyko);
      zakres.push({
        ryzyko: ext.ryzyko,
        suma: money.suma,
        waluta: money.waluta,
        swiadczenie,
      });
      evidence.push({ field: `zakres.${ext.ryzyko}`, snippet: segmentOrig.trim().slice(0, 120) });
    }
  }

  for (const pr of profilePatch.zakres ?? []) {
    if (!seenRisks.has(pr.ryzyko)) {
      seenRisks.add(pr.ryzyko);
      zakres.unshift(pr);
    }
  }

  const pojazd = detectVehicleDetails(lines, normLines, dates.koniec, evidence);
  const classification = classifyPolicyProduct(normFull, zakres, Boolean(pojazd));

  const gaps = [];
  if (!resolvedInsurer) gaps.push("INSURER_NOT_FOUND");
  if (!numerPolisy) gaps.push("POLICY_NUMBER_NOT_FOUND");
  if (zakres.length === 0) gaps.push("SUMS_NOT_FOUND");
  if (!dates.poczatek && !dates.koniec) gaps.push("DATES_NOT_FOUND");

  const hasConcreteScope = zakres.length > 0 || Boolean(pojazd?.nrRejestracyjny || pojazd?.vin);
  const confidence =
    resolvedInsurer && hasConcreteScope && (numerPolisy || dates.poczatek || dates.koniec)
      ? "wysoka"
      : resolvedInsurer || hasConcreteScope
        ? "srednia"
        : "niska";

  const dedupedEvidence = [];
  const seenEv = new Set();
  for (const ev of evidence) {
    const key = `${ev.field}|${ev.snippet}`;
    if (!seenEv.has(key)) {
      seenEv.add(key);
      dedupedEvidence.push(ev);
    }
  }

  return {
    aiTokensUsed: 0,
    profileId,
    confidence,
    proposal: {
      ubezpieczycielNazwa: resolvedInsurer,
      numerPolisy,
      owuSymbol: profilePatch.owuSymbol ?? null,
      kategoriaProduktu: classification.kategoriaProduktu === "komunikacyjne" ? "komunikacyjne" : (profilePatch.kategoriaProduktu ?? classification.kategoriaProduktu),
      typProduktu: classification.typProduktu === "komunikacyjne" ? "komunikacyjne" : (profilePatch.typProduktu ?? classification.typProduktu),
      forma: profilePatch.forma ?? classification.forma,
      owuVersionDate: profilePatch.owuVersionDate ?? dates.poczatek,
      okres: dates.poczatek || dates.koniec ? dates : null,
      skladka,
      pojazd,
      zakres,
    },
    evidence: dedupedEvidence,
    gaps,
  };
}

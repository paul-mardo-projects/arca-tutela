import { validatePolicyRecord } from "./schema.mjs";

const MAX_CSV_BYTES = 2 * 1024 * 1024;
const MAX_CSV_ROWS = 500;

const HEADER_ALIASES = Object.freeze({
  ubezpieczycielNazwa: ["towarzystwo", "ubezpieczyciel", "tu", "zaklad ubezpieczen", "firma"],
  typProduktu: ["produkt", "rodzaj", "rodzaj ubezpieczenia", "typ produktu", "typ", "nazwa produktu"],
  kategoriaProduktu: ["kategoria", "kategoria produktu", "grupa produktow", "dzial"],
  forma: ["forma", "rodzaj polisy", "typ umowy"],
  numerPolisy: ["numer polisy", "nr polisy", "polisa", "nr umowy", "numer umowy"],
  poczatek: ["poczatek", "od", "data od", "data poczatku", "poczatek ochrony", "zawarta"],
  koniec: ["koniec", "do", "data do", "data konca", "koniec ochrony", "wygasa", "wazna do"],
  skladkaKwota: ["skladka", "kwota skladki", "skladka zl", "skladka pln", "koszt"],
  skladkaCzestotliwosc: ["czestotliwosc", "raty", "platnosc", "cykl"],
  suma: ["suma", "suma ubezpieczenia", "su", "suma zgon", "kwota ubezpieczenia"],
  ryzyko: ["ryzyko", "glowne ryzyko", "zakres"],
  waluta: ["waluta"],
  nrRejestracyjny: ["nr rejestracyjny", "numer rejestracyjny", "rejestracja", "nr rej", "pojazd rej"],
  markaModel: ["marka model", "pojazd", "marka i model", "samochod"],
  vin: ["vin", "numer vin", "nr vin"],
  rokProdukcji: ["rok produkcji", "rocznik"],
  owuSymbol: ["owu", "symbol owu", "kod owu"],
  owuVersionDate: ["data owu", "wersja owu"],
});

function normHeader(raw) {
  return String(raw ?? "")
    .replace(/^\ufeff/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function detectDelimiter(headerLine) {
  const semis = (headerLine.match(/;/g) ?? []).length;
  const commas = (headerLine.match(/,/g) ?? []).length;
  const tabs = (headerLine.match(/\t/g) ?? []).length;
  if (tabs > semis && tabs > commas) return "\t";
  return semis >= commas ? ";" : ",";
}

/**
 * Pure RFC 4180 CSV parser (handles quoted cells, escaped quotes, CRLF, UTF-8 BOM).
 * @param {string} csvText
 * @param {string} [delimiter]
 * @returns {{ delimiter: string, headers: string[], rows: string[][] }}
 */
export function parseCsvMatrix(csvText, delimiter = undefined) {
  const raw = String(csvText ?? "").replace(/^\ufeff/, "");
  if (Buffer.byteLength(raw, "utf8") > MAX_CSV_BYTES) {
    throw new Error("Plik CSV przekracza limit 2 MiB.");
  }
  const firstLine = raw.split(/\r?\n/, 1)[0] ?? "";
  const sep = delimiter ?? detectDelimiter(firstLine);

  const matrix = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && raw[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some((v) => v !== "")) matrix.push(row);
      row = [];
      cell = "";
      if (matrix.length > MAX_CSV_ROWS + 1) {
        throw new Error(`Plik CSV przekracza limit ${MAX_CSV_ROWS} wierszy.`);
      }
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== "")) matrix.push(row);

  if (matrix.length === 0) return { delimiter: sep, headers: [], rows: [] };
  return { delimiter: sep, headers: matrix[0], rows: matrix.slice(1) };
}

function autoMapColumns(headers, customMap = null) {
  const mapping = {};
  headers.forEach((h, idx) => {
    const nh = normHeader(h);
    if (!nh) return;
    if (customMap && typeof customMap[h] === "string" && customMap[h]) {
      mapping[customMap[h]] = idx;
      return;
    }
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (mapping[field] !== undefined) continue;
      if (aliases.some((a) => nh === a || nh.includes(a))) {
        mapping[field] = idx;
        break;
      }
    }
  });
  return mapping;
}

function parseDate(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = /^(\d{2})[./-](\d{2})[./-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

function parseNum(raw) {
  const cleaned = String(raw ?? "")
    .replace(/\s|\u00a0|PLN|zł|zl|EUR|USD/gi, "")
    .replace(",", ".");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function inferProductAndCategory(rawType, rawCat, hasVehicle) {
  const txt = normHeader(`${rawCat ?? ""} ${rawType ?? ""}`);
  if (hasVehicle || /\b(oc|ac|autocasco|komunikacyjn|auto|pojazd)\b/.test(txt)) {
    return { kategoriaProduktu: "komunikacyjne", typProduktu: "komunikacyjne" };
  }
  if (/grupa\s*otwarta|otwart/.test(txt)) return { kategoriaProduktu: "grupy_otwarte", typProduktu: "grupa-otwarta" };
  if (/grupow|pracodawc|w pracy/.test(txt)) return { kategoriaProduktu: "grupy_otwarte", typProduktu: "grupa-otwarta" };
  if (/mieszkan|dom|nieruchomosc/.test(txt)) return { kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe" };
  if (/podroz|turyst/.test(txt)) return { kategoriaProduktu: "podrozne", typProduktu: "podrozne" };
  if (/utrat\w*\s+dochod/.test(txt)) return { kategoriaProduktu: "osobowe", typProduktu: "utrata-dochodu" };
  if (/nowotwor|onkolog/.test(txt)) return { kategoriaProduktu: "osobowe", typProduktu: "nowotwor" };
  if (/leczeni\w*\s+za\s+granic|\blzg\b/.test(txt)) return { kategoriaProduktu: "osobowe", typProduktu: "lzg" };
  if (/powazn\w*\s+zachor|\bpz\b/.test(txt)) return { kategoriaProduktu: "osobowe", typProduktu: "pz" };
  if (/niezdoln\w*\s+do\s+pracy|\bndp\b/.test(txt)) return { kategoriaProduktu: "osobowe", typProduktu: "ndp-any" };
  if (/szkoln|dzieck/.test(txt)) return { kategoriaProduktu: "osobowe", typProduktu: "nnw-dziecko" };
  if (/posag/.test(txt)) return { kategoriaProduktu: "terminowe", typProduktu: "posagowe" };
  if (/kredyt/.test(txt)) return { kategoriaProduktu: "terminowe", typProduktu: "kredytowe" };
  if (/msp|firm|zawodow/.test(txt)) return { kategoriaProduktu: "msp", typProduktu: "msp" };
  if (/pies|kot|zwierz/.test(txt)) return { kategoriaProduktu: "zwierzeta", typProduktu: "zwierzeta" };
  if (/zyci|terminow|zgon/.test(txt)) return { kategoriaProduktu: "terminowe", typProduktu: "terminowe-zycie" };
  return { kategoriaProduktu: "osobowe", typProduktu: "osobowe" };
}

/**
 * Parses CSV policy rows into validated Arca Tutela `Polisa` records with explicit warnings/errors.
 * Missing sums/dates remain omitted/null (never fabricated as 0).
 * @param {string} csvText
 * @param {{ columnMap?: Record<string, string> | null }} [opts]
 */
export function parsePoliciesCsv(csvText, { columnMap = null } = {}) {
  const { delimiter, headers, rows } = parseCsvMatrix(csvText);
  if (headers.length === 0) {
    return { delimiter, headers: [], columnMap: {}, validRecords: [], errors: [{ row: 0, message: "Plik CSV jest pusty." }], warnings: [] };
  }
  const idxMap = autoMapColumns(headers, columnMap);
  const validRecords = [];
  const errors = [];
  const warnings = [];
  const get = (r, field) => (idxMap[field] !== undefined ? String(r[idxMap[field]] ?? "").trim() : "");

  rows.forEach((r, i) => {
    const rowNum = i + 2;
    const insurer = get(r, "ubezpieczycielNazwa");
    if (!insurer) {
      errors.push({ row: rowNum, message: "Brak nazwy towarzystwa ubezpieczeń." });
      return;
    }

    const plate = get(r, "nrRejestracyjny");
    const vin = get(r, "vin");
    const markaModel = get(r, "markaModel");
    const yearRaw = get(r, "rokProdukcji");
    const hasVehicle = Boolean(plate || vin || markaModel);
    const inferred = inferProductAndCategory(get(r, "typProduktu"), get(r, "kategoriaProduktu"), hasVehicle);

    const start = parseDate(get(r, "poczatek"));
    const end = parseDate(get(r, "koniec"));
    const premiumAmt = parseNum(get(r, "skladkaKwota"));
    const rawFreq = normHeader(get(r, "skladkaCzestotliwosc"));
    const freq = /m|mies/.test(rawFreq) ? "M" : /k|kwart/.test(rawFreq) ? "K" : /p|polro/.test(rawFreq) ? "P" : "R";

    const sumAmt = parseNum(get(r, "suma"));
    const rawCurrency = get(r, "waluta").toUpperCase();
    const waluta = rawCurrency === "EUR" ? "EUR" : rawCurrency === "USD" ? "USD" : "PLN";
    const defaultRisk = hasVehicle ? "oc_komunikacyjne" : "zgon";
    const zakres = sumAmt ? [{ ryzyko: defaultRisk, suma: sumAmt, waluta, swiadczenie: hasVehicle ? "limit" : "jednorazowe" }] : [];

    const rawForma = normHeader(get(r, "forma"));
    const forma = rawForma.includes("pracod")
      ? "grupowa-pracodawca"
      : rawForma.includes("otwart")
        ? "grupowa-otwarta"
        : rawForma.includes("bank")
          ? "grupowa-bank"
          : "indywidualna";

    const candidate = {
      ubezpieczycielNazwa: insurer,
      kategoriaProduktu: inferred.kategoriaProduktu,
      typProduktu: inferred.typProduktu,
      forma,
      status: "aktywna",
      ...(get(r, "numerPolisy") ? { numerPolisy: get(r, "numerPolisy") } : {}),
      ...(get(r, "owuSymbol") ? { owuSymbol: get(r, "owuSymbol") } : {}),
      ...(parseDate(get(r, "owuVersionDate")) ? { owuVersionDate: parseDate(get(r, "owuVersionDate")) } : start ? { owuVersionDate: start } : {}),
      ...(start || end ? { okres: { ...(start ? { poczatek: start } : {}), ...(end ? { koniec: end } : {}) } } : {}),
      ...(premiumAmt ? { skladka: { kwota: premiumAmt, czestotliwosc: freq } } : {}),
      ...(zakres.length ? { zakres } : {}),
    };

    if (hasVehicle) {
      candidate.pojazd = {
        ...(markaModel ? { markaModel } : {}),
        ...(plate ? { nrRejestracyjny: plate.toUpperCase() } : {}),
        ...(vin ? { vin: vin.toUpperCase() } : {}),
        ...(yearRaw && /^\d{4}$/.test(yearRaw) ? { rokProdukcji: Number(yearRaw) } : {}),
        ...(end ? { dataKoncaOc: end } : {}),
      };
    }

    try {
      validatePolicyRecord(candidate);
      if (!end) warnings.push(`Wiersz ${rowNum} (${insurer}): brak daty końca ochrony — uzupełnij ręcznie.`);
      if (!sumAmt) warnings.push(`Wiersz ${rowNum} (${insurer}): brak sumy ubezpieczenia — nie wpisano zera.`);
      validRecords.push(candidate);
    } catch (err) {
      errors.push({ row: rowNum, message: err.message });
    }
  });

  const readableMap = Object.fromEntries(Object.entries(idxMap).map(([field, idx]) => [field, headers[idx]]));
  return { delimiter, headers, columnMap: readableMap, validRecords, errors, warnings };
}

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TAXONOMY_PATH = path.resolve(HERE, "../../catalog/product-taxonomy.v1.json");
const TAXONOMY = JSON.parse(readFileSync(TAXONOMY_PATH, "utf8"));
const PRODUCT_BY_ID = new Map(TAXONOMY.products.map((p) => [p.id, p]));
export const POLICY_RISK_IDS = Object.freeze([
  ...(Array.isArray(TAXONOMY.riskTypes) ? TAXONOMY.riskTypes.map((r) => r.id) : []),
]);
export const VEHICLE_RISK_IDS = Object.freeze([
  ...(Array.isArray(TAXONOMY.vehicleRiskTypes) ? TAXONOMY.vehicleRiskTypes.map((r) => r.id) : []),
]);
export const PRODUCT_CATEGORY_IDS = Object.freeze([
  ...(Array.isArray(TAXONOMY.productCategories) ? TAXONOMY.productCategories.map((c) => c.id) : []),
]);
const ALLOWED_PRODUCT_CATEGORIES = new Set(PRODUCT_CATEGORY_IDS);
const ALLOWED_POLICY_RISK_SET = new Set([...POLICY_RISK_IDS, ...VEHICLE_RISK_IDS, "pz", "lzg", "ndp"]);
const ALLOWED_VEHICLE_FIELDS = new Set([
  "markaModel",
  "nrRejestracyjny",
  "rokProdukcji",
  "vin",
  "dataKoncaOc",
  "dataPrzegladu",
  "leasingLubCesja",
]);
const ALLOWED_CURRENCIES = new Set(["PLN", "EUR", "USD"]);
const ALLOWED_PAYOUTS = new Set(["jednorazowe", "miesieczne", "dzienne", "limit"]);
const ALLOWED_ZAKRES_KEYS = new Set(["ryzyko", "suma", "waluta", "swiadczenie", "uwagi"]);

/** Error thrown on schema or layer classification failure. */
export class SchemaError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SchemaError";
    this.code = code;
  }
}

/** Error thrown when forbidden credentials (bank passwords, PINs, 2FA, seeds) are submitted. */
export class SecretForbiddenError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SecretForbiddenError";
    this.code = code;
  }
}

export const ENTITY_TYPES = Object.freeze([
  "Polisa",
  "Osoba",
  "DokumentPrawny",
  "Aktywo",
  "Zobowiazanie",
  "CyfroweZycie",
  "ZlecenieStale",
  "Wierzytelnosc",
  "MajatekFizyczny",
  "InstrukcjaDomowa",
]);

const BASE_META_FIELDS = {
  id: { xKlasa: "A", xEgress: "none" },
  entityType: { xKlasa: "A", xEgress: "enum" },
  schemaVersion: { xKlasa: "A", xEgress: "none" },
  createdAt: { xKlasa: "A", xEgress: "none" },
  updatedAt: { xKlasa: "A", xEgress: "none" },
  checkedAt: { xKlasa: "A", xEgress: "none" },
};

/** Exhaustive per-entity field classification (`xKlasa` + `xEgress`). */
export const FIELD_CLASSIFICATION = Object.freeze({
  Polisa: Object.freeze({
    ...BASE_META_FIELDS,
    typProduktu: { xKlasa: "A", xEgress: "enum" },
    kategoriaProduktu: { xKlasa: "A", xEgress: "enum" },
    grupa: { xKlasa: "A", xEgress: "enum" },
    forma: { xKlasa: "A", xEgress: "enum" },
    katalogUuid: { xKlasa: "A", xEgress: "uuid" },
    owuWersjaUuid: { xKlasa: "A", xEgress: "uuid" },
    toryWiedzy: { xKlasa: "A", xEgress: "enum" },
    ubezpieczycielNazwa: { xKlasa: "A", xEgress: "none" },
    owuSymbol: { xKlasa: "A", xEgress: "none" },
    owuVersionDate: { xKlasa: "A", xEgress: "none" },
    okres: { xKlasa: "A", xEgress: "none" },
    status: { xKlasa: "A", xEgress: "none" },
    previousPolicyId: { xKlasa: "A", xEgress: "none" },
    renewedByPolicyId: { xKlasa: "A", xEgress: "none" },
    ciagloscOchrony: { xKlasa: "A", xEgress: "none" },
    zakres: { xKlasa: "A", xEgress: "none" },
    skladka: { xKlasa: "A", xEgress: "none" },
    isUfk: { xKlasa: "A", xEgress: "none" },
    ufkWartoscWykupu: { xKlasa: "B", xEgress: "none" },
    gracePeriodDays: { xKlasa: "A", xEgress: "none" },
    oldPolicyEndDate: { xKlasa: "A", xEgress: "none" },
    newPolicyStartDate: { xKlasa: "A", xEgress: "none" },
    hasBankWrittenAcceptance: { xKlasa: "A", xEgress: "none" },
    hasCessionConfirmed: { xKlasa: "A", xEgress: "none" },
    eventDate: { xKlasa: "A", xEgress: "none" },
    claimFiledDate: { xKlasa: "A", xEgress: "none" },
    writtenDecisionDeliveredDate: { xKlasa: "A", xEgress: "none" },
    isDeceased: { xKlasa: "A", xEgress: "none" },
    numerPolisy: { xKlasa: "B", xEgress: "none" },
    ubezpieczajacyRef: { xKlasa: "B", xEgress: "none" },
    ubezpieczeniRefs: { xKlasa: "B", xEgress: "none" },
    uposazeni: { xKlasa: "B", xEgress: "none" },
    cesja: { xKlasa: "B", xEgress: "none" },
    kredytRef: { xKlasa: "B", xEgress: "none" },
    posrednikKontakt: { xKlasa: "B", xEgress: "none" },
    jakZglosic: { xKlasa: "B", xEgress: "none" },
    zalaczniki: { xKlasa: "B", xEgress: "none" },
    notatkaDlaRodziny: { xKlasa: "B", xEgress: "none" },
    pojazd: { xKlasa: "B", xEgress: "none" },
    divorceDate: { xKlasa: "B", xEgress: "none" },
    ankietaZdrowia: { xKlasa: "B9", xEgress: "none" },
    wylaczeniaIndywidualne: { xKlasa: "B9", xEgress: "none" },
    zwyzka: { xKlasa: "B9", xEgress: "none" },
    roszczeniaMedyczne: { xKlasa: "B9", xEgress: "none" },
    kartaZgonuNotatka: { xKlasa: "B9", xEgress: "none" },
    kartaZgonuPlik: { xKlasa: "B9", xEgress: "none" },
  }),
  Osoba: Object.freeze({
    ...BASE_META_FIELDS,
    etykieta: { xKlasa: "B", xEgress: "none" },
    imieNazwisko: { xKlasa: "B", xEgress: "none" },
    pelnoletniOd: { xKlasa: "B", xEgress: "none" },
    isMinor: { xKlasa: "A", xEgress: "none" },
    kontakt: { xKlasa: "B", xEgress: "none" },
    telefonAwaryjny: { xKlasa: "B", xEgress: "none" },
    relacja: { xKlasa: "B", xEgress: "none" },
    role: { xKlasa: "A", xEgress: "none" },
    kategoriaKontaktu: { xKlasa: "A", xEgress: "none" },
    zakresPomocy: { xKlasa: "B", xEgress: "none" },
    poinformowany: { xKlasa: "A", xEgress: "none" },
    poziomTeczki: { xKlasa: "A", xEgress: "none" },
    isEmergencyContact: { xKlasa: "A", xEgress: "none" },
    isExSpouse: { xKlasa: "B", xEgress: "none" },
    peselZastrzezony: { xKlasa: "A", xEgress: "none" },
    zgodaIkpRecepty: { xKlasa: "A", xEgress: "none" },
    zgodaIkpDokumentacja: { xKlasa: "A", xEgress: "none" },
    dzieckoWidoczneWIkp: { xKlasa: "A", xEgress: "none" },
    depozytariuszShamira: { xKlasa: "A", xEgress: "none" },
    zgodaKlonowanieAi: { xKlasa: "B", xEgress: "none" },
    listNagranieGdzie: { xKlasa: "B", xEgress: "none" },
    grupaKrwi: { xKlasa: "B9", xEgress: "none" },
    alergieKrytyczne: { xKlasa: "B9", xEgress: "none" },
    lekiStale: { xKlasa: "B9", xEgress: "none" },
    dawcaOrganow: { xKlasa: "B9", xEgress: "none" },
    lekarzProwadzacy: { xKlasa: "B9", xEgress: "none" },
    decyzjaUporczywaTerapia: { xKlasa: "B9", xEgress: "none" },
    psychologDziecka: { xKlasa: "B9", xEgress: "none" },
    relacjaWrazliwa: { xKlasa: "B9", xEgress: "none" },
    zyczeniaMedycznePogrzebowe: { xKlasa: "B9", xEgress: "none" },
  }),
  DokumentPrawny: Object.freeze({
    ...BASE_META_FIELDS,
    typ: { xKlasa: "A", xEgress: "none" },
    forma: { xKlasa: "A", xEgress: "none" },
    data: { xKlasa: "A", xEgress: "none" },
    zastapionyPrzez: { xKlasa: "A", xEgress: "none" },
    zakresCzynnosci: { xKlasa: "A", xEgress: "none" },
    wpisNORT: { xKlasa: "A", xEgress: "none" },
    maPodstawienie: { xKlasa: "A", xEgress: "none" },
    testamentWspolny: { xKlasa: "A", xEgress: "none" },
    maWskazanieGdzieOryginal: { xKlasa: "A", xEgress: "none" },
    eDoreczeniaAktywne: { xKlasa: "A", xEgress: "none" },
    isDeceased: { xKlasa: "A", xEgress: "none" },
    typDzialalnosci: { xKlasa: "A", xEgress: "none" },
    umowaSpolkiArt183Sprawdzona: { xKlasa: "A", xEgress: "none" },
    wystawcaRef: { xKlasa: "B", xEgress: "none" },
    umocowaniRefs: { xKlasa: "B", xEgress: "none" },
    wykonawcaTestamentuRef: { xKlasa: "B", xEgress: "none" },
    zapasowyZarzadcaSukcesyjny: { xKlasa: "B", xEgress: "none" },
    pracodawcaHrKontakt: { xKlasa: "B", xEgress: "none" },
    swiadectwaPracyGdzie: { xKlasa: "B", xEgress: "none" },
    runbookFirmowyGdzie: { xKlasa: "B", xEgress: "none" },
    gdzieOryginal: { xKlasa: "B", xEgress: "none" },
    notariuszKontakt: { xKlasa: "B", xEgress: "none" },
    zarzadSukcesyjny: { xKlasa: "B", xEgress: "none" },
    skanZalacznik: { xKlasa: "B", xEgress: "none" },
    tresc: { xKlasa: "B", xEgress: "none" },
    kartaZgonuPrzyczyna: { xKlasa: "B9", xEgress: "none" },
    dyspozycjeMedyczne: { xKlasa: "B9", xEgress: "none" },
    oswiadczenieZsBrakZakazow: { xKlasa: "ART10", xEgress: "none" },
  }),
  Aktywo: Object.freeze({
    ...BASE_META_FIELDS,
    klasa: { xKlasa: "A", xEgress: "none" },
    instytucjaNazwa: { xKlasa: "A", xEgress: "none" },
    broker: { xKlasa: "A", xEgress: "none" },
    osobaUprawnionaWskazana: { xKlasa: "A", xEgress: "none" },
    czyUsSitus: { xKlasa: "A", xEgress: "none" },
    wartoscUsd: { xKlasa: "A", xEgress: "none" },
    costBasisExported: { xKlasa: "A", xEgress: "none" },
    ostatniEksportDaty: { xKlasa: "A", xEgress: "none" },
    typRachunkuBankPotwierdzony56: { xKlasa: "A", xEgress: "none" },
    krajJurysdykcji: { xKlasa: "A", xEgress: "none" },
    multisigSchemat: { xKlasa: "A", xEgress: "none" },
    beneficjentTrzeciaGrupa: { xKlasa: "A", xEgress: "none" },
    wlasnosc: { xKlasa: "B", xEgress: "none" },
    identyfikator: { xKlasa: "B", xEgress: "none" },
    wartoscPln: { xKlasa: "B", xEgress: "none" },
    szacunkowaWartoscPln: { xKlasa: "B", xEgress: "none" },
    naDzien: { xKlasa: "B", xEgress: "none" },
    rachunekWspolnyZasadaPoSmierci: { xKlasa: "B", xEgress: "none" },
    portfelSprzetowyGdzie: { xKlasa: "B", xEgress: "none" },
    kopiaSeedaLokalizacja: { xKlasa: "B", xEgress: "none" },
    historiaTransakcjiGdzie: { xKlasa: "B", xEgress: "none" },
    dostepGdzieSzukac: { xKlasa: "B", xEgress: "none" },
    instrukcja: { xKlasa: "B", xEgress: "none" },
    ktoPomoze: { xKlasa: "B", xEgress: "none" },
    dyspozycjaNaWypadekSmierci: { xKlasa: "B", xEgress: "none" },
  }),
  Zobowiazanie: Object.freeze({
    ...BASE_META_FIELDS,
    typ: { xKlasa: "A", xEgress: "none" },
    maCesjeNaBank: { xKlasa: "A", xEgress: "none" },
    czyLeasing: { xKlasa: "A", xEgress: "none" },
    dataKonca: { xKlasa: "A", xEgress: "none" },
    wierzyciel: { xKlasa: "B", xEgress: "none" },
    saldoPln: { xKlasa: "B", xEgress: "none" },
    rataMiesiecznaPln: { xKlasa: "B", xEgress: "none" },
    gdzieUmowa: { xKlasa: "B", xEgress: "none" },
    notatka: { xKlasa: "B", xEgress: "none" },
    zabezpieczenieRef: { xKlasa: "B", xEgress: "none" },
    polisaRef: { xKlasa: "B", xEgress: "none" },
    kartaOstatnie4Cyfry: { xKlasa: "B", xEgress: "none" },
    podpieteSubskrypcje: { xKlasa: "B", xEgress: "none" },
    warunkiWykupuCesji: { xKlasa: "B", xEgress: "none" },
  }),
  CyfroweZycie: Object.freeze({
    ...BASE_META_FIELDS,
    kategoria: { xKlasa: "A", xEgress: "none" },
    platforma: { xKlasa: "A", xEgress: "none" },
    krytycznosc: { xKlasa: "A", xEgress: "none" },
    zyczenie: { xKlasa: "A", xEgress: "none" },
    maDrugiegoAdmina: { xKlasa: "A", xEgress: "none" },
    appleDataUrodzeniaSprawdzona: { xKlasa: "A", xEgress: "none" },
    uzywaHideMyEmail: { xKlasa: "A", xEgress: "none" },
    emergencyAccessStatus: { xKlasa: "A", xEgress: "none" },
    maZapasowyYubikeyLubKody: { xKlasa: "A", xEgress: "none" },
    platnoscZRachunkuWspolnego: { xKlasa: "A", xEgress: "none" },
    okresWygasaniaMiesiace: { xKlasa: "A", xEgress: "none" },
    usluga: { xKlasa: "B", xEgress: "none" },
    mechanizmDziedziczenia: { xKlasa: "B", xEgress: "none" },
    gdzieSzukacMenedzer: { xKlasa: "B", xEgress: "none" },
    koordynatorTechnicznyRef: { xKlasa: "B", xEgress: "none" },
    pinSciezkaMenedzer: { xKlasa: "B", xEgress: "none" },
  }),
  ZlecenieStale: Object.freeze({
    ...BASE_META_FIELDS,
    cykl: { xKlasa: "A", xEgress: "none" },
    status: { xKlasa: "A", xEgress: "none" },
    kartaZRachunkuWspolnego: { xKlasa: "A", xEgress: "none" },
    krytyczneDlaRodziny: { xKlasa: "A", xEgress: "none" },
    moznaWypowiedziec: { xKlasa: "A", xEgress: "none" },
    nazwa: { xKlasa: "B", xEgress: "none" },
    odbiorca: { xKlasa: "B", xEgress: "none" },
    kwotaPln: { xKlasa: "B", xEgress: "none" },
    dzienMiesiaca: { xKlasa: "B", xEgress: "none" },
    zRachunkuRef: { xKlasa: "B", xEgress: "none" },
  }),
  Wierzytelnosc: Object.freeze({
    ...BASE_META_FIELDS,
    typ: { xKlasa: "A", xEgress: "none" },
    status: { xKlasa: "A", xEgress: "none" },
    waluta: { xKlasa: "A", xEgress: "none" },
    terminSplaty: { xKlasa: "A", xEgress: "none" },
    dluznikLubZrodlo: { xKlasa: "B", xEgress: "none" },
    kwotaPln: { xKlasa: "B", xEgress: "none" },
    dowodGdzie: { xKlasa: "B", xEgress: "none" },
    notatka: { xKlasa: "B", xEgress: "none" },
  }),
  MajatekFizyczny: Object.freeze({
    ...BASE_META_FIELDS,
    kategoria: { xKlasa: "A", xEgress: "none" },
    dataPrzegladuLubOc: { xKlasa: "A", xEgress: "none" },
    nazwa: { xKlasa: "B", xEgress: "none" },
    lokalizacja: { xKlasa: "B", xEgress: "none" },
    szacunkowaWartoscPln: { xKlasa: "B", xEgress: "none" },
    nrRejestracyjnyLubId: { xKlasa: "B", xEgress: "none" },
    warsztatIOpony: { xKlasa: "B", xEgress: "none" },
    najemcaKontakt: { xKlasa: "B", xEgress: "none" },
    kontaktyBranzowe: { xKlasa: "B", xEgress: "none" },
    instrukcjaPostepowania: { xKlasa: "B", xEgress: "none" },
  }),
  InstrukcjaDomowa: Object.freeze({
    ...BASE_META_FIELDS,
    kategoria: { xKlasa: "A", xEgress: "none" },
    tytul: { xKlasa: "A", xEgress: "none" },
    rolaFachowca: { xKlasa: "A", xEgress: "none" },
    harmonogram: { xKlasa: "A", xEgress: "none" },
    kontakt: { xKlasa: "B", xEgress: "none" },
    lokalizacjaZaworuLubSprzetu: { xKlasa: "B", xEgress: "none" },
    krokiAwaryjne: { xKlasa: "B", xEgress: "none" },
  }),
});

const FORBIDDEN_KEY_RE =
  /(?:haslo|hasło|password|passwd|private_?key|klucz_?prywatny|login_?bank|kod_?sms|2fa|totp|mnemonic|blik)/i;
const FORBIDDEN_CAMEL_KEY_RE =
  /^(?:pin|PIN|cvv|CVV|cvc|CVC|seed|SEED)(?:$|[A-Z0-9_-])|[_\-\s](?:pin|PIN|cvv|CVV|cvc|CVC|seed|SEED)(?:$|[_\-\sA-Z0-9])/;
const FORBIDDEN_VALUE_RE =
  /(?:-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|^\s*(?:has[lł]o|password|kod\s*pin|pin|2fa|totp|seed\s*phrase|mnemonik)\s*[:=])/imu;
const FORBIDDEN_PAN_RE = /(?<![0-9a-fA-F])(?:\d{4}(?:[\s-]\d{4}){3}|\d{16})(?![0-9a-fA-F])/;
const UUID_V4_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const ALLOWED_SECRET_POINTER_KEYS = new Set(["pinSciezkaMenedzer"]);

/**
 * Enforces Zero Bank Passwords invariant recursively on keys and string values.
 * @param {unknown} value
 * @param {string} [pathLabel]
 */
export function assertNoForbiddenSecrets(value, pathLabel = "root") {
  if (value === null || value === undefined) return;
  if (typeof value === "string") {
    if (FORBIDDEN_VALUE_RE.test(value)) {
      throw new SecretForbiddenError(
        "ZERO_BANK_PASSWORDS",
        `Zablokowano zapis sekretu (hasło/PIN/2FA/seed/klucz prywatny) w polu ${pathLabel}. Przechowuj sekrety wyłącznie w menedżerze haseł.`,
      );
    }
    const withoutUuids = value.replace(UUID_V4_RE, " ");
    if (FORBIDDEN_PAN_RE.test(withoutUuids)) {
      throw new SecretForbiddenError(
        "ZERO_BANK_PASSWORDS",
        `Zablokowano zapis pełnego numeru karty płatniczej w polu ${pathLabel}. Wpisz wyłącznie 4 ostatnie cyfry (kartaOstatnie4Cyfry).`,
      );
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoForbiddenSecrets(item, `${pathLabel}[${idx}]`));
    return;
  }
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (!ALLOWED_SECRET_POINTER_KEYS.has(k) && (FORBIDDEN_KEY_RE.test(k) || FORBIDDEN_CAMEL_KEY_RE.test(k))) {
        throw new SecretForbiddenError(
          "ZERO_BANK_PASSWORDS",
          `Pole "${k}" narusza zasadę Zero Bank Passwords w ${pathLabel}.`,
        );
      }
      assertNoForbiddenSecrets(v, `${pathLabel}.${k}`);
    }
  }
}

/**
 * Validates that every top-level field of a record is declared in `FIELD_CLASSIFICATION`.
 * @param {string} entityType
 * @param {Record<string, unknown>} record
 */
export function validateEntityClassification(entityType, record) {
  if (!ENTITY_TYPES.includes(entityType)) {
    throw new SchemaError("UNKNOWN_ENTITY", `Nieznany typ encji: ${entityType}`);
  }
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new SchemaError("INVALID_RECORD", "Rekord musi być obiektem JSON.");
  }
  assertNoForbiddenSecrets(record);
  const spec = FIELD_CLASSIFICATION[entityType];
  for (const key of Object.keys(record)) {
    if (!Object.hasOwn(spec, key)) {
      throw new SchemaError(
        "UNCLASSIFIED_FIELD",
        `Pole "${key}" w encji "${entityType}" nie ma klasyfikacji x-klasa/x-egress (FAIL-CLOSED).`,
      );
    }
  }
  if (entityType === "Zobowiazanie" && record.kartaOstatnie4Cyfry !== undefined && record.kartaOstatnie4Cyfry !== "") {
    if (typeof record.kartaOstatnie4Cyfry !== "string" || !/^\d{4}$/.test(record.kartaOstatnie4Cyfry)) {
      throw new SchemaError(
        "INVALID_CARD_LAST4",
        'Pole "kartaOstatnie4Cyfry" musi zawierać dokładnie 4 cyfry (np. "4242").',
      );
    }
  }
}

function validateBeneficiaryShares(uposazeni) {
  if (uposazeni === undefined) return;
  if (!Array.isArray(uposazeni)) {
    throw new SchemaError("INVALID_BENEFICIARIES", "Lista uposażonych musi być tablicą.");
  }
  const main = uposazeni.filter((u) => (u?.rodzaj ?? "glowny") === "glowny");
  const sub = uposazeni.filter((u) => u?.rodzaj === "zastepczy");
  for (const [label, group] of [["głównych", main], ["zastępczych", sub]]) {
    if (group.length === 0) continue;
    const sum = group.reduce((acc, item) => {
      if (typeof item?.udzialProc !== "number" || !Number.isFinite(item.udzialProc) || item.udzialProc <= 0) {
        throw new SchemaError("INVALID_SHARE", "Udział procentowy uposażonego musi być liczbą dodatnią.");
      }
      return acc + item.udzialProc;
    }, 0);
    if (Math.round(sum * 100) !== 10000) {
      throw new SchemaError(
        "BENEFICIARY_SHARE_NOT_100",
        `Suma udziałów uposażonych ${label} musi wynosić 100% (otrzymano ${sum}%).`,
      );
    }
  }
}

function validateRenewalChain(policy, existingPolicies) {
  if (!policy.previousPolicyId) return;
  if (policy.previousPolicyId === policy.id) {
    throw new SchemaError("RENEWAL_CYCLE", "Polisa nie może wskazywać samej siebie w łańcuchu odnowień.");
  }
  const byId = new Map(existingPolicies.map((p) => [p.id, p]));
  byId.set(policy.id, policy);
  if (!byId.has(policy.previousPolicyId)) {
    throw new SchemaError("RENEWAL_MISSING_PARENT", `Nie znaleziono poprzedniej polisy: ${policy.previousPolicyId}.`);
  }
  const siblingSuccessors = existingPolicies.filter(
    (p) => p.id !== policy.id && p.previousPolicyId === policy.previousPolicyId,
  );
  if (siblingSuccessors.length > 0) {
    throw new SchemaError(
      "RENEWAL_BRANCHING",
      `Polisa ${policy.previousPolicyId} ma już przypisane odnowienie.`,
    );
  }
  const visited = new Set([policy.id]);
  let cursor = policy.previousPolicyId;
  while (cursor) {
    if (visited.has(cursor)) {
      throw new SchemaError("RENEWAL_CYCLE", "Wykryto cykl w łańcuchu odnowień polis.");
    }
    visited.add(cursor);
    cursor = byId.get(cursor)?.previousPolicyId ?? null;
  }
}

function validatePolicyZakres(zakres) {
  if (zakres === undefined) return;
  if (!Array.isArray(zakres)) {
    throw new SchemaError("INVALID_RISK_SCOPE", "Lista ryzyk w polisie musi być tablicą.");
  }
  for (const item of zakres) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new SchemaError("INVALID_RISK_SCOPE", "Każde ryzyko w polisie musi być obiektem.");
    }
    for (const key of Object.keys(item)) {
      if (!ALLOWED_ZAKRES_KEYS.has(key)) {
        throw new SchemaError("INVALID_RISK_SCOPE", `Nieznane pole "${key}" w ryzyku polisy.`);
      }
    }
    if (typeof item.ryzyko !== "string" || !ALLOWED_POLICY_RISK_SET.has(item.ryzyko)) {
      throw new SchemaError("INVALID_RISK_SCOPE", `Nieznany rodzaj ryzyka w polisie: ${item.ryzyko}.`);
    }
    if (typeof item.suma !== "number" || !Number.isFinite(item.suma) || item.suma < 0) {
      throw new SchemaError("INVALID_RISK_SCOPE", `Suma dla ryzyka "${item.ryzyko}" musi być liczbą nieujemną.`);
    }
    if (item.waluta !== undefined && !ALLOWED_CURRENCIES.has(item.waluta)) {
      throw new SchemaError("INVALID_RISK_SCOPE", `Nieobsługiwana waluta w ryzyku: ${item.waluta}.`);
    }
    if (item.swiadczenie !== undefined && !ALLOWED_PAYOUTS.has(item.swiadczenie)) {
      throw new SchemaError("INVALID_RISK_SCOPE", `Nieznany sposób wypłaty w ryzyku: ${item.swiadczenie}.`);
    }
    if (item.uwagi !== undefined && (typeof item.uwagi !== "string" || item.uwagi.length > 500)) {
      throw new SchemaError("INVALID_RISK_SCOPE", "Pole uwagi w ryzyku musi mieć maksymalnie 500 znaków.");
    }
  }
}

function validatePolicyPojazd(pojazd) {
  if (pojazd === undefined) return;
  if (!pojazd || typeof pojazd !== "object" || Array.isArray(pojazd)) {
    throw new SchemaError("INVALID_VEHICLE_DATA", "Dane pojazdu w polisie muszą być obiektem.");
  }
  for (const key of Object.keys(pojazd)) {
    if (!ALLOWED_VEHICLE_FIELDS.has(key)) {
      throw new SchemaError("INVALID_VEHICLE_DATA", `Nieznane pole "${key}" w danych pojazdu polisy.`);
    }
  }
  if (pojazd.rokProdukcji !== undefined && pojazd.rokProdukcji !== null) {
    if (!Number.isInteger(pojazd.rokProdukcji) || pojazd.rokProdukcji < 1900 || pojazd.rokProdukcji > 2100) {
      throw new SchemaError("INVALID_VEHICLE_DATA", "Rok produkcji pojazdu musi być liczbą całkowitą z zakresu 1900-2100.");
    }
  }
  if (pojazd.vin !== undefined && pojazd.vin !== null) {
    if (typeof pojazd.vin !== "string" || pojazd.vin.length > 32) {
      throw new SchemaError("INVALID_VEHICLE_DATA", "Numer VIN nie może przekraczać 32 znaków.");
    }
  }
  for (const dateField of ["dataKoncaOc", "dataPrzegladu"]) {
    const val = pojazd[dateField];
    if (val !== undefined && val !== null && val !== "") {
      if (typeof val !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        throw new SchemaError("INVALID_VEHICLE_DATA", `Pole "${dateField}" wymaga formatu daty RRRR-MM-DD.`);
      }
    }
  }
}

/**
 * Full structural and domain invariant validation for `Polisa`.
 * @param {Record<string, unknown>} policy
 * @param {Array<Record<string, unknown>>} [existingPolicies]
 */
export function validatePolicyRecord(policy, existingPolicies = []) {
  validateEntityClassification("Polisa", policy);
  if (typeof policy.typProduktu !== "string" || !PRODUCT_BY_ID.has(policy.typProduktu)) {
    throw new SchemaError("UNKNOWN_PRODUCT_TYPE", `Nieznany typ produktu: ${policy.typProduktu}.`);
  }
  if (policy.kategoriaProduktu !== undefined && !ALLOWED_PRODUCT_CATEGORIES.has(policy.kategoriaProduktu)) {
    throw new SchemaError("UNKNOWN_PRODUCT_CATEGORY", `Nieznana kategoria produktu: ${policy.kategoriaProduktu}.`);
  }
  validatePolicyZakres(policy.zakres);
  validatePolicyPojazd(policy.pojazd);
  validateBeneficiaryShares(policy.uposazeni);
  validateRenewalChain(policy, existingPolicies);

  if (policy.forma === "grupowa-bank") {
    const c = policy.cesja;
    if (
      !c ||
      typeof c !== "object" ||
      typeof c.sumaSplacajacaKredyt !== "number" ||
      typeof c.sumaDlaRodziny !== "number" ||
      c.sumaSplacajacaKredyt < 0 ||
      c.sumaDlaRodziny < 0
    ) {
      throw new SchemaError(
        "CESSION_SPLIT_REQUIRED",
        "Polisa grupowa przy banku wymaga jawnego pola cesja z rozdzieleniem sumy spłacającej kredyt i sumy dla rodziny.",
      );
    }
  }
}

/**
 * Splits a record's keys by security layer for isolated encrypted persistence.
 * @param {string} entityType
 * @param {Record<string, unknown>} record
 * @returns {{ AB: Record<string, unknown>, B9: Record<string, unknown> | null, ART10: Record<string, unknown> | null }}
 */
export function partitionRecordByLayers(entityType, record) {
  validateEntityClassification(entityType, record);
  const spec = FIELD_CLASSIFICATION[entityType];
  const ab = {};
  const b9 = {};
  const art10 = {};
  for (const [key, val] of Object.entries(record)) {
    const klasa = spec[key].xKlasa;
    if (klasa === "B9") b9[key] = val;
    else if (klasa === "ART10") art10[key] = val;
    else ab[key] = val;
  }
  return {
    AB: ab,
    B9: Object.keys(b9).length ? b9 : null,
    ART10: Object.keys(art10).length ? art10 : null,
  };
}

/**
 * Projects vault records strictly for an emergency disclosure level (`L0`, `L1`, `L2`, `L3`).
 * Fail-closed: `L3` requires explicit `allowSensitiveB9 === true`.
 * @param {Record<string, Array<Record<string, unknown>>>} vaultByEntity
 * @param {"L0" | "L1" | "L2" | "L3"} level
 * @param {{ allowSensitiveB9?: boolean }} [opts]
 */
export function projectForLevel(vaultByEntity, level, { allowSensitiveB9 = false } = {}) {
  const validLevels = new Set(["L0", "L1", "L2", "L3"]);
  if (!validLevels.has(level)) {
    throw new SchemaError("INVALID_LEVEL", `Nieznany poziom ujawniania: ${level}`);
  }
  if (level === "L3" && !allowSensitiveB9) {
    throw new SchemaError("ACCESS_DENIED_B9", "Poziom L3 wymaga odblokowania warstwy B9 / art. 10.");
  }

  const osoby = Array.isArray(vaultByEntity?.Osoba) ? vaultByEntity.Osoba : [];
  const emergencyContacts = osoby
    .filter((o) => o?.isEmergencyContact === true)
    .map((o) => ({
      etykieta: o.etykieta ?? "Kontakt awaryjny",
      telefonAwaryjny: o.telefonAwaryjny ?? "",
      relacja: o.relacja ?? "",
    }));

  if (level === "L0") {
    return {
      level: "L0",
      vaultLocationHint: "Karta awaryjna L0: skontaktuj się z osobą zaufaną i otwórz lokalny sejf poza repozytorium Git. Bez numerów PESEL, IBAN i diagnoz.",
      emergencyContacts,
    };
  }

  const allowedClasses =
    level === "L1" ? new Set(["A"]) : level === "L2" ? new Set(["A", "B"]) : new Set(["A", "B", "B9", "ART10"]);

  const projected = {};
  for (const entityType of ENTITY_TYPES) {
    const spec = FIELD_CLASSIFICATION[entityType];
    const items = Array.isArray(vaultByEntity?.[entityType]) ? vaultByEntity[entityType] : [];
    projected[entityType] = items.map((rec) => {
      const clean = {};
      for (const [k, v] of Object.entries(rec)) {
        const meta = spec[k];
        if (!meta) continue;
        if (allowedClasses.has(meta.xKlasa)) clean[k] = v;
      }
      return clean;
    });
  }
  return {
    level,
    emergencyContacts,
    entities: projected,
  };
}

/**
 * Projects strictly non-financial emergency wallet medical card (`B9` fail-closed).
 * Never exposes PESEL, IBAN, or insurance sums.
 * @param {Record<string, Array<Record<string, unknown>>>} vaultByEntity
 * @param {{ allowSensitiveB9?: boolean }} [opts]
 */
export function projectWalletMedicalCard(vaultByEntity, { allowSensitiveB9 = false } = {}) {
  if (!allowSensitiveB9) {
    throw new SchemaError("ACCESS_DENIED_B9", "Karta medyczna do portfela wymaga odblokowania warstwy wrażliwej B9.");
  }
  const osoby = Array.isArray(vaultByEntity?.Osoba) ? vaultByEntity.Osoba : [];
  const emergencyContacts = osoby
    .filter((o) => o?.isEmergencyContact === true)
    .map((o) => ({
      etykieta: o.etykieta ?? "Kontakt awaryjny",
      relacja: o.relacja ?? "",
      telefonAwaryjny: o.telefonAwaryjny ?? "",
    }));

  const cards = osoby
    .filter((o) =>
      ["grupaKrwi", "alergieKrytyczne", "lekiStale", "dawcaOrganow", "lekarzProwadzacy", "decyzjaUporczywaTerapia"].some(
        (field) => o?.[field] !== undefined && o?.[field] !== null && o?.[field] !== "",
      ),
    )
    .map((o) => ({
      etykieta: o.etykieta ?? o.id ?? "Osoba",
      grupaKrwi: o.grupaKrwi ?? null,
      alergieKrytyczne: o.alergieKrytyczne ?? null,
      lekiStale: o.lekiStale ?? null,
      dawcaOrganow: o.dawcaOrganow ?? null,
      lekarzProwadzacy: o.lekarzProwadzacy ?? null,
      decyzjaUporczywaTerapia: o.decyzjaUporczywaTerapia ?? null,
    }));

  return {
    note: "Zero PESEL, zero IBAN, zero kwot polis",
    emergencyContacts,
    cards,
  };
}

/**
 * Produces strictly non-PII catalog query payload (`additionalProperties: false`).
 * Never includes dates, policy numbers, sums, or health descriptors.
 * @param {Record<string, unknown>} policy
 * @returns {{ typProduktu: string, toryWiedzy: string[], katalogUuid: string | null }}
 */
export function projectCatalogEgress(policy) {
  validateEntityClassification("Polisa", policy);
  const product = PRODUCT_BY_ID.get(String(policy.typProduktu ?? ""));
  const allowedTracks = Array.isArray(policy.toryWiedzy)
    ? policy.toryWiedzy.filter((t) => TAXONOMY.allKnowledgeTracks.includes(t))
    : product?.knowledgeTracks ?? [];
  const kategoria =
    typeof policy.kategoriaProduktu === "string" && ALLOWED_PRODUCT_CATEGORIES.has(policy.kategoriaProduktu)
      ? policy.kategoriaProduktu
      : product?.productCategory ?? "osobowe";
  return {
    kategoria,
    typProduktu: product ? product.id : "inne",
    toryWiedzy: [...allowedTracks],
    katalogUuid: typeof policy.katalogUuid === "string" && /^[0-9a-f-]{36}$/i.test(policy.katalogUuid)
      ? policy.katalogUuid
      : null,
  };
}

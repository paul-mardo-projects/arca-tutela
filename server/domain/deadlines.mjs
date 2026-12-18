/**
 * Deterministic Polish legal & crisis deadline evaluators with strict FAIL-CLOSED rules.
 * All copy inside `buildCrisisTimeline` respects UX grief constraints (<= 15 words per sentence, no em/en dashes).
 */

const LEGAL_SNAPSHOT_DATE = "2026-12-17";
const VERIFIED_BY = "Rada AI / ELI";

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function addDays(base, days) {
  return new Date(base.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Evaluates funeral allowance limit strictly by date of death (`Dz.U. 2025/718`).
 * @param {string | Date} deathDate
 * @returns {{ amountPln: number, rule: string }}
 */
export function evaluateFuneralAllowance(deathDate) {
  const d = toDate(deathDate);
  if (!d) return { amountPln: 7000, rule: "Dz.U. 2025/718 (wymagana dokładna data zgonu)" };
  if (d >= new Date("2026-01-01T00:00:00Z")) {
    return { amountPln: 7000, rule: "Dz.U. 2025/718 (zgon od 1.01.2026 r.: 7 000 zł)" };
  }
  return { amountPln: 4000, rule: "Przed 1.01.2026 r.: stary limit 4 000 zł" };
}

/**
 * Deterministic crisis timeline & checklist across 5 scenarios with `"Tego nie musisz robić dziś"`.
 * @param {{ scenario?: "smierc" | "spiaczka" | "jednoczesna_smierc" | "zaginiecie" | "utrata_pamieci", eventDate?: string | Date, hasJdg?: boolean, hasMinors?: boolean, hasForeignBroker?: boolean }} input
 */
export function buildCrisisTimeline({
  scenario = "smierc",
  eventDate = new Date().toISOString().slice(0, 10),
  hasJdg = false,
  hasMinors = false,
  hasForeignBroker = false,
} = {}) {
  const d = toDate(eventDate) ?? new Date();
  const baseDateStr = d.toISOString().slice(0, 10);
  const funeral = evaluateFuneralAllowance(d);

  const horizons = [];
  if (scenario === "spiaczka" || scenario === "utrata_pamieci") {
    const isMemoryLoss = scenario === "utrata_pamieci";
    horizons.push(
      {
        horizon: "72 godziny",
        dueDate: addDays(d, 3),
        title: isMemoryLoss
          ? "Ochrona urządzeń i haseł przy utracie pamięci."
          : "Bezpieczeństwo rodziny i finanse w szpitalu.",
        actions: [
          "Podłącz telefon do ładowarki i nie restartuj go, aby zachować odblokowaną sesję (AFU).",
          "Nie oddawaj zablokowanego telefonu do zwykłego serwisu GSM, bo grozi to utratą danych.",
          "W razie potrzeby skorzystaj z pomocy biegłego informatyki śledczej lub bezpiecznie przechowaj sprzęt.",
          "Sprawdź własną poduszkę finansową na osobnym rachunku małżonka.",
          "Zweryfikuj dostęp do dokumentacji medycznej przez IKP oraz kartę medyczną.",
        ],
        zrodlo: "SN III CZ 97/24; IKP pacjent.gov.pl; Prawo bankowe Dz.U. 2024/1646",
      },
      {
        horizon: "1 tydzień",
        dueDate: addDays(d, 7),
        title: "Emergency Access, pełnomocnictwa i opieka domowa.",
        actions: [
          "Aktywuj Emergency Access w Bitwardenie lub Protonie, bo działa bez aktu zgonu.",
          "Sprawdź upoważnienia medyczne w IKP oraz zakres pełnomocnictw notarialnych.",
          "Przejrzyj instrukcję domu, zawory, piec oraz opiekę nad zwierzętami domowymi.",
          hasJdg
            ? "Sprawdź pełnomocnika JDG w CEIDG oraz skrzynkę e-Doręczeń."
            : "Opłać bieżące rachunki z listy zleceń stałych na koncie wspólnym.",
        ],
        zrodlo: "art. 98-99 KC; CEIDG; e-Doręczenia",
      },
      {
        horizon: "1 miesiąc",
        dueDate: addDays(d, 30),
        title: "Zgłoszenia polis szpitalnych i ocena formalna.",
        actions: [
          "Sprawdź polisy szpitalne, NNW i utraty dochodu w sejfie.",
          "Potwierdź w banku zakres honorowanych pełnomocnictw szczególnych.",
          "Pamiętaj, że projekt o pełnomocnictwie rejestrowanym jeszcze nie obowiązuje.",
        ],
        zrodlo: "Druk Sejmowy nr 2645; art. 817 KC",
      },
    );
  } else if (scenario === "zaginiecie") {
    horizons.push(
      {
        horizon: "Pierwsze 24 godziny",
        dueDate: addDays(d, 1),
        title: "Zgłoszenie zaginięcia i ochrona sprzętu.",
        actions: [
          "Zgłoś zaginięcie na policję i sprawdź ostatnie aktywne logowania lub urządzenia.",
          "Zabezpiecz telefon zaginionego na ładowarce bez restartu, jeśli został w domu (AFU).",
          "Nie oddawaj zablokowanego telefonu do zwykłego serwisu GSM, bo grozi to utratą danych.",
          "Sprawdź w kopercie L0 kontakty do koordynatora IT i osób zaufanych.",
        ],
        zrodlo: "Wytyczne poszukiwawcze Policji; zasada AFU/BFU",
      },
      {
        horizon: "1 miesiąc",
        dueDate: addDays(d, 30),
        title: "Działania bez aktu zgonu i ochrona rachunków.",
        actions: [
          "Pamiętaj, że brak aktu zgonu blokuje procedury bankowe oraz Apple i Google.",
          "Korzystaj wyłącznie z rachunku wspólnego i ważnych pełnomocnictw udzielonych za życia.",
          "Aktywuj Emergency Access w Protonie lub Bitwardenie po terminie karencji.",
          "Przejrzyj instrukcję domu, zawory, piec oraz opiekę nad zwierzętami domowymi.",
        ],
        zrodlo: "art. 98-109 KC; Prawo bankowe Dz.U. 2024/1646",
      },
      {
        horizon: "6 miesięcy - 10 lat",
        dueDate: addDays(d, 180),
        title: "Sądowe uznanie za zmarłego przy zaginięciu.",
        actions: [
          "Ustalenie zgonu trwa zwykle 10 lat od końca roku (wyjątki katastrofy: 6 miesięcy).",
          "Osoba zaginiona jako dziecko wymaga ukończenia co najmniej 23 roku życia.",
          "Zabezpiecz kopię umowy najmu, polis oraz dowody opłacania składek z konta wspólnego.",
        ],
        zrodlo: "art. 29-31 KC; KPC postępowanie o uznanie za zmarłego",
      },
    );
  } else {
    horizons.push(
      {
        horizon: "72 godziny",
        dueDate: addDays(d, 3),
        title: "Pierwsze kroki, telefon AFU i karta zgonu.",
        actions: [
          "Podłącz telefon do ładowarki i nie restartuj go, aby zachować odblokowaną sesję (AFU).",
          "Nie oddawaj zablokowanego telefonu do zwykłego serwisu GSM, bo grozi to utratą danych.",
          "Zrób zdjęcie obu stron karty zgonu przed oddaniem w USC.",
          "Akt zgonu nie zawiera przyczyny śmierci potrzebnej wielu ubezpieczycielom.",
          "Korzystaj wyłącznie ze środków na koncie własnym lub wspólnym małżonka.",
          "Nie loguj się na konto zmarłego w banku ani ZUS.",
          scenario === "jednoczesna_smierc" || hasMinors
            ? "Sprawdź dane opiekuna dziecka i karty L1 w kopercie."
            : "Powiadom osobę zaufaną z listy kontaktów awaryjnych.",
        ],
        zrodlo: "art. 95 Dz.U. 2026/393; Dz.U. 2024/576; KK art. 267/287",
      },
      {
        horizon: "1 tydzień",
        dueDate: addDays(d, 7),
        title: "Zgłoszenie polis i rachunków bez czekania na spadek.",
        actions: [
          "Zgłoś zdarzenie do ubezpieczycieli nawet bez kompletu dokumentów medycznych.",
          "Wykorzystaj listę zleceń stałych oraz instrukcję domu i opieki nad zwierzętami.",
          "Sprawdź dyspozycję z art. 56 Prawa bankowego do 20-krotności średniej płacy GUS.",
        ],
        zrodlo: "Prawo bankowe art. 55-56 Dz.U. 2024/1646; art. 26 Dz.U. 2024/581",
      },
      {
        horizon: "30 dni",
        dueDate: addDays(d, 30),
        title: "Terminy pracownicze i decyzje ubezpieczycieli.",
        actions: [
          "Ubezpieczyciel ma 30 dni na świadczenie lub pisemne wyjaśnienie.",
          hasJdg
            ? "Bez zarządcy sukcesyjnego umowy o pracę wygasają po 30 dniach."
            : "Rozlicz niewypłacone wynagrodzenie i odprawę pośmiertną u pracodawcy (HR).",
        ],
        zrodlo: "art. 817 KC; art. 63(1), 63(2) i 93 KP",
      },
      {
        horizon: "2 miesiące",
        dueDate: addDays(d, 60),
        title: "Zarząd sukcesyjny i poszukiwanie aktywów.",
        actions: [
          hasJdg
            ? "Powołanie zarządcy po śmierci wymaga notariusza i ponad 85/100 udziału."
            : "Sprawdź w PUE ZUS i mObywatel produkty emerytalne (zamiast uchylonej CIE).",
          "Przejrzyj wyciągi z 24 miesięcy oraz listę zagranicznych kont i wierzytelności.",
        ],
        zrodlo: "Dz.U. 2021/170 art. 12; Dz.U. 2025/1216 (uchylenie CIE)",
      },
      {
        horizon: "6 miesięcy",
        dueDate: addDays(d, 180),
        title: "Spadek, NORT, spis inwentarza i SD-Z2.",
        actions: [
          "Złóż oświadczenie spadkowe w terminie 6 miesięcy od wiedzy o tytule.",
          "Pamiętaj, że spis inwentarza u komornika trwa długo, a BIK odpowiada dopiero po spadku.",
          "Nie ufaj bezkrytycznie AI w sprawie testamentów: projekt testamentu audiowizualnego nadal nie obowiązuje.",
          "Po uprawomocnieniu postanowienia lub APD złóż SD-Z2 w ciągu 6 miesięcy.",
          hasForeignBroker
            ? "Dla aktywów USA powyżej 60 000 USD sprawdź IRS Form 706-NA."
            : "Pobierz historię transakcji maklerskich pod cost basis (art. 22 ust. 1m PIT).",
        ],
        zrodlo: "art. 1015 KC; art. 4a Dz.U. 2026/478; Ordynacja art. 100",
      },
      {
        horizon: "12 miesięcy",
        dueDate: addDays(d, 365),
        title: `Zasiłek pogrzebowy (${funeral.amountPln} zł) i PIT roczny.`,
        actions: [
          `Złóż wniosek o zasiłek pogrzebowy (${funeral.amountPln} zł dla tej daty) w 12 miesięcy.`,
          "Rozlicz z urzędem skarbowym ostatni rok podatkowy zmarłego.",
        ],
        zrodlo: funeral.rule,
      },
      {
        horizon: "3 lata",
        dueDate: addDays(d, 1095),
        title: "Termin przedawnienia roszczeń z przerwaniem biegu.",
        actions: [
          "Zgłoszenie roszczenia ubezpieczycielowi przerywa bieg przedawnienia z art. 819 § 4 KC.",
          "W razie niepewnej daty doręczenia decyzji sprawdź termin na koniec roku.",
        ],
        zrodlo: "art. 819 § 4 KC; art. 118 KC; SN III CZP 76/19",
      },
    );
  }

  return {
    scenario,
    eventDate: baseDateStr,
    stanNaDzien: LEGAL_SNAPSHOT_DATE,
    zweryfikowal: VERIFIED_BY,
    horizons: horizons.map((h) => ({ ...h, stanNaDzien: LEGAL_SNAPSHOT_DATE, zweryfikowal: VERIFIED_BY })),
    notNeededToday: [
      "W pierwszym tygodniu nie musisz dzielić mieszkania ani sprzedawać aktywów.",
      "Nie musisz odpowiadać od razu na pisma o długach bez weryfikacji.",
      "Nie zakładaj, że ubezpieczyciel sam wykryje zgon w bazie PESEL.",
      "Nie oddawaj od razu sprzętu elektronicznego do zwykłego punktu naprawy.",
    ],
    assetDiscoveryProtocol: [
      "Wyciągi bankowe z ostatnich 24 miesięcy (powtarzalne składki i polecenia zapłaty).",
      "PUE ZUS i mObywatel dla kont emerytalnych (CIE została uchylona).",
      "Dział kadr pracodawcy pod kątem ubezpieczenia grupowego, świadectw pracy i PPK.",
      "Centralna Informacja o Rachunkach obejmuje tylko banki i SKOK (bez zagranicy i skrytek).",
      "Nowela PESEL od 2027 r. daje ubezpieczycielom tylko dane dowodów osobistych.",
    ],
    glossary: {
      AFU: "Stan telefonu po pierwszym odblokowaniu od włączenia, który warto zachować na ładowarce.",
      BFU: "Stan telefonu po restarcie przed pierwszym PINem, gdzie odzysk danych jest najtrudniejszy.",
      "Emergency Access": "Awaryjny dostęp do menedżera haseł lub poczty uruchamiany po czasie karencji.",
      "art. 56 Pr. bank.": "Dyspozycja na wypadek śmierci do limitu 20-krotności średniej płacy GUS.",
      OWU: "Ogólne Warunki Ubezpieczenia opisujące zakres ochrony i wyłączenia odpowiedzialności.",
      ZUS: "Zakład Ubezpieczeń Społecznych obsługujący zasiłek pogrzebowy, rentę rodzinną i PUE ZUS.",
      NFZ: "Narodowy Fundusz Zdrowia finansujący publiczne leczenie i programy lekowe.",
      ETF: "Fundusz notowany na giełdzie kupowany na rachunku maklerskim lub IKE.",
      "PIT-8C": "Informacja podatkowa od polskiego maklera o przychodach i kosztach z giełdy.",
      uposazony: "Osoba wskazana w polisie, która otrzymuje świadczenie poza masą spadkową.",
      zachowek: "Roszczenie pieniężne bliskich pominiętych w testamencie (dla małoletnich dwie trzecie udziału).",
      APD: "Akt poświadczenia dziedziczenia sporządzany u notariusza przy zgodzie wszystkich spadkobierców.",
      "SD-Z2": "Zgłoszenie do urzędu skarbowego dające najbliższej rodzinie zwolnienie z podatku.",
    },
  };
}

/**
 * FAIL-CLOSED evaluation of `art. 819 § 4 KC` & `art. 118 KC` insurance claim limitation.
 * Never claims a claim is time-barred if delivery date or filing date is missing/uncertain.
 */
export function evaluateLimitation819({
  eventDate,
  claimFiledDate = null,
  writtenDecisionDeliveredDate = null,
  now = new Date(),
} = {}) {
  const evt = toDate(eventDate);
  const current = toDate(now) ?? new Date();
  if (!evt) {
    return { status: "NIEPEWNE_STOP", allowTimeBarredNotice: false, reason: "Brak pewnej daty zdarzenia (FAIL-CLOSED)." };
  }
  const filed = toDate(claimFiledDate);
  const delivered = toDate(writtenDecisionDeliveredDate);
  if (filed && !delivered) {
    return {
      status: "PRZERWANE_W_TOKU",
      allowTimeBarredNotice: false,
      reason: "Zgłoszenie roszczenia przerwało bieg z art. 819 § 4 KC i brak doręczonego pisemnego stanowiska TU.",
    };
  }
  const anchor = delivered ?? evt;
  const endOfYearLimit = new Date(Date.UTC(anchor.getUTCFullYear() + 3, 11, 31, 23, 59, 59));
  if (current <= endOfYearLimit) {
    return {
      status: "AKTYWNE",
      allowTimeBarredNotice: false,
      deadlineEndDate: endOfYearLimit.toISOString().slice(0, 10),
      reason: "Termin liczony z uwzględnieniem reguły końca roku kalendarzowego (art. 118 KC) jeszcze nie upłynął.",
    };
  }
  if (!delivered) {
    return {
      status: "NIEPEWNE_STOP",
      allowTimeBarredNotice: false,
      reason: "Brak udokumentowanej daty doręczenia decyzji TU blokuje komunikat o przedawnieniu (art. 819 § 4 KC).",
    };
  }
  return {
    status: "WYMAGA_WERYFIKACJI_PRAWNEJ",
    allowTimeBarredNotice: false,
    deadlineEndDate: endOfYearLimit.toISOString().slice(0, 10),
    reason: "Upłynęły 3 lata z końcem roku od doręczenia decyzji, ale ponowne zgłoszenie lub szczególne przerwanie wymaga oceny prawnej.",
  };
}

/**
 * FAIL-CLOSED evaluator for replacing a bank mortgage group policy with an individual policy (`Rekomendacja U`).
 */
export function evaluateMortgageSwap({
  hasBankWrittenAcceptance = false,
  hasCessionConfirmed = false,
  oldPolicyEndDate,
  newPolicyStartDate,
} = {}) {
  const reasons = [];
  if (!hasBankWrittenAcceptance) reasons.push("Brak wgranego pisemnego potwierdzenia akceptacji nowej polisy przez bank.");
  if (!hasCessionConfirmed) reasons.push("Brak potwierdzenia ustanowienia cesji na bank.");
  const oldEnd = toDate(oldPolicyEndDate);
  const newStart = toDate(newPolicyStartDate);
  if (!oldEnd || !newStart) {
    reasons.push("Brak dat końcowej starej polisy lub początkowej nowej polisy.");
  } else if (newStart.getTime() > oldEnd.getTime()) {
    const gapDays = Math.ceil((newStart.getTime() - oldEnd.getTime()) / 86_400_000);
    reasons.push(`Wykryto lukę ochrony (${gapDays} dni przerwy między starą a nową polisą).`);
  }
  return {
    safeToCancel: reasons.length === 0,
    reasons,
  };
}

/**
 * FAIL-CLOSED evaluator for minor beneficiaries, `art. 102 KRO vs art. 831 § 3 KC`, `zachowek 2/3`, patchwork, and UFK.
 */
export function evaluateFamilyAndMinorRisks({ policies = [], persons = [], legalDocs = [], divorceDate = null } = {}) {
  const warnings = [];
  const personById = new Map(persons.map((p) => [p.id, p]));
  const minorIds = new Set(persons.filter((p) => p?.isMinor === true).map((p) => p.id));
  const exSpouseIds = new Set(persons.filter((p) => p?.isExSpouse === true).map((p) => p.id));

  for (const pol of policies) {
    if (pol?.isUfk === true) {
      warnings.push({
        code: "UFK_MARITAL_PROPERTY",
        policyId: pol.id,
        reason: "Polisa inwestycyjno-lokatowa (UFK): w przeciwieństwie do polisy czysto ochronnej jej wartość może podlegać rozliczeniom dorobku (art. 45 KRO).",
      });
    }
    const beneficiaries = Array.isArray(pol?.uposazeni) ? pol.uposazeni : [];
    for (const u of beneficiaries) {
      const target = personById.get(u?.osoba);
      if (minorIds.has(u?.osoba) || target?.isMinor === true) {
        warnings.push({
          code: "STOP_SAD_OPIEKUNCZY",
          policyId: pol.id,
          blockDirectPayoutInstruction: true,
          reason:
            "Małoletni wskazany bezpośrednio jako uposażony: wypłata poza spadkiem (art. 831 § 3 KC), zarządca z art. 102 KRO nie obejmuje polisy, a wydatkowanie podlega kontroli sądu rodzinnego (art. 101 § 3 KRO).",
        });
      }
      if (exSpouseIds.has(u?.osoba) || target?.isExSpouse === true || (divorceDate && u?.potwierdzoneWTU == null)) {
        warnings.push({
          code: "EX_SPOUSE_OR_DIVORCE_REVIEW",
          policyId: pol.id,
          reason: "Rozwód nie cofa automatycznie imiennego uposażenia ani testamentu — wymagany pilny przegląd uposażonych.",
        });
      }
    }
  }

  const wills = legalDocs.filter((d) => String(d?.typ ?? "").startsWith("testament"));
  for (const w of wills) {
    if (w?.testamentWspolny === true) {
      warnings.push({ code: "INVALID_JOINT_WILL", docId: w.id, reason: "Testament wspólny jest z mocy prawa nieważny (art. 942 KC)." });
    }
    if (!w?.maPodstawienie) {
      warnings.push({ code: "MISSING_SUBSTITUTION", docId: w.id, reason: "Brak podstawienia testamentowego na wypadek jednoczesnej śmierci (art. 32 i 963 KC)." });
    }
    if (!w?.maWskazanieGdzieOryginal && !w?.gdzieOryginal) {
      warnings.push({ code: "MISSING_WILL_LOCATION", docId: w.id, reason: "Brak zapisanej lokalizacji oryginału testamentu / wpisu NORT." });
    }
    if (minorIds.size > 0) {
      warnings.push({
        code: "ZACHOWEK_MINOR_TWO_THIRDS",
        docId: w.id,
        reason: "Testament pomijający małoletnich zstępnych rodzi zachowek 2/3 udziału ustawowego (art. 991 i 121 KC; możliwe raty/odroczenie z art. 997¹ KC i zrzeczenie z art. 1048 § 2 KC).",
      });
    }
  }

  return {
    ok: warnings.length === 0,
    blockDirectMinorPayout: warnings.some((w) => w.blockDirectPayoutInstruction),
    warnings,
  };
}

/**
 * FAIL-CLOSED evaluator for CEIDG JDG succession manager (`Dz.U. 2021/170`, `Dz.U. 2026/507` from 1.11.2028),
 * `e-Doręczenia` 14-day service fiction, and post-mortem expiry of `ZUS-PEL / UPL-1 / PPS-1`.
 */
export function evaluateJdgSuccession({
  shareNumerator = 0,
  shareDenominator = 100,
  appointedBeforeDeath = false,
  effectiveDate = new Date().toISOString().slice(0, 10),
  isDeceased = false,
} = {}) {
  const ratio = shareDenominator > 0 ? shareNumerator / shareDenominator : 0;
  const eff = toDate(effectiveDate) ?? new Date();
  const thresholdDate = new Date("2028-11-01T00:00:00Z");
  const requiresNoBanDeclaration2026_507 = appointedBeforeDeath && eff >= thresholdDate;

  const eligibleForPosthumousAppointment = appointedBeforeDeath ? true : ratio > 0.85;
  const warnings = [];
  if (!appointedBeforeDeath && ratio <= 0.85) {
    warnings.push("Powołanie zarządcy sukcesyjnego po śmierci wymaga udziału przekraczającego > 85/100 (równe 85/100 jest odrzucane).");
  }
  if (requiresNoBanDeclaration2026_507) {
    warnings.push("Od 1.11.2028 r. obowiązuje nowela Dz.U. 2026/507: wymagane pisemne oświadczenie kandydata o braku zakazów przy powołaniu za życia.");
  }
  if (isDeceased) {
    warnings.push("Zgon mocodawcy wygasza ZUS-PEL, UPL-1 i PPS-1 (logowanie/deklaracje jako pełnomocnik po śmierci są niedopuszczalne).");
  }
  warnings.push("Skrzynka e-Doręczeń (ADE/BAE) wywołuje 14-dniową fikcję doręczenia — pilnuj ciągłości administratora lub zarządcy sukcesyjnego.");

  return {
    eligible: eligibleForPosthumousAppointment,
    requiresNoBanDeclaration2026_507,
    allowLegacyPoAUse: !isDeceased,
    eDoreczeniaFictionDays: 14,
    warnings,
  };
}

/**
 * FAIL-CLOSED evaluator for Finax OIPE, XTB § 19.2 conflict, IBKR US-situs > 60k USD, and missing cost basis.
 */
export function evaluateBrokerTaxAsset(asset = {}) {
  const broker = String(asset.broker ?? asset.instytucjaNazwa ?? "").toLowerCase();
  const klasa = String(asset.klasa ?? "").toLowerCase();
  const warnings = [];
  let entersEstate = klasa !== "ike" && klasa !== "ikze";
  let beneficiaryBypassAllowed = klasa === "ike" || klasa === "ikze";
  let taxCalculationBlocked = false;
  let categoricalSettlementBlocked = false;

  if (klasa === "oipe") {
    entersEstate = true;
    beneficiaryBypassAllowed = false;
    warnings.push("Finax OIPE (PEPP): brak wskazania osoby uprawnionej przy otwarciu umowy — aktywa wchodzą do masy spadkowej (+ SD-Z2 w 6 mies.).");
  }
  if (broker.includes("xtb")) {
    categoricalSettlementBlocked = true;
    warnings.push("XTB FAIL-CLOSED: wykryta rozbieżność między Centrum Pomocy XTB a § 19.2 Regulaminu 30.11.2026 (CFD 2 dni zamknięcia vs OMI/prawa ułamkowe).");
  }
  if (broker.includes("ibkr") || asset.czyUsSitus === true) {
    if (asset.czyUsSitus === true && Number(asset.wartoscUsd ?? 0) > 60_000) {
      warnings.push("U.S.-situs > 60 000 USD: wymagany IRS Form 706-NA i Transfer Certificate (irlandzkie ETF UCITS są zwolnione niezależnie od brokera).");
    }
    if (broker.includes("ibkr")) {
      warnings.push("IBKR nie wystawia polskiego PIT-8C — konieczne archiwum raportów historii transakcji i kursów NBP.");
    }
  }
  if ((klasa === "rachunek-maklerski" || klasa === "oipe") && asset.costBasisExported !== true) {
    taxCalculationBlocked = true;
    warnings.push("Brak wyeksportowanego archiwum cost basis: wyliczenie podatku dochodowego spadkobiercy (art. 22 ust. 1m PIT) jest zablokowane.");
  }

  return {
    entersEstate,
    beneficiaryBypassAllowed,
    categoricalSettlementBlocked,
    taxCalculationBlocked,
    warnings,
  };
}

/**
 * Deterministic audit for digital legacy hygiene: platform successors, 2FA backups, self-hosting, and billing cards.
 * Strictly prohibits illegal login/piracy workarounds or foreign-bank PESEL evasion.
 */
export function evaluateDigitalLegacyAudit({ digitalItems = [], standingOrders = [] } = {}) {
  const warnings = [];

  for (const item of digitalItems) {
    const id = item?.id ?? "cyf";
    const plat = String(item?.platforma ?? "").toLowerCase();

    if (plat === "google-workspace" && !item?.maDrugiegoAdmina) {
      warnings.push({
        code: "GOOGLE_WORKSPACE_NO_SECOND_ADMIN",
        recordId: id,
        message: "Google Workspace nie obsługuje Menedżera nieaktywnych kont — dodaj drugiego administratora organizacji.",
      });
    }
    if (plat === "apple") {
      if (item?.appleDataUrodzeniaSprawdzona !== true) {
        warnings.push({
          code: "APPLE_BIRTHDATE_UNVERIFIED",
          recordId: id,
          message: "Opiekun konta Apple wymaga podania daty urodzenia zgodnej z kontem — sprawdź ją zawczasu.",
        });
      }
      warnings.push({
        code: "APPLE_KEYCHAIN_NOT_INHERITED",
        recordId: id,
        message: "Opiekun konta Apple otrzymuje zdjęcia, notatki i kopię iCloud, ale NIE dziedziczy pęku kluczy (Hasła), passkeys ani licencji.",
      });
      if (item?.uzywaHideMyEmail === true) {
        warnings.push({
          code: "APPLE_HIDE_MY_EMAIL_RISK",
          recordId: id,
          message: "Aktywne aliasy Hide My Email znikną wraz z zamknięciem konta Apple i zablokują resety innych kont.",
        });
      }
    }
    if (plat === "meta" && !item?.maDrugiegoAdmina) {
      warnings.push({
        code: "META_PAGE_GROUP_NO_SECOND_ADMIN",
        recordId: id,
        message: "Strony i grupy Meta wymagają co najmniej dwóch administratorów, aby nie utracić dostępu po zgonie właściciela.",
      });
    }
    if (plat === "microsoft") {
      warnings.push({
        code: "MICROSOFT_INACTIVITY_2Y",
        recordId: id,
        message: "Microsoft usuwa nieaktywne konto po 2 latach (brak klasycznego Opiekuna konta i ryzyko utraty pakietu rodzinnego).",
      });
    }
    if (plat === "menedzer-hasel" && item?.emergencyAccessStatus !== "aktywny") {
      warnings.push({
        code: "PASSWORD_MANAGER_NO_EMERGENCY_ACCESS",
        recordId: id,
        message: "Wybrany menedżer haseł nie ma aktywnego Emergency Access (Dashlane usunął funkcję, 1Password wymaga kopii Emergency Kit).",
      });
    }
    if (item?.maZapasowyYubikeyLubKody === false) {
      warnings.push({
        code: "MISSING_2FA_BACKUP_KEY",
        recordId: id,
        message: "Brak potwierdzonego zapasowego klucza sprzętowego 2FA lub miejsca zapisu kodów zapasowych na wypadek zdarzenia.",
      });
    }
    if (plat === "self-hosting" && !item?.koordynatorTechnicznyRef) {
      warnings.push({
        code: "SELF_HOSTING_NO_COORDINATOR",
        recordId: id,
        message: "Domowy serwer / NAS / Smart Home bez przypisanego koordynatora technicznego grozi trwałą utratą danych.",
      });
    }
    if ((plat === "chmura-backup" || item?.krytycznosc === "wysoka") && item?.platnoscZRachunkuWspolnego === false) {
      warnings.push({
        code: "CRITICAL_CLOUD_INDIVIDUAL_CARD",
        recordId: id,
        message: "Krytyczna chmura/usługa opłacana z karty indywidualnej może wygasnąć po jej blokadzie — przenieś płatność na rachunek wspólny lub kartę małżonka.",
      });
    }
  }

  for (const order of standingOrders) {
    if (order?.krytyczneDlaRodziny === true && order?.kartaZRachunkuWspolnego === false) {
      warnings.push({
        code: "CRITICAL_CLOUD_INDIVIDUAL_CARD",
        recordId: order?.id ?? "zlecenie",
        message: "Krytyczny abonament domowy obciąża kartę indywidualną — przenieś płatność na rachunek wspólny lub kartę żyjącego małżonka.",
      });
    }
  }

  return { ok: warnings.length === 0, warnings };
}

/**
 * Deterministic extended estate audit covering art. 56 Pr. bank., TFI vs Group III tax trap, KIR limits,
 * crypto valuation/helpers, vehicles/firearms, sp. z o.o. art. 183 KSH, IKP, PESEL freeze, and receivables proofs.
 */
export function evaluateExtendedEstateAudit({
  assets = [],
  receivables = [],
  physicalAssets = [],
  legalDocs = [],
  persons = [],
  policies = [],
  now = new Date(),
} = {}) {
  const warnings = [];
  const currentMs = (toDate(now) ?? new Date()).getTime();

  for (const asset of assets) {
    const id = asset?.id ?? "aktywo";
    const klasa = String(asset?.klasa ?? "").toLowerCase();

    if ((klasa === "rachunek-bankowy" || klasa === "lokata") && asset?.typRachunkuBankPotwierdzony56 !== true) {
      warnings.push({
        code: "BANK_ART56_TYPE_UNVERIFIED",
        recordId: id,
        message: `Zweryfikuj w banku czy rachunek pozwala na dyspozycję z art. 56 Pr. bank. (limit: 20-krotność średniej płacy GUS; bez kont firmowych i wspólnych; stan na ${LEGAL_SNAPSHOT_DATE}).`,
      });
    }
    if (klasa === "tfi" && asset?.beneficjentTrzeciaGrupa === true) {
      warnings.push({
        code: "TFI_TAX_GROUP_III_WARNING",
        recordId: id,
        message: "UWAGA PODATKOWA (FAIL-CLOSED): W przeciwieństwie do polisy na życie (art. 831 § 3 KC), dyspozycja TFI NIE zwalnia osoby z III grupy (np. konkubenta) z podatku od spadków — skonsultuj się z doradcą sukcesyjnym/podatkowym.",
      });
    }
    if (klasa === "bank-zagraniczny-fintech" || klasa === "skrytka-bankowa") {
      warnings.push({
        code: "OUTSIDE_KIR_VISIBILITY",
        recordId: id,
        message: "Banki zagraniczne, fintechy oraz skrytki bankowe nie są widoczne w polskiej Centralnej Informacji o Rachunkach (KIR) — wymagają jawnego spisu w kopercie L1/L2.",
      });
    }
    if (klasa === "krypto") {
      const hasVal = Number.isFinite(Number(asset?.szacunkowaWartoscPln)) && Number(asset.szacunkowaWartoscPln) > 0;
      if (!hasVal || !asset?.ktoPomoze) {
        warnings.push({
          code: "CRYPTO_MISSING_VALUATION_OR_HELPER",
          recordId: id,
          message: "Aktywa kryptowalutowe wymagają podania orientacyjnej wartości w PLN i zaufanego kontaktu technicznego do odzysku (seed przechowuj wyłącznie poza Arca Tutela).",
        });
      }
    }
  }

  for (const item of physicalAssets) {
    const id = item?.id ?? "majatek";
    const kat = String(item?.kategoria ?? "").toLowerCase();
    if (kat === "pojazd") {
      warnings.push({
        code: "VEHICLE_OC_AUTORENEWAL",
        recordId: id,
        message: "Pojazd: pamiętaj o automatycznym przedłużeniu polisy OC komunikacyjnego i trudności wypowiedzenia umowy bez podpisu właściciela.",
      });
    }
    const isHighCollection = kat === "kolekcja-sprzet" && Number(item?.szacunkowaWartoscPln ?? 0) >= 5000;
    if ((kat === "bron" || isHighCollection) && (!item?.kontaktyBranzowe || !item?.instrukcjaPostepowania)) {
      warnings.push({
        code: "FIREARMS_OR_HIGH_VALUE_NO_CONTACTS",
        recordId: id,
        message: "Broń lub cenny sprzęt specjalistyczny wymagają wyceny orientacyjnej, instrukcji zbycia/depozytu i 2-3 kontaktów branżowych.",
      });
    }
  }

  for (const doc of legalDocs) {
    const id = doc?.id ?? "dok";
    if (doc?.typDzialalnosci === "spolka" && doc?.umowaSpolkiArt183Sprawdzona !== true) {
      warnings.push({
        code: "COMPANY_ART183_KSH_UNCHECKED",
        recordId: id,
        message: "Spółka prawa handlowego: sprawdź umowę spółki pod kątem ograniczenia lub wyłączenia wstąpienia spadkobierców (art. 183 KSH).",
      });
    }
    if (doc?.typDzialalnosci === "jdg" && !doc?.zapasowyZarzadcaSukcesyjny) {
      warnings.push({
        code: "JDG_NO_BACKUP_MANAGER",
        recordId: id,
        message: "JDG: warto zgłosić w CEIDG również zapasowego zarządcę sukcesyjnego na wypadek odmowy lub jednoczesnej śmierci kandydata.",
      });
    }
  }

  for (const p of persons) {
    const id = p?.id ?? "osoba";
    if (p?.isMinor === true && p?.dzieckoWidoczneWIkp !== true) {
      warnings.push({
        code: "IKP_MINOR_NOT_VERIFIED",
        recordId: id,
        message: "Sprawdź na koncie IKP rodzica (pacjent.gov.pl), czy małoletnie dziecko jest prawidłowo podpięte i zgłoszone do ubezpieczenia ZUS.",
      });
    }
    if (p?.isMinor !== true && p?.zgodaIkpDokumentacja === false) {
      warnings.push({
        code: "IKP_MEDICAL_CONSENT_MISSING",
        recordId: id,
        message: "Brak potwierdzonej zgody w IKP na wgląd w dokumentację medyczną i stan zdrowia (krytyczne szczególnie w związkach nieformalnych).",
      });
    }
    if (p?.isMinor !== true && p?.peselZastrzezony === false) {
      warnings.push({
        code: "PESEL_FREEZE_REMINDER",
        recordId: id,
        message: "Rozważ zastrzeżenie numeru PESEL (mObywatel) dla dorosłych członków rodziny oraz seniorów, by chronić majątek przed wyłudzeniami.",
      });
    }
  }

  for (const rec of receivables) {
    if (!rec?.dowodGdzie) {
      warnings.push({
        code: "RECEIVABLES_MISSING_PROOF",
        recordId: rec?.id ?? "wierzytelnosc",
        message: "Wierzytelność bez wskazania lokalizacji umowy lub potwierdzenia przelewu może okazać się nieściągalna dla spadkobierców.",
      });
    }
  }

  for (const pol of policies) {
    if (pol?.typProduktu !== "komunikacyjne" || (pol?.status && pol.status !== "aktywna")) continue;
    const id = pol?.id ?? "polisa-auto";
    const endDateStr = pol?.pojazd?.dataKoncaOc || pol?.okres?.koniec || "";
    const endDate = toDate(endDateStr);
    if (!endDate) {
      warnings.push({
        code: "VEHICLE_POLICY_NO_OC_END_DATE",
        recordId: id,
        message: "Polisa pojazdu nie ma wpisanej daty końca OC — brak ciągłości OC grozi wysoką karą UFG już za 1 dzień przerwy.",
      });
    } else {
      const daysLeft = Math.ceil((endDate.getTime() - currentMs) / 86_400_000);
      if (daysLeft <= 30) {
        warnings.push({
          code: "VEHICLE_OC_EXPIRING_SOON",
          recordId: id,
          message: `Polisa OC pojazdu (${pol?.pojazd?.nrRejestracyjny ?? id}) wygasa lub minęła (${endDateStr}). Wypowiedzenie obecnego OC trzeba złożyć najpóźniej dzień przed końcem umowy (art. 28 ustawy o OC).`,
        });
      }
    }
    warnings.push({
      code: "VEHICLE_POLICY_AUTO_RENEWAL_NOTICE",
      recordId: id,
      message: "Pamiętaj: własne OC przedłuża się automatycznie (art. 28), ale OC zbywcy przy zakupie auta używanego NIE przedłuża się automatycznie po końcu umowy (art. 31).",
    });
  }

  return { ok: warnings.length === 0, warnings };
}

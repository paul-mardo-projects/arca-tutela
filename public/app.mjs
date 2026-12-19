import { PADLOCK_DIAL_ITEMS, createPadlockShader } from "./padlock-shader.mjs";

let padlockController = null;

const DEFAULT_RISKS = [
  { id: "zgon", label: "Zgon (śmierć)", defaultCurrency: "PLN", defaultPayout: "jednorazowe", hint: "Wypłata dla bliskich na wypadek śmierci" },
  { id: "uszczerbek", label: "Trwały uszczerbek na zdrowiu", defaultCurrency: "PLN", defaultPayout: "jednorazowe", hint: "Świadczenie po wypadku (np. procent od sumy)" },
  { id: "powazne_zachorowanie", label: "Poważne zachorowanie", defaultCurrency: "PLN", defaultPayout: "jednorazowe", hint: "Np. zawał, udar i inne ciężkie choroby z OWU" },
  { id: "onkologia", label: "Ryzyka onkologiczne (nowotwór)", defaultCurrency: "PLN", defaultPayout: "jednorazowe", hint: "Wsparcie finansowe lub leczenie nowotworu" },
  { id: "leczenie_za_granica", label: "Leczenie za granicą", defaultCurrency: "EUR", defaultPayout: "limit", hint: "Pokrycie kosztów terapii w zagranicznych klinikach" },
  { id: "niezdolnosc_do_pracy", label: "Niezdolność do pracy", defaultCurrency: "PLN", defaultPayout: "jednorazowe", hint: "Ochrona na wypadek trwałej niezdolności do pracy" },
  { id: "utrata_dochodu", label: "Utrata dochodu (B2B / JDG / etat)", defaultCurrency: "PLN", defaultPayout: "miesieczne", hint: "Miesięczna wypłata, gdy choroba lub wypadek odbierze zarobki" },
  { id: "hospitalizacja", label: "Hospitalizacja (pobyt w szpitalu)", defaultCurrency: "PLN", defaultPayout: "dzienne", hint: "Dzienna stawka za pobyt w szpitalu" },
  { id: "operacje", label: "Operacje chirurgiczne", defaultCurrency: "PLN", defaultPayout: "jednorazowe", hint: "Wypłata po przebytym zabiegu operacyjnym" },
];

const DEFAULT_VEHICLE_RISKS = [
  { id: "oc_komunikacyjne", label: "OC posiadacza pojazdu (obowiązkowe)", defaultCurrency: "PLN", defaultPayout: "limit", hint: "Obowiązkowe ubezpieczenie od szkód wyrządzonych innym" },
  { id: "ac_autocasco", label: "AC (Autocasco — kradzież i szkody własne)", defaultCurrency: "PLN", defaultPayout: "jednorazowe", hint: "Wartość pojazdu objęta ochroną (kradzież, stłuczka, żywioły)" },
  { id: "nnw_komunikacyjne", label: "NNW komunikacyjne (kierowca i pasażerowie)", defaultCurrency: "PLN", defaultPayout: "jednorazowe", hint: "Ochrona kierowcy i pasażerów po wypadku" },
  { id: "assistance_pojazd", label: "Assistance (holowanie i auto zastępcze)", defaultCurrency: "PLN", defaultPayout: "limit", hint: "Pomoc na drodze, holowanie w Polsce i za granicą" },
  { id: "szyby_pojazd", label: "Ubezpieczenie szyb", defaultCurrency: "PLN", defaultPayout: "limit", hint: "Naprawa lub wymiana szyby bez utraty zniżek AC" },
  { id: "opony_pojazd", label: "Ubezpieczenie opon", defaultCurrency: "PLN", defaultPayout: "limit", hint: "Pomoc i naprawa uszkodzonego koła w trasie" },
  { id: "gap_pojazd", label: "GAP (ochrona wartości / leasing)", defaultCurrency: "PLN", defaultPayout: "limit", hint: "Dopłata różnicy do wartości z faktury po szkodzie całkowitej lub kradzieży" },
];

const LEGACY_RISK_LABELS = {
  pz: "Poważne zachorowanie",
  lzg: "Leczenie za granicą",
  ndp: "Niezdolność do pracy",
};

const PAYOUT_LABELS = {
  jednorazowe: "Jednorazowo",
  miesieczne: "Miesięcznie",
  dzienne: "Za dzień w szpitalu",
  limit: "Limit kosztów leczenia",
};

const PAYOUT_SUFFIX = {
  jednorazowe: "",
  miesieczne: " / mies.",
  dzienne: " / dzień",
  limit: " (limit)",
};

const FORMA_LABELS = {
  indywidualna: "Polisa indywidualna",
  "grupowa-pracodawca": "Grupowa w pracy",
  "grupowa-otwarta": "Grupa otwarta",
  "grupowa-bank": "Przy kredycie w banku (cesja)",
};

const AUDIT_HUMAN_TITLES = {
  STOP_SAD_OPIEKUNCZY: "Wypłata z polisy dla dziecka wymaga decyzji sądu rodzinnego",
  UFK_MARITAL_PROPERTY: "Polisa inwestycyjna (UFK) może podlegać rozliczeniom majątkowym",
  EX_SPOUSE_OR_DIVORCE_REVIEW: "Sprawdź osoby uposażone po zmianie sytuacji rodzinnej",
  INVALID_JOINT_WILL: "Wspólny testament dwóch osób jest z mocy prawa nieważny",
  MISSING_SUBSTITUTION: "Testament bez osoby zastępczej na wypadek jednoczesnej śmierci",
  MISSING_WILL_LOCATION: "Zapisz, gdzie leży oryginał testamentu",
  ZACHOWEK_MINOR_TWO_THIRDS: "Małoletnie dzieci mają prawo do zachowku (2/3 udziału)",
  GOOGLE_WORKSPACE_NO_SECOND_ADMIN: "Firmowe konto Google nie ma drugiego administratora",
  APPLE_BIRTHDATE_UNVERIFIED: "Sprawdź datę urodzenia na koncie Apple dla opiekuna konta",
  APPLE_KEYCHAIN_NOT_INHERITED: "Opiekun konta Apple nie odziedziczy zapisanych haseł",
  APPLE_HIDE_MY_EMAIL_RISK: "Ukryte adresy e-mail Apple mogą zablokować odzysk innych kont",
  META_PAGE_GROUP_NO_SECOND_ADMIN: "Strony i grupy Facebook/Instagram potrzebują drugiego administratora",
  MICROSOFT_INACTIVITY_2Y: "Nieaktywne konto Microsoft jest usuwane po 2 latach",
  PASSWORD_MANAGER_NO_EMERGENCY_ACCESS: "Menedżer haseł nie ma włączonego dostępu awaryjnego",
  MISSING_2FA_BACKUP_KEY: "Brak potwierdzonego zapasowego klucza lub kodów logowania",
  SELF_HOSTING_NO_COORDINATOR: "Domowy serwer (NAS) nie ma wyznaczonej osoby technicznej",
  CRITICAL_CLOUD_INDIVIDUAL_CARD: "Ważna chmura zdjęć opłacana jest z karty indywidualnej",
  BANK_ART56_TYPE_UNVERIFIED: "Potwierdź w banku dyspozycję na wypadek śmierci (art. 56)",
  TFI_TAX_GROUP_III_WARNING: "Fundusz TFI nie zwalnia partnera bez ślubu z podatku spadkowego",
  OUTSIDE_KIR_VISIBILITY: "Konto zagraniczne lub skrytka nie są widoczne w polskim systemie bankowym",
  CRYPTO_MISSING_VALUATION_OR_HELPER: "Kryptowaluty wymagają orientacyjnej wyceny i zaufanej osoby do pomocy",
  VEHICLE_OC_AUTORENEWAL: "Pamiętaj o automatycznym odnawianiu OC samochodu",
  FIREARMS_OR_HIGH_VALUE_NO_CONTACTS: "Cenny sprzęt lub broń wymagają wyceny i kontaktu do fachowca",
  COMPANY_ART183_KSH_UNCHECKED: "Sprawdź umowę spółki pod kątem dziedziczenia udziałów",
  JDG_NO_BACKUP_MANAGER: "Firma JDG nie ma wpisanego zapasowego zarządcy sukcesyjnego",
  IKP_MINOR_NOT_VERIFIED: "Sprawdź w Internetowym Koncie Pacjenta, czy widać tam dziecko",
  IKP_MEDICAL_CONSENT_MISSING: "Uzupełnij w IKP zgodę na dostęp bliskiej osoby do dokumentacji medycznej",
  PESEL_FREEZE_REMINDER: "Warto zastrzec numer PESEL dorosłych członków rodziny w mObywatel",
  RECEIVABLES_MISSING_PROOF: "Zapisz, gdzie leży umowa lub dowód udzielonej pożyczki",
  VEHICLE_POLICY_NO_OC_END_DATE: "Polisa pojazdu nie ma wpisanej daty końca OC (ryzyko kary UFG)",
  VEHICLE_OC_EXPIRING_SOON: "Zbliża się koniec polisy OC pojazdu — sprawdź termin wypowiedzenia",
  VEHICLE_POLICY_AUTO_RENEWAL_NOTICE: "Zasady automatycznego przedłużania OC przy aucie własnym i kupionym",
};

const POLICY_SECTIONS = [
  {
    id: "zycie",
    title: "Sekcja 1: Życie, rodzina i terminowe",
    subtitle: "Polisy na życie, grupy otwarte oraz polisy przy kredycie",
    categoryIds: ["terminowe", "grupy_otwarte"],
  },
  {
    id: "zdrowie_dochod",
    title: "Sekcja 2: Zdrowie, dochód i osobowe",
    subtitle: "NNW, ochrona dochodu B2B/etat oraz podróże",
    categoryIds: ["osobowe", "podrozne"],
  },
  {
    id: "pojazdy",
    title: "Sekcja 3: Pojazdy i komunikacyjne",
    subtitle: "OC, AC, NNW komunikacyjne, Assistance, Szyby, Opony, GAP",
    categoryIds: ["komunikacyjne"],
  },
  {
    id: "majatek_firma",
    title: "Sekcja 4: Dom, OC prywatne, zwierzęta i firma MŚP",
    subtitle: "Mieszkanie i dom, OC w życiu prywatnym, zwierzęta domowe i majątek firmy",
    categoryIds: ["mieszkaniowe", "oc", "zwierzeta", "msp"],
  },
];

const DEFAULT_PRODUCT_CATEGORIES = [
  { id: "terminowe", label: "Terminowe / na życie", section: "zycie" },
  { id: "grupy_otwarte", label: "Grupy otwarte", section: "zycie" },
  { id: "osobowe", label: "Osobowe (NNW i dochód)", section: "zdrowie_dochod" },
  { id: "podrozne", label: "Podróżne", section: "zdrowie_dochod" },
  { id: "komunikacyjne", label: "Komunikacyjne (OC / AC)", section: "pojazdy" },
  { id: "mieszkaniowe", label: "Mieszkaniowe (dom i mieszkanie)", section: "majatek_firma" },
  { id: "oc", label: "OC w życiu prywatnym i zawodowe", section: "majatek_firma" },
  { id: "zwierzeta", label: "Ubezpieczenia zwierząt", section: "majatek_firma" },
  { id: "msp", label: "Firma MŚP i flota", section: "majatek_firma" },
];

const state = {
  sessionToken: null,
  demoMode: false,
  b9Unlocked: false,
  vaultRevision: 1,
  mode: "prepare",
  activeTab: "policies",
  taxonomy: null,
  entities: null,
  lastRecoveryKeyHex: null,
  expandedPolicyId: null,
  showNewPolicyForm: false,
  draftRisks: [],
  pendingAttachment: null,
  showPadlockHub: false,
  selectedDialDigit: "1",
  pendingDialTarget: null,
};

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "className") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k === "value") node.value = String(v ?? "");
    else if (k === "selected") node.selected = Boolean(v);
    else if (k === "hidden") node.classList.toggle("hidden", Boolean(v));
    else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v !== null && v !== undefined) {
      node.setAttribute(k, String(v));
    }
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function getRiskCatalog() {
  return Array.isArray(state.taxonomy?.riskTypes) && state.taxonomy.riskTypes.length
    ? state.taxonomy.riskTypes
    : DEFAULT_RISKS;
}

function getVehicleRiskCatalog() {
  return Array.isArray(state.taxonomy?.vehicleRiskTypes) && state.taxonomy.vehicleRiskTypes.length
    ? state.taxonomy.vehicleRiskTypes
    : DEFAULT_VEHICLE_RISKS;
}

function isVehiclePolicyType(typProduktu) {
  return typProduktu === "komunikacyjne";
}

function getRiskCatalogForPolicyType(typProduktu) {
  return isVehiclePolicyType(typProduktu) ? getVehicleRiskCatalog() : getRiskCatalog();
}

function findRiskDef(riskId) {
  return [...getRiskCatalog(), ...getVehicleRiskCatalog()].find((r) => r.id === riskId) ?? null;
}

function getRiskLabel(riskId) {
  const found = findRiskDef(riskId);
  if (found) return found.label;
  return LEGACY_RISK_LABELS[riskId] ?? riskId;
}

function getProductLabel(prodId) {
  const prod = state.taxonomy?.products?.find((p) => p.id === prodId);
  return prod?.label ?? prodId;
}

function getProductCategories() {
  return Array.isArray(state.taxonomy?.productCategories) && state.taxonomy.productCategories.length
    ? state.taxonomy.productCategories
    : DEFAULT_PRODUCT_CATEGORIES;
}

function getProductCategoryLabel(catId) {
  const cat = getProductCategories().find((c) => c.id === catId);
  return cat?.label ?? catId;
}

function resolvePolicySectionId(policy) {
  const prod = state.taxonomy?.products?.find((p) => p.id === policy.typProduktu);
  const catId = policy.kategoriaProduktu ?? prod?.productCategory;
  if (catId) {
    const found = POLICY_SECTIONS.find((sec) => sec.categoryIds.includes(catId));
    if (found) return found.id;
  }
  if (isVehiclePolicyType(policy.typProduktu) || policy.pojazd) return "pojazdy";
  if (policy.grupa === "majatek_firma") return "majatek_firma";
  if (policy.grupa === "zdrowie_dochod" || ["utrata-dochodu", "osobowe", "podrozne"].includes(policy.typProduktu)) {
    return "zdrowie_dochod";
  }
  return "zycie";
}

function formatMoney(amount, currency = "PLN") {
  const n = Number(amount ?? 0);
  const formatted = Math.round(n).toLocaleString("pl-PL");
  return currency === "PLN" ? `${formatted} zł` : `${formatted} ${currency}`;
}

function formatRiskValue(item) {
  const base = formatMoney(item.suma, item.waluta ?? "PLN");
  const suffix = PAYOUT_SUFFIX[item.swiadczenie ?? "jednorazowe"] ?? "";
  return `${base}${suffix}`;
}

function setBanner(text, variant = "info") {
  const banner = $("status-banner");
  banner.textContent = text;
  banner.className = ["alert", "no-print", variant].filter(Boolean).join(" ");
}

async function api(path, { method = "GET", body = undefined, requireAuth = false } = {}) {
  const headers = {};
  if (requireAuth) {
    if (!state.sessionToken) throw new Error("Najpierw otwórz swój sejf lub kliknij „Zobacz przykład”.");
    headers["X-ArcaTutela-Token"] = state.sessionToken;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message ?? `Wystąpił problem (kod ${res.status}).`);
  }
  return data;
}

function downloadBlob(filename, bytesOrText, mimeType) {
  const blob =
    bytesOrText instanceof Uint8Array
      ? new Blob([bytesOrText], { type: mimeType })
      : new Blob([String(bytesOrText)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = el("a", { href: url, download: filename });
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function base64ToUint8Array(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes) {
  let bin = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

function switchSubTab(tabName) {
  state.activeTab = tabName;
  for (const btn of document.querySelectorAll(".subnav button[data-tab]")) {
    btn.classList.toggle("active-subtab", btn.dataset.tab === tabName);
  }
  for (const panelId of ["policies", "loans", "other", "alerts", "calculator", "backup"]) {
    const panel = $(`tab-${panelId}`);
    if (panel) panel.classList.toggle("hidden", panelId !== tabName);
  }
}

function updatePadlockSelectionCaption(item, customNote = null) {
  const box = $("padlock-selection");
  if (!box || !item) return;
  clearNode(box);
  const badge = el("span", {
    className: item.action === "soon" ? "badge warn" : "badge ok",
    text: item.digit,
  });
  const title = el("strong", { text: item.label });
  const desc = el("span", {
    className: "small-hint",
    text: customNote || item.hint,
  });
  box.appendChild(badge);
  box.appendChild(title);
  box.appendChild(desc);
}

function selectPadlockItem(item, { activate = true } = {}) {
  const idx = PADLOCK_DIAL_ITEMS.findIndex((entry) => entry.digit === item.digit);
  if (idx < 0) return;
  state.selectedDialDigit = item.digit;
  for (const btn of document.querySelectorAll("#padlock-dial .dial-btn")) {
    const selected = btn.dataset.digit === item.digit;
    btn.classList.toggle("is-selected", selected);
    btn.setAttribute("aria-pressed", selected ? "true" : "false");
  }
  padlockController?.setDigitIndex(idx);

  if (!activate) {
    updatePadlockSelectionCaption(item);
    return;
  }

  if (item.action === "soon") {
    updatePadlockSelectionCaption(item);
    setBanner("Nowe funkcjonalności wkrótce — pracujemy nad kolejnymi modułami sejfu.", "info");
    return;
  }

  if (item.action === "demo") {
    state.showPadlockHub = false;
    handleRunDemo();
    return;
  }

  if (state.sessionToken) {
    state.showPadlockHub = false;
    state.mode = item.mode || "prepare";
    if (item.tab) state.activeTab = item.tab;
    updateViewVisibility();
    if (state.mode === "crisis") loadCrisisTimeline();
    return;
  }

  state.pendingDialTarget = { mode: item.mode || "prepare", tab: item.tab || null, label: item.label };
  updatePadlockSelectionCaption(
    item,
    `${item.hint} — wpisz hasło poniżej, aby przejść bezpośrednio do tej sekcji.`,
  );
  $("unlock-pass")?.focus?.();
}

function renderPadlockDial() {
  const dial = $("padlock-dial");
  if (!dial) return;
  clearNode(dial);
  const total = PADLOCK_DIAL_ITEMS.length;
  const radiusX = 43.5;
  const radiusY = 43.5;

  PADLOCK_DIAL_ITEMS.forEach((item, index) => {
    const angle = -Math.PI / 2 + (index / total) * Math.PI * 2;
    const xPct = (50 + Math.cos(angle) * radiusX).toFixed(2);
    const yPct = (50 + Math.sin(angle) * radiusY).toFixed(2);
    const btn = el("button", {
      type: "button",
      className: `dial-btn${item.action === "soon" ? " is-soon" : ""}${state.selectedDialDigit === item.digit ? " is-selected" : ""}`,
      title: `${item.digit}. ${item.label}`,
      text: item.digit,
    });
    btn.dataset.digit = item.digit;
    btn.style.left = `${xPct}%`;
    btn.style.top = `${yPct}%`;
    btn.setAttribute("aria-label", `${item.digit}: ${item.label}`);
    btn.setAttribute("aria-pressed", state.selectedDialDigit === item.digit ? "true" : "false");
    btn.addEventListener("click", () => selectPadlockItem(item, { activate: true }));
    btn.addEventListener("mouseenter", () => {
      padlockController?.setDigitIndex(index);
      updatePadlockSelectionCaption(item);
    });
    btn.addEventListener("focus", () => {
      padlockController?.setDigitIndex(index);
      updatePadlockSelectionCaption(item);
    });
    dial.appendChild(btn);
  });

  const activeItem = PADLOCK_DIAL_ITEMS.find((entry) => entry.digit === state.selectedDialDigit) || PADLOCK_DIAL_ITEMS[0];
  updatePadlockSelectionCaption(activeItem);
}

function updateViewVisibility() {
  const unlocked = Boolean(state.sessionToken);
  const showHub = !unlocked || state.showPadlockHub;
  $("auth-panel").classList.toggle("hidden", !showHub);
  $("unlock-card")?.classList.toggle("hidden", unlocked);
  $("auth-secondary-row")?.classList.toggle("hidden", unlocked);
  $("padlock-unlocked-bar")?.classList.toggle("hidden", !unlocked);
  $("btn-lock").classList.toggle("hidden", !unlocked);
  $("prepare-view").classList.toggle("hidden", !unlocked || state.showPadlockHub || state.mode !== "prepare");
  $("crisis-view").classList.toggle("hidden", !unlocked || state.showPadlockHub || state.mode !== "crisis");
  $("btn-mode-prepare").classList.toggle("active-tab", state.mode === "prepare");
  $("btn-mode-crisis").classList.toggle("active-tab", state.mode === "crisis");
  padlockController?.setUnlocked(unlocked);
  padlockController?.setActive(showHub);

  if (unlocked) {
    const modeLabel = state.demoMode
      ? "Tryb podglądu (przykładowe dane)"
      : state.b9Unlocked
        ? "Twój sejf (z danymi medycznymi)"
        : "Twój sejf (podstawowy)";
    $("vault-mode-badge").textContent = modeLabel;
    $("vault-rev-badge").textContent = `Wersja zapisu: ${state.vaultRevision}`;
    switchSubTab(state.activeTab);
  }
}

function populateTaxonomySelect() {
  const katSelect = $("pol-kategoria");
  if (katSelect) {
    clearNode(katSelect);
    for (const cat of getProductCategories()) {
      katSelect.appendChild(el("option", { value: cat.id, text: `${cat.label} [${cat.id}]` }));
    }
  }
  const select = $("pol-type");
  clearNode(select);
  if (!state.taxonomy) return;
  for (const cat of getProductCategories()) {
    const items = state.taxonomy.products.filter((p) => p.productCategory === cat.id);
    if (items.length === 0) continue;
    const optGroup = el("optgroup", { label: cat.label });
    for (const prod of items) {
      optGroup.appendChild(el("option", { value: prod.id, text: prod.label }));
    }
    select.appendChild(optGroup);
  }
  const uncategorized = state.taxonomy.products.filter(
    (p) => !getProductCategories().some((c) => c.id === p.productCategory),
  );
  if (uncategorized.length) {
    const extraGroup = el("optgroup", { label: "Pozostałe produkty" });
    for (const prod of uncategorized) {
      extraGroup.appendChild(el("option", { value: prod.id, text: prod.label }));
    }
    select.appendChild(extraGroup);
  }
  syncPolicyDefaultsFromProduct();
}

function syncProductFromCategory() {
  const katId = $("pol-kategoria")?.value;
  if (!katId || !state.taxonomy?.products) return;
  const currentProd = state.taxonomy.products.find((p) => p.id === $("pol-type").value);
  if (currentProd?.productCategory === katId) return;
  const firstMatch = state.taxonomy.products.find((p) => p.productCategory === katId);
  if (firstMatch) {
    $("pol-type").value = firstMatch.id;
    syncPolicyDefaultsFromProduct();
  }
}

function syncPolicyDefaultsFromProduct() {
  const prodId = $("pol-type").value;
  const prod = state.taxonomy?.products?.find((p) => p.id === prodId);
  if (prod?.productCategory && $("pol-kategoria")) {
    $("pol-kategoria").value = prod.productCategory;
  }
  if (prod?.defaultScope) {
    $("pol-forma").value = prod.defaultScope;
  }
  toggleBankCessionBox();
  toggleVehiclePolicyBox();
  renderNewPolicyQuickRisks();
  resetDraftRisks();
}

function toggleBankCessionBox() {
  const isBank = $("pol-forma").value === "grupowa-bank";
  $("bank-cession-box").classList.toggle("hidden", !isBank);
}

function toggleVehiclePolicyBox() {
  const isVeh = isVehiclePolicyType($("pol-type").value);
  $("vehicle-policy-box").classList.toggle("hidden", !isVeh);
}

function resetDraftRisks() {
  if (isVehiclePolicyType($("pol-type").value)) {
    state.draftRisks = [
      { ryzyko: "oc_komunikacyjne", suma: 29876400, waluta: "PLN", swiadczenie: "limit", uwagi: "Ustawowe sumy gwarancyjne OC" },
      { ryzyko: "ac_autocasco", suma: 60000, waluta: "PLN", swiadczenie: "jednorazowe", uwagi: "" },
    ];
  } else {
    state.draftRisks = [{ ryzyko: "zgon", suma: 500000, waluta: "PLN", swiadczenie: "jednorazowe", uwagi: "" }];
  }
  renderDraftRisks();
}

function renderNewPolicyQuickRisks() {
  const bar = $("new-policy-quick-risks");
  clearNode(bar);
  for (const r of getRiskCatalogForPolicyType($("pol-type").value)) {
    bar.appendChild(
      el("button", {
        type: "button",
        className: "chip-btn",
        text: `+ ${r.label}`,
        title: r.hint ?? "",
        onClick: () => {
          state.draftRisks.push({
            ryzyko: r.id,
            suma: r.id === "oc_komunikacyjne"
              ? 29876400
              : r.defaultPayout === "dzienne"
                ? 250
                : r.defaultPayout === "miesieczne"
                  ? 6000
                  : r.id === "szyby_pojazd" || r.id === "opony_pojazd" || r.id === "assistance_pojazd"
                    ? 5000
                    : 100000,
            waluta: r.defaultCurrency ?? "PLN",
            swiadczenie: r.defaultPayout ?? "jednorazowe",
            uwagi: "",
          });
          renderDraftRisks();
        },
      }),
    );
  }
}

function renderDraftRisks() {
  const box = $("new-policy-risks-list");
  clearNode(box);
  const catalog = getRiskCatalogForPolicyType($("pol-type").value);

  if (state.draftRisks.length === 0) {
    box.appendChild(el("p", { className: "small-hint", text: "Brak ryzyk na liście. Kliknij przycisk powyżej lub „+ Dodaj kolejny wiersz ryzyka”." }));
    return;
  }

  state.draftRisks.forEach((risk, idx) => {
    const riskSelect = el(
      "select",
      {
        "aria-label": "Rodzaj ryzyka",
        onChange: (e) => {
          risk.ryzyko = e.target.value;
          const def = findRiskDef(risk.ryzyko);
          if (def) {
            risk.waluta = def.defaultCurrency ?? "PLN";
            risk.swiadczenie = def.defaultPayout ?? "jednorazowe";
            renderDraftRisks();
          }
        },
      },
      catalog.map((c) => el("option", { value: c.id, text: c.label, selected: c.id === risk.ryzyko })),
    );

    const sumInput = el("input", {
      type: "number",
      min: "0",
      value: String(risk.suma ?? 0),
      "aria-label": "Kwota ochrony",
      onInput: (e) => {
        risk.suma = Number(e.target.value || 0);
      },
    });

    const curSelect = el(
      "select",
      {
        "aria-label": "Waluta",
        onChange: (e) => {
          risk.waluta = e.target.value;
        },
      },
      ["PLN", "EUR", "USD"].map((cur) => el("option", { value: cur, text: cur, selected: cur === (risk.waluta ?? "PLN") })),
    );

    const payoutSelect = el(
      "select",
      {
        "aria-label": "Sposób wypłaty",
        onChange: (e) => {
          risk.swiadczenie = e.target.value;
        },
      },
      Object.entries(PAYOUT_LABELS).map(([k, label]) =>
        el("option", { value: k, text: label, selected: k === (risk.swiadczenie ?? "jednorazowe") }),
      ),
    );

    const noteInput = el("input", {
      type: "text",
      value: risk.uwagi ?? "",
      placeholder: "np. karencja 90 dni",
      "aria-label": "Krótka uwaga",
      onInput: (e) => {
        risk.uwagi = e.target.value;
      },
    });

    const removeBtn = el("button", {
      type: "button",
      className: "danger-outline",
      text: "Usuń",
      disabled: state.draftRisks.length === 1 ? "disabled" : null,
      onClick: () => {
        if (state.draftRisks.length <= 1) return;
        state.draftRisks.splice(idx, 1);
        renderDraftRisks();
      },
    });

    box.appendChild(
      el("div", { className: "risk-row" }, [
        el("label", {}, [document.createTextNode("Co chroni"), riskSelect]),
        el("label", {}, [document.createTextNode("Kwota"), sumInput]),
        el("label", {}, [document.createTextNode("Waluta"), curSelect]),
        el("label", {}, [document.createTextNode("Jak wypłacane"), payoutSelect]),
        el("label", {}, [document.createTextNode("Uwaga (opcjonalnie)"), noteInput]),
        removeBtn,
      ]),
    );
  });
}

function renderSummaryTiles(entities) {
  const container = $("vault-summary-tiles");
  clearNode(container);
  const policies = entities.Polisa ?? [];
  const activePolicies = policies.filter((p) => p.status === "aktywna");

  const totalDeathSum = activePolicies.reduce((sum, p) => {
    const scope = Array.isArray(p.zakres) ? p.zakres : [];
    return sum + scope.filter((z) => z.ryzyko === "zgon").reduce((acc, z) => acc + Number(z.suma ?? 0), 0);
  }, 0);

  const personalRiskIds = new Set(getRiskCatalog().map((r) => r.id));
  const uniquePersonalRiskSet = new Set();
  for (const p of activePolicies) {
    for (const z of Array.isArray(p.zakres) ? p.zakres : []) {
      if (personalRiskIds.has(z.ryzyko)) uniquePersonalRiskSet.add(z.ryzyko);
    }
  }

  const vehiclePoliciesCount = activePolicies.filter((p) => isVehiclePolicyType(p.typProduktu) || Boolean(p.pojazd)).length;

  const tiles = [
    ["Aktywne polisy", String(activePolicies.length)],
    ["Suma na wypadek śmierci (zgon)", formatMoney(totalDeathSum, "PLN")],
    ["Polisy pojazdów (OC / AC)", String(vehiclePoliciesCount)],
    ["Chronione ryzyka osobowe", `${uniquePersonalRiskSet.size} z ${getRiskCatalog().length}`],
  ];
  for (const [label, val] of tiles) {
    container.appendChild(el("div", { className: "tile" }, [el("dt", { text: label }), el("dd", { text: val })]));
  }
}

async function updateExistingPolicyZakres(policy, nextZakres, successMessage) {
  if (state.demoMode) {
    setBanner("W trybie podglądu nie zapisujemy zmian. Kliknij „Zamknij sejf” i załóż swój sejf.", "warn");
    return;
  }
  try {
    const cleanPolicy = { ...policy, zakres: nextZakres };
    const saved = await api("/api/vault/records", {
      method: "POST",
      requireAuth: true,
      body: { entityType: "Polisa", record: cleanPolicy },
    });
    state.vaultRevision = saved.vaultRevision;
    state.expandedPolicyId = policy.id;
    setBanner(successMessage, "info");
    await refreshVaultState();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

function renderPendingAttachmentInfo() {
  const box = $("attached-pdf-info");
  if (!box) return;
  clearNode(box);
  if (!state.pendingAttachment) {
    box.classList.add("hidden");
    return;
  }
  const att = state.pendingAttachment;
  box.classList.remove("hidden");
  box.appendChild(
    el("div", { className: "actions-row", style: "margin-top:0; justify-content:space-between;" }, [
      el("span", {
        text: `Plik do zapisania razem z polisą: ${att.filename} (${Math.max(1, Math.round((att.sizeBytes ?? 0) / 1024))} KB)`,
      }),
      el("button", {
        type: "button",
        className: "secondary",
        text: "Odepnij plik",
        onClick: () => {
          state.pendingAttachment = null;
          if ($("ocr-pdf-file")) $("ocr-pdf-file").value = "";
          renderPendingAttachmentInfo();
        },
      }),
    ]),
  );
}

async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return uint8ArrayToBase64(bytes);
}

async function handleDownloadAttachment(att) {
  try {
    const res = await fetch("/api/vault/attachments/download", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-ArcaTutela-Token": state.sessionToken ?? "",
      },
      body: JSON.stringify({ attachmentId: att.id }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message ?? `Nie udało się pobrać pliku (kod ${res.status}).`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    downloadBlob(att.filename ?? "polisa.pdf", bytes, att.mimeType ?? "application/pdf");
    setBanner(`Pobrano dokument „${att.filename ?? "polisa.pdf"}”.`, "info");
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleAttachFileToExistingPolicy(policy, file) {
  if (state.demoMode) {
    setBanner("W trybie podglądu nie zapisujemy nowych załączników.", "warn");
    return;
  }
  if (!file) {
    setBanner("Wybierz najpierw plik PDF, PNG lub JPG z dysku.", "warn");
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    setBanner("Plik przekracza limit 10 MiB.", "stop");
    return;
  }
  try {
    const fileBase64 = await fileToBase64(file);
    const savedAtt = await api("/api/vault/attachments", {
      method: "POST",
      requireAuth: true,
      body: {
        filename: file.name,
        mimeType: file.type || undefined,
        fileBase64,
      },
    });
    const nextAttachments = [
      ...(Array.isArray(policy.zalaczniki) ? policy.zalaczniki : []),
      {
        id: savedAtt.id,
        filename: savedAtt.filename,
        mimeType: savedAtt.mimeType,
        sizeBytes: savedAtt.sizeBytes,
        sha256: savedAtt.sha256,
        uploadedAt: savedAtt.uploadedAt,
      },
    ];
    const saved = await api("/api/vault/records", {
      method: "POST",
      requireAuth: true,
      body: {
        entityType: "Polisa",
        record: { ...policy, zalaczniki: nextAttachments },
      },
    });
    state.vaultRevision = saved.vaultRevision;
    state.expandedPolicyId = policy.id;
    setBanner(`Zaszyfrowano i przypięto plik „${savedAtt.filename}” do polisy.`, "info");
    await refreshVaultState();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

function applyOcrProposalToForm(proposal) {
  if (!proposal) return;
  state.showNewPolicyForm = true;
  $("new-policy-panel").classList.remove("hidden");

  const hasProductOption =
    proposal.typProduktu &&
    Array.from($("pol-type").options).some((opt) => opt.value === proposal.typProduktu);
  if (hasProductOption) {
    $("pol-type").value = proposal.typProduktu;
    syncPolicyDefaultsFromProduct();
  } else if (proposal.kategoriaProduktu) {
    $("pol-kategoria").value = proposal.kategoriaProduktu;
    syncProductFromCategory();
  }
  if (proposal.kategoriaProduktu) {
    $("pol-kategoria").value = proposal.kategoriaProduktu;
  }
  if (proposal.forma) {
    $("pol-forma").value = proposal.forma;
    toggleBankCessionBox();
  }
  if (proposal.ubezpieczycielNazwa) $("pol-tu").value = proposal.ubezpieczycielNazwa;
  if (proposal.numerPolisy) $("pol-nr").value = proposal.numerPolisy;
  if (proposal.owuVersionDate) $("pol-date").value = proposal.owuVersionDate;
  if ($("pol-start")) $("pol-start").value = proposal.okres?.poczatek ?? "";
  if ($("pol-end")) $("pol-end").value = proposal.okres?.koniec ?? "";
  if ($("pol-premium")) {
    $("pol-premium").value = proposal.skladka?.kwota ? String(proposal.skladka.kwota) : "";
  }
  if (proposal.pojazd) {
    $("pol-veh-model").value = proposal.pojazd.markaModel ?? "";
    $("pol-veh-plate").value = proposal.pojazd.nrRejestracyjny ?? "";
    $("pol-veh-year").value = proposal.pojazd.rokProdukcji ? String(proposal.pojazd.rokProdukcji) : "";
    $("pol-veh-vin").value = proposal.pojazd.vin ?? "";
    $("pol-veh-oc-end").value = proposal.pojazd.dataKoncaOc ?? "";
    $("pol-veh-insp").value = proposal.pojazd.dataPrzegladu ?? "";
    $("pol-veh-leasing").value = proposal.pojazd.leasingLubCesja ?? "";
  }
  if (Array.isArray(proposal.zakres) && proposal.zakres.length > 0) {
    state.draftRisks = proposal.zakres.map((r) => ({ ...r }));
    renderDraftRisks();
  }
}

function svgToDataImg(svgString, altText, size = 148) {
  const b64 = uint8ArrayToBase64(new TextEncoder().encode(String(svgString)));
  return el("img", { src: `data:image/svg+xml;base64,${b64}`, alt: altText, width: String(size), height: String(size) });
}

async function handleRunOcr() {
  const input = $("ocr-pdf-file");
  const file = input?.files?.[0];
  if (!file) {
    setBanner("Wybierz plik PDF, PNG lub JPG z polisy ubezpieczyciela.", "warn");
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    setBanner("Wybrany plik przekracza limit 10 MiB.", "stop");
    return;
  }
  try {
    const fileBase64 = state.editedPhotoBase64 ?? (await fileToBase64(file));
    const pwInput = $("ocr-pdf-password");
    const password = pwInput?.value ?? "";
    let res;
    try {
      res = await api("/api/vault/ocr-pdf", {
        method: "POST",
        requireAuth: true,
        body: {
          filename: file.name,
          mimeType: state.editedPhotoMime ?? (file.type || undefined),
          fileBase64,
          ...(password ? { password } : {}),
        },
      });
    } finally {
      if (pwInput) pwInput.value = "";
      state.editedPhotoBase64 = null;
      state.editedPhotoMime = null;
    }
    state.pendingAttachment = {
      filename: res.filename ?? file.name,
      mimeType: res.mimeType,
      fileBase64,
      sizeBytes: res.sizeBytes ?? file.size,
      sha256: res.sha256,
    };
    renderPendingAttachmentInfo();
    applyOcrProposalToForm(res.proposal);

    const fb = $("ocr-feedback");
    clearNode(fb);
    fb.classList.remove("hidden");
    fb.appendChild(
      el("div", { className: "actions-row", style: "margin-top:0; margin-bottom:.4rem;" }, [
        el("span", { className: "badge ok", text: `Tokeny AI: ${res.aiTokensUsed ?? 0}` }),
        el("span", { className: "badge", text: `Silnik: ${res.engineUsed ?? "lokalny"}` }),
        el("span", { className: "badge", text: `Profil: ${res.profileId ?? "ogólny"}` }),
        el("span", { className: "badge", text: `Pewność: ${res.confidence ?? "srednia"}` }),
      ]),
    );
    const OCR_LABELS = {
      CONTENT_INSTRUCTION_WARNING: "W treści dokumentu wykryto fragment przypominający ukrytą instrukcję — sprawdź ręcznie wszystkie kwoty i nazwy.",
      SCAN_NO_LOCAL_OCR: "Ten plik jest skanem/obrazem bez warstwy tekstu, a system nie ma lokalnego programu tesseract. Plik został podpięty — uzupełnij pola ręcznie.",
      SCAN_NO_TEXT_LAYER: "Dokument nie zawiera warstwy tekstu możliwej do odczytu bez AI",
      INSURER_NOT_FOUND: "nazwa ubezpieczyciela",
      POLICY_NUMBER_NOT_FOUND: "numer polisy",
      SUMS_NOT_FOUND: "kwoty ubezpieczenia",
      DATES_NOT_FOUND: "daty początku/końca ochrony",
    };
    if (Array.isArray(res.warnings) && res.warnings.length) {
      for (const w of res.warnings) {
        fb.appendChild(el("p", { className: "small-hint", style: "color:#8a1d1d;", text: `Uwaga: ${OCR_LABELS[w] ?? w}` }));
      }
    }
    if (Array.isArray(res.evidence) && res.evidence.length) {
      fb.appendChild(el("strong", { text: "Rozpoznane pola z dokumentu:" }));
      fb.appendChild(
        el(
          "ul",
          { className: "list" },
          res.evidence.map((ev) => el("li", { text: `${ev.field}: ${ev.snippet}` })),
        ),
      );
    }
    if (Array.isArray(res.gaps) && res.gaps.length) {
      const gapText = res.gaps.map((g) => OCR_LABELS[g] ?? g).join("; ");
      fb.appendChild(
        el("p", {
          className: "small-hint",
          text: `Do sprawdzenia lub uzupełnienia ręcznie: ${gapText}`,
        }),
      );
    }
    setBanner("Lokalny OCR zakończony (0 tokenów AI). Sprawdź uzupełnione pola poniżej i kliknij „Zapisz polisę”.", "info");
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

function openRenewModal(policy) {
  if (state.demoMode) {
    setBanner("W trybie podglądu nie zapisujemy odnowień. Załóż swój sejf, aby zapisać zmiany.", "warn");
    return;
  }
  state.renewTargetPolicy = policy;
  const today = new Date().toISOString().slice(0, 10);
  const nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  $("renew-policy-label").textContent = `Odnowienie: ${policy.ubezpieczycielNazwa ?? "polisa"} (${getProductLabel(policy.typProduktu)}). Poprzednia wersja zostanie zachowana w historii.`;
  $("renew-start").value = policy.okres?.koniec ?? today;
  $("renew-end").value = nextYear;
  $("renew-premium").value = policy.skladka?.kwota ?? "";
  $("renew-owu-date").value = today;
  $("renew-owu-symbol").value = policy.owuSymbol ?? "";
  const dlg = $("renew-policy-dialog");
  if (dlg?.showModal) dlg.showModal();
  else dlg?.classList.remove("hidden");
}

async function handleConfirmRenew(event) {
  event.preventDefault();
  const policy = state.renewTargetPolicy;
  if (!policy) return;
  try {
    const start = $("renew-start").value;
    const end = $("renew-end").value;
    const premVal = Number($("renew-premium").value);
    const owuDate = $("renew-owu-date").value || start;
    const owuSymbol = $("renew-owu-symbol").value.trim();
    const res = await api("/api/vault/policies/renew", {
      method: "POST",
      requireAuth: true,
      body: {
        previousPolicyId: policy.id,
        newPolicyPatch: {
          owuVersionDate: owuDate,
          ...(owuSymbol ? { owuSymbol } : {}),
          newPolicyStartDate: start,
          oldPolicyEndDate: policy.okres?.koniec ?? start,
          okres: { poczatek: start, koniec: end },
          ...(Number.isFinite(premVal) && premVal > 0 ? { skladka: { kwota: premVal, czestotliwosc: policy.skladka?.czestotliwosc ?? "R" } } : {}),
        },
      },
    });
    $("renew-policy-dialog")?.close?.();
    state.renewTargetPolicy = null;
    state.vaultRevision = res.vaultRevision;
    state.expandedPolicyId = res.newPolicy.id;
    setBanner("Polisa została przedłużona — stara wersja została zapisana w osi historii.");
    await refreshVaultState();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

function handleRenewPolicy(policy) {
  openRenewModal(policy);
}

function renderPolicyDetailsDrawer(policy) {
  const isArchived = Boolean(policy.renewedByPolicyId) || policy.status === "zastapiona";
  const currentScope = Array.isArray(policy.zakres) ? policy.zakres : [];
  const drawer = el("div", { className: "policy-details" });

  drawer.appendChild(el("h3", { text: "Szczegóły polisy i wpisane ryzyka" }));
  if (policy.previousPolicyId || policy.renewedByPolicyId) {
    const chainRow = el("div", { className: "actions-row", style: "margin-top:0; margin-bottom:.5rem;" });
    if (policy.previousPolicyId) {
      chainRow.appendChild(el("button", { type: "button", className: "secondary", text: "← Poprzednia wersja polisy", onClick: () => { state.expandedPolicyId = policy.previousPolicyId; renderPoliciesList(state.entities ?? {}); } }));
    }
    if (policy.renewedByPolicyId) {
      chainRow.appendChild(el("button", { type: "button", className: "secondary", text: "Nowsza wersja polisy →", onClick: () => { state.expandedPolicyId = policy.renewedByPolicyId; renderPoliciesList(state.entities ?? {}); } }));
    }
    drawer.appendChild(chainRow);
  }
  if (policy.owuVersionDate || policy.owuSymbol) {
    drawer.appendChild(
      el("p", {
        className: "small-hint",
        text: `Warunki OWU: ${policy.owuSymbol ?? "brak symbolu"} | Data: ${policy.owuVersionDate ?? "brak"}`,
      }),
    );
  }

  if (policy.pojazd) {
    const v = policy.pojazd;
    const vehParts = [
      v.markaModel ? `Pojazd: ${v.markaModel}` : null,
      v.nrRejestracyjny ? `Nr rej.: ${v.nrRejestracyjny}` : null,
      v.rokProdukcji ? `Rocznik: ${v.rokProdukcji}` : null,
      v.vin ? `VIN: ${v.vin}` : null,
      v.dataKoncaOc ? `Koniec OC: ${v.dataKoncaOc}` : null,
      v.dataPrzegladu ? `Przegląd: ${v.dataPrzegladu}` : null,
      v.leasingLubCesja ? `Leasing/cesja: ${v.leasingLubCesja}` : null,
    ].filter(Boolean);
    if (vehParts.length) {
      drawer.appendChild(
        el("div", { className: "alert info" }, [
          el("strong", { text: "Dane ubezpieczonego pojazdu:" }),
          el("p", { text: vehParts.join(" | ") }),
        ]),
      );
    }
  }

  if (policy.forma === "grupowa-bank" && policy.cesja) {
    drawer.appendChild(
      el("div", { className: "alert warn" }, [
        el("strong", { text: "Podział przy kredycie bankowym (cesja):" }),
        el("p", {
          text: `Do banku na kredyt: ${formatMoney(policy.cesja.sumaSplacajacaKredyt)} | Dla rodziny: ${formatMoney(policy.cesja.sumaDlaRodziny)}`,
        }),
      ]),
    );
  }

  const attachments = Array.isArray(policy.zalaczniki) ? policy.zalaczniki : [];
  const pdfSection = el("div", { className: "alert info" }, [
    el("strong", { text: "Dokument PDF / skan tej polisy (zaszyfrowany):" }),
  ]);
  if (attachments.length === 0) {
    pdfSection.appendChild(el("p", { className: "small-hint", text: "Brak przypiętego pliku PDF do tej polisy." }));
  } else {
    pdfSection.appendChild(
      el(
        "div",
        { className: "actions-row" },
        attachments.map((att) =>
          el("button", {
            type: "button",
            className: "secondary",
            text: `Pobierz PDF polisy (${att.filename ?? "polisa.pdf"})`,
            onClick: () => handleDownloadAttachment(att),
          }),
        ),
      ),
    );
  }
  if (!state.demoMode && !isArchived) {
    const inlineInput = el("input", {
      type: "file",
      accept: ".pdf,application/pdf,image/png,image/jpeg",
      "aria-label": "Wybierz plik PDF do przypięcia do polisy",
    });
    pdfSection.appendChild(
      el("div", { className: "actions-row" }, [
        inlineInput,
        el("button", {
          type: "button",
          className: "secondary",
          text: "+ Dołącz PDF do tej polisy",
          onClick: () => handleAttachFileToExistingPolicy(policy, inlineInput.files?.[0]),
        }),
      ]),
    );
  }
  drawer.appendChild(pdfSection);

  if (currentScope.length === 0) {
    drawer.appendChild(el("p", { className: "small-hint", text: "Ta polisa nie ma jeszcze rozpisanych ryzyk. Dodaj je poniżej." }));
  } else {
    for (let idx = 0; idx < currentScope.length; idx += 1) {
      const r = currentScope[idx];
      const left = el("div", {}, [
        el("strong", { text: getRiskLabel(r.ryzyko) }),
        el("span", { text: ` — ${formatRiskValue(r)}` }),
        el("span", { className: "small-hint", text: ` (${PAYOUT_LABELS[r.swiadczenie ?? "jednorazowe"] ?? "Jednorazowo"})` }),
        r.uwagi ? el("div", { className: "small-hint", text: `Uwaga: ${r.uwagi}` }) : null,
      ]);
      const actions = [];
      if (!state.demoMode && !isArchived) {
        actions.push(
          el("button", {
            type: "button",
            className: "danger-outline",
            text: "Usuń",
            onClick: () => {
              const nextScope = currentScope.filter((_, i) => i !== idx);
              updateExistingPolicyZakres(policy, nextScope, `Usunięto ryzyko „${getRiskLabel(r.ryzyko)}” z polisy.`);
            },
          }),
        );
      }
      drawer.appendChild(el("div", { className: "risk-saved-row" }, [left, ...actions]));
    }
  }

  if (!isArchived && !state.demoMode) {
    const catalog = getRiskCatalogForPolicyType(policy.typProduktu);
    const defaultRisk = catalog[0];
    const newRiskSel = el(
      "select",
      { "aria-label": "Wybierz ryzyko do dodania" },
      catalog.map((c) => el("option", { value: c.id, text: c.label })),
    );
    const newSumInput = el("input", {
      type: "number",
      min: "0",
      value: defaultRisk?.id === "oc_komunikacyjne" ? "29876400" : "100000",
      "aria-label": "Kwota ryzyka",
    });
    const newCurSel = el(
      "select",
      { "aria-label": "Waluta ryzyka" },
      ["PLN", "EUR", "USD"].map((cur) => el("option", { value: cur, text: cur, selected: cur === (defaultRisk?.defaultCurrency ?? "PLN") })),
    );
    const newPayoutSel = el(
      "select",
      { "aria-label": "Sposób wypłaty ryzyka" },
      Object.entries(PAYOUT_LABELS).map(([k, label]) =>
        el("option", { value: k, text: label, selected: k === (defaultRisk?.defaultPayout ?? "jednorazowe") }),
      ),
    );
    const newNoteInput = el("input", { type: "text", placeholder: "np. karencja 90 dni lub limit holowania", "aria-label": "Uwaga" });

    newRiskSel.addEventListener("change", () => {
      const def = findRiskDef(newRiskSel.value);
      if (def) {
        newCurSel.value = def.defaultCurrency ?? "PLN";
        newPayoutSel.value = def.defaultPayout ?? "jednorazowe";
        newSumInput.value =
          def.id === "oc_komunikacyjne"
            ? "29876400"
            : def.defaultPayout === "dzienne"
              ? "250"
              : def.defaultPayout === "miesieczne"
                ? "6000"
                : def.id === "szyby_pojazd" || def.id === "opony_pojazd" || def.id === "assistance_pojazd"
                  ? "5000"
                  : "100000";
      }
    });

    const addForm = el(
      "form",
      {
        onSubmit: (e) => {
          e.preventDefault();
          const item = {
            ryzyko: newRiskSel.value,
            suma: Number(newSumInput.value || 0),
            waluta: newCurSel.value,
            swiadczenie: newPayoutSel.value,
          };
          const note = newNoteInput.value.trim();
          if (note) item.uwagi = note;
          updateExistingPolicyZakres(
            policy,
            [...currentScope, item],
            `Dodano „${getRiskLabel(item.ryzyko)}” do polisy ${policy.ubezpieczycielNazwa ?? ""}.`,
          );
        },
      },
      [
        el("h3", { text: "Dodaj kolejne ryzyko do tej polisy" }),
        el("div", { className: "risk-row" }, [
          el("label", {}, [document.createTextNode("Rodzaj ryzyka"), newRiskSel]),
          el("label", {}, [document.createTextNode("Kwota"), newSumInput]),
          el("label", {}, [document.createTextNode("Waluta"), newCurSel]),
          el("label", {}, [document.createTextNode("Sposób wypłaty"), newPayoutSel]),
          el("label", {}, [document.createTextNode("Uwaga (opcjonalnie)"), newNoteInput]),
          el("button", { type: "submit", text: "+ Dodaj ryzyko" }),
        ]),
      ],
    );
    drawer.appendChild(addForm);
  } else if (state.demoMode) {
    drawer.appendChild(
      el("p", {
        className: "small-hint",
        text: "Jesteś w trybie przykładu. Aby dodawać lub usuwać ryzyka na własnych polisach, kliknij „Zamknij sejf” u góry i załóż swój sejf.",
      }),
    );
  }

  if (!state.demoMode && policy.status === "aktywna" && !policy.renewedByPolicyId) {
    drawer.appendChild(
      el("div", { className: "actions-row" }, [
        el("button", {
          type: "button",
          className: "secondary",
          text: "Odnów polisę na kolejny okres (bez przerwy w ochronie)",
          onClick: () => handleRenewPolicy(policy),
        }),
      ]),
    );
  }

  return drawer;
}

function buildPolicyCard(p) {
  const isArchived = p.status !== "aktywna" || Boolean(p.renewedByPolicyId);
  const scope = Array.isArray(p.zakres) ? p.zakres : [];
  const deathItems = scope.filter((z) => z.ryzyko === "zgon");
  const deathSum = deathItems.reduce((acc, z) => acc + Number(z.suma ?? 0), 0);
  const otherItems = scope.filter((z) => z.ryzyko !== "zgon");
  const isExpanded = state.expandedPolicyId === p.id;
  const prod = state.taxonomy?.products?.find((pr) => pr.id === p.typProduktu);
  const prodCat = p.kategoriaProduktu ?? prod?.productCategory;

  const head = el("div", { className: "policy-head" }, [
    el("div", {}, [
      el("span", { className: isArchived ? "badge muted" : "badge ok", text: isArchived ? "Archiwalna (zastąpiona)" : "Aktywna" }),
      prodCat ? el("span", { className: "badge", text: getProductCategoryLabel(prodCat) }) : null,
      el("span", { className: "badge muted", text: FORMA_LABELS[p.forma] ?? p.forma ?? "Polisa" }),
      el("div", { className: "policy-title", text: `${p.ubezpieczycielNazwa ?? "Towarzystwo"} — ${getProductLabel(p.typProduktu)}` }),
      el("div", { className: "policy-meta", text: p.numerPolisy ? `Numer polisy: ${p.numerPolisy}` : "Numer polisy nie został wpisany" }),
    ]),
    el("button", {
      type: "button",
      className: "secondary",
      text: isExpanded ? "Ukryj szczegóły" : `Szczegóły i ryzyka (${scope.length})`,
      onClick: () => {
        state.expandedPolicyId = isExpanded ? null : p.id;
        renderPoliciesList(state.entities);
      },
    }),
  ]);

  const cardChildren = [head];

  if (deathItems.length > 0) {
    cardChildren.push(
      el("div", { className: "death-highlight" }, [
        el("span", { text: "Suma na wypadek śmierci (zgon):" }),
        el("strong", { text: formatMoney(deathSum, deathItems[0].waluta ?? "PLN") }),
      ]),
    );
  }

  if (p.pojazd) {
    const vehSummary = [
      p.pojazd.markaModel ?? "Pojazd",
      p.pojazd.nrRejestracyjny ? `Rej.: ${p.pojazd.nrRejestracyjny}` : null,
    ]
      .filter(Boolean)
      .join(" | ");
    cardChildren.push(
      el("div", { className: "vehicle-highlight" }, [
        el("strong", { text: vehSummary }),
        el("span", { text: p.pojazd.dataKoncaOc ? `Koniec OC: ${p.pojazd.dataKoncaOc}` : "Uzupełnij datę końca OC" }),
      ]),
    );
  }

  if (Array.isArray(p.zalaczniki) && p.zalaczniki.length > 0) {
    cardChildren.push(
      el(
        "div",
        { className: "actions-row", style: "margin-top:.5rem;" },
        p.zalaczniki.map((att) =>
          el("button", {
            type: "button",
            className: "pdf-pill",
            text: `Pobierz PDF: ${att.filename ?? "polisa.pdf"}`,
            onClick: () => handleDownloadAttachment(att),
          }),
        ),
      ),
    );
  }

  if (otherItems.length > 0) {
    cardChildren.push(
      el(
        "div",
        { className: "risk-chips" },
        otherItems.map((r) =>
          el("span", { className: "risk-chip" }, [
            el("span", { text: `${getRiskLabel(r.ryzyko)}: ` }),
            el("strong", { text: formatRiskValue(r) }),
          ]),
        ),
      ),
    );
  } else if (deathItems.length === 0) {
    cardChildren.push(el("p", { className: "small-hint", text: "Kliknij „Szczegóły i ryzyka”, aby dodać konkretne kwoty ochrony." }));
  }

  if (isExpanded) {
    cardChildren.push(renderPolicyDetailsDrawer(p));
  }

  return el("article", { className: isArchived ? "policy-card is-archived" : "policy-card" }, cardChildren);
}

function renderPoliciesList(entities) {
  const container = $("policies-list");
  clearNode(container);
  const policies = entities.Polisa ?? [];
  const activeCount = policies.filter((p) => p.status === "aktywna").length;
  $("count-tab-policies").textContent = String(activeCount);

  if (policies.length === 0) {
    container.appendChild(
      el("div", { className: "section-block" }, [
        el("p", { text: "Nie masz jeszcze żadnej zapisanej polisy. Wczytaj PDF ubezpieczyciela powyżej albo kliknij „+ Nowa polisa”." }),
      ]),
    );
    return;
  }

  const query = String(state.searchQuery ?? "").trim().toLowerCase();
  const filtered = query
    ? policies.filter((p) => JSON.stringify([p.ubezpieczycielNazwa, p.typProduktu, p.kategoriaProduktu, p.numerPolisy, p.pojazd?.nrRejestracyjny, p.pojazd?.markaModel, (p.zakres ?? []).map((z) => z.ryzyko)]).toLowerCase().includes(query))
    : policies;
  const countBadge = $("global-search-count");
  if (countBadge) {
    countBadge.textContent = query ? `Wyniki polis: ${filtered.length}` : "";
    countBadge.classList.toggle("hidden", !query);
  }
  const sorted = [...filtered].sort((a, b) => (a.status === "aktywna" ? 0 : 1) - (b.status === "aktywna" ? 0 : 1));
  for (const sec of POLICY_SECTIONS) {
    const items = sorted.filter((p) => resolvePolicySectionId(p) === sec.id);
    if (items.length === 0) continue;
    const grid = el("div", { className: "policies-grid" }, items.map(buildPolicyCard));
    container.appendChild(
      el("section", { className: "section-block" }, [
        el("div", { className: "section-block-head" }, [
          el("div", {}, [
            el("h3", { text: sec.title }),
            el("p", { className: "small-hint", style: "margin:.15rem 0 0;", text: sec.subtitle }),
          ]),
          el("span", { className: "badge", text: `${items.length} pol.` }),
        ]),
        grid,
      ]),
    );
  }
}

function renderExpiryTimeline(tl) {
  const box = $("expiry-timeline");
  if (!box) return;
  clearNode(box);
  if (!tl || !Array.isArray(tl.items) || tl.items.length === 0) {
    box.appendChild(el("p", { className: "small-hint", text: "Brak wpisanych terminów wygasania (polisy, OC/AC, badania techniczne)." }));
    return;
  }
  const c = tl.counts ?? {};
  box.appendChild(
    el("div", { className: "actions-row", style: "margin-top:0; margin-bottom:.6rem;" }, [
      el("span", { className: c.overdue > 0 ? "badge warn" : "badge ok", text: `Po terminie: ${c.overdue ?? 0}` }),
      el("span", { className: c.within7 > 0 ? "badge warn" : "badge", text: `Do 7 dni: ${c.within7 ?? 0}` }),
      el("span", { className: "badge", text: `8–30 dni: ${c.within30 ?? 0}` }),
      el("span", { className: "badge", text: `31–90 dni: ${c.within90 ?? 0}` }),
    ]),
  );
  box.appendChild(
    el("ul", { className: "list" }, tl.items.slice(0, 20).map((it) =>
      el("li", { text: `${it.date} (${it.daysLeft < 0 ? `${Math.abs(it.daysLeft)} dni po terminie` : `za ${it.daysLeft} dni`}) — ${it.detailLabel}` }),
    )),
  );
}

function renderAuditResults(audit) {
  renderExpiryTimeline(audit?.expiryTimeline);
  const box = $("audit-results");
  clearNode(box);
  const findings = [];

  for (const item of audit.familyAudit?.warnings ?? []) {
    findings.push({
      title: AUDIT_HUMAN_TITLES[item.code] ?? "Ważna uwaga rodzinna lub spadkowa",
      detail: item.reason,
      variant: item.blockDirectPayoutInstruction ? "stop" : "warn",
    });
  }
  for (const item of audit.mortgageChecks ?? []) {
    if (!item.safeToCancel) {
      findings.push({
        title: "Polisa przy kredycie wymaga zgody banku",
        detail: (item.reasons ?? []).join(" "),
        variant: "stop",
      });
    }
  }
  for (const item of audit.brokerChecks ?? []) {
    for (const w of item.warnings ?? []) {
      findings.push({
        title: "Ważna uwaga podatkowa przy koncie maklerskim lub emerytalnym",
        detail: w,
        variant: item.categoricalSettlementBlocked || item.taxCalculationBlocked ? "stop" : "warn",
      });
    }
  }
  if (audit.jdgAudit && !audit.jdgAudit.eligible) {
    findings.push({
      title: "Sprawy firmy jednoosobowej po śmierci właściciela",
      detail: (audit.jdgAudit.warnings ?? []).join(" "),
      variant: "warn",
    });
  }
  for (const lim of audit.limitationChecks ?? []) {
    if (lim.status !== "AKTYWNE") {
      findings.push({
        title: "Sprawdź termin zgłoszenia roszczenia z polisy",
        detail: lim.reason,
        variant: lim.status === "NIEPEWNE_STOP" ? "stop" : "warn",
      });
    }
  }
  for (const item of audit.digitalAudit?.warnings ?? []) {
    findings.push({
      title: AUDIT_HUMAN_TITLES[item.code] ?? "Ważna sprawa w internecie i telefonie",
      detail: item.message,
      variant: "warn",
    });
  }
  for (const item of audit.extendedEstateAudit?.warnings ?? []) {
    findings.push({
      title: AUDIT_HUMAN_TITLES[item.code] ?? "Sprawdź ten dokument lub składnik majątku",
      detail: item.message,
      variant: item.code === "TFI_TAX_GROUP_III_WARNING" ? "stop" : "warn",
    });
  }

  $("count-tab-alerts").textContent = String(findings.length);

  if (findings.length === 0) {
    box.appendChild(el("div", { className: "alert", text: "Świetnie — na ten moment nie wykryliśmy braków ani pułapek w Twoich wpisach." }));
    return;
  }

  findings.sort((a, b) => (a.variant === "stop" ? 0 : 1) - (b.variant === "stop" ? 0 : 1));
  const stopItems = findings.filter((f) => f.variant === "stop");
  const warnItems = findings.filter((f) => f.variant !== "stop");
  for (const [secTitle, list] of [
    ["Pilne sprawy wymagające decyzji (STOP)", stopItems],
    ["Sprawy do sprawdzenia i uzupełnienia", warnItems],
  ]) {
    if (list.length === 0) continue;
    box.appendChild(
      el("section", { className: "section-block" }, [
        el("div", { className: "section-block-head" }, [
          el("h3", { text: secTitle }),
          el("span", { className: "badge", text: String(list.length) }),
        ]),
        ...list.map((f) =>
          el("div", { className: ["alert", f.variant].filter(Boolean).join(" ") }, [
            el("strong", { text: f.title }),
            el("p", { text: f.detail }),
          ]),
        ),
      ]),
    );
  }
}

function renderLoansSection(entities) {
  const debts = entities.Zobowiazanie ?? [];
  const recs = entities.Wierzytelnosc ?? [];
  $("count-tab-loans").textContent = String(debts.length + recs.length);

  const tilesBox = $("loans-summary-tiles");
  if (tilesBox) {
    clearNode(tilesBox);
    const totalDebt = debts.reduce((s, d) => s + Number(d.saldoPln ?? 0), 0);
    const totalMonthly = debts.reduce((s, d) => s + Number(d.rataMiesiecznaPln ?? 0), 0);
    const totalRec = recs.reduce((s, r) => s + Number(r.kwotaPln ?? 0), 0);
    for (const [label, val] of [
      ["Kredyty i pożyczki do spłaty", formatMoney(totalDebt, "PLN")],
      ["Łączna rata miesięczna", formatMoney(totalMonthly, "PLN")],
      ["Pożyczki udzielone innym", formatMoney(totalRec, "PLN")],
      ["Wpisy w tej zakładce", String(debts.length + recs.length)],
    ]) {
      tilesBox.appendChild(el("div", { className: "tile" }, [el("dt", { text: label }), el("dd", { text: val })]));
    }
  }

  const debtBox = $("loans-debt-list");
  if (debtBox) {
    clearNode(debtBox);
    if (debts.length === 0) {
      debtBox.appendChild(el("p", { className: "small-hint", text: "Brak wpisanych kredytów lub pożyczek do spłaty." }));
    } else {
      const ul = el("ul", { className: "list" });
      for (const d of debts) {
        ul.appendChild(
          el("li", {}, [
            el("div", {}, [
              el("span", { className: "badge warn", text: d.typ ?? "zobowiązanie" }),
              d.maCesjeNaBank ? el("span", { className: "badge", text: "Cesja na bank" }) : null,
              el("strong", { text: d.wierzyciel ?? "Wierzyciel" }),
              el("span", { text: ` — pozostało ${formatMoney(d.saldoPln ?? 0)}` }),
            ]),
            el("div", {
              className: "small-hint",
              text: [
                d.rataMiesiecznaPln ? `Rata: ${formatMoney(d.rataMiesiecznaPln)}/mies.` : null,
                d.dataKonca ? `Koniec: ${d.dataKonca}` : null,
                d.gdzieUmowa ? `Umowa: ${d.gdzieUmowa}` : null,
                d.notatka ? `Notatka: ${d.notatka}` : null,
              ]
                .filter(Boolean)
                .join(" | "),
            }),
          ]),
        );
      }
      debtBox.appendChild(ul);
    }
  }

  const recBox = $("loans-receivable-list");
  if (recBox) {
    clearNode(recBox);
    if (recs.length === 0) {
      recBox.appendChild(el("p", { className: "small-hint", text: "Brak wpisanych pożyczek udzielonych innym." }));
    } else {
      const ul = el("ul", { className: "list" });
      for (const w of recs) {
        ul.appendChild(
          el("li", {}, [
            el("div", {}, [
              el("span", { className: "badge ok", text: w.typ ?? "należność" }),
              el("strong", { text: w.dluznikLubZrodlo ?? "Dłużnik" }),
              el("span", { text: w.kwotaPln ? ` — do zwrotu ${formatMoney(w.kwotaPln, w.waluta ?? "PLN")}` : "" }),
            ]),
            el("div", {
              className: "small-hint",
              text: [
                w.terminSplaty ? `Termin: ${w.terminSplaty}` : null,
                w.dowodGdzie ? `Dowód: ${w.dowodGdzie}` : "Brak wpisanego miejsca umowy/dowodu",
                w.notatka ? `Notatka: ${w.notatka}` : null,
              ]
                .filter(Boolean)
                .join(" | "),
            }),
          ]),
        );
      }
      recBox.appendChild(ul);
    }
  }
}

function renderRecordsOverview(entities) {
  const contactsBox = $("contacts-overview");
  if (contactsBox) {
    clearNode(contactsBox);
    const people = entities.Osoba ?? [];
    if (people.length > 0) {
      contactsBox.appendChild(el("h4", { text: `Kartoteka osób i zaufanych kontaktów (${people.length})` }));
      contactsBox.appendChild(
        el("ul", { className: "list" }, people.map((p) => el("li", { text: `${p.etykieta ?? p.imie ?? "Osoba"} — ${p.relacja ?? p.kategoriaKontaktu ?? "kontakt"}${p.telefonAwaryjny ? ` (tel.: ${p.telefonAwaryjny})` : ""}` }))),
      );
    }
  }
  const box = $("records-overview");
  clearNode(box);

  const nonPolicyCount =
    (entities.Aktywo ?? []).length +
    (entities.ZlecenieStale ?? []).length +
    (entities.CyfroweZycie ?? []).length +
    (entities.MajatekFizyczny ?? []).length +
    (entities.InstrukcjaDomowa ?? []).length;
  $("count-tab-other").textContent = String(nonPolicyCount);

  const groups = [
    {
      title: "Oszczędności, IKE / IKZE / OIPE i maklerzy",
      items: (entities.Aktywo ?? []).map((a) => ({
        badge: "Oszczędności / konto",
        label: a.instytucjaNazwa ?? a.broker ?? a.klasa ?? "Konto",
        suffix: a.wartoscUsd
          ? ` — ok. ${a.wartoscUsd} USD`
          : (a.szacunkowaWartoscPln ?? a.wartoscPln)
            ? ` — ok. ${formatMoney(a.szacunkowaWartoscPln ?? a.wartoscPln)}`
            : "",
      })),
    },
    {
      title: "Stałe rachunki i zlecenia",
      items: (entities.ZlecenieStale ?? []).map((s) => ({
        badge: "Stały rachunek",
        label: s.nazwa ?? s.tytul ?? "Opłata cykliczna",
        suffix: s.kwotaPln ? ` — ${formatMoney(s.kwotaPln)}` : "",
      })),
    },
    {
      title: "Konta w internecie i telefonie",
      items: (entities.CyfroweZycie ?? []).map((c) => ({
        badge: "Konto w sieci",
        label: c.usluga ?? c.platforma ?? c.kategoria ?? "Usługa",
        suffix: c.mechanizmDziedziczenia ? ` — ${c.mechanizmDziedziczenia}` : "",
      })),
    },
    {
      title: "Samochody, mieszkania i cenny sprzęt",
      items: (entities.MajatekFizyczny ?? []).map((m) => ({
        badge: "Majątek",
        label: m.nazwa ?? m.kategoria ?? "Przedmiot",
        suffix: m.szacunkowaWartoscPln ? ` — ok. ${formatMoney(m.szacunkowaWartoscPln)}` : "",
      })),
    },
    {
      title: "Dom, zwierzęta i awarie",
      items: (entities.InstrukcjaDomowa ?? []).map((d) => ({
        badge: "Dom i zwierzęta",
        label: d.tytul ?? d.kategoria ?? "Instrukcja",
        suffix: d.harmonogram ? ` — ${d.harmonogram}` : "",
      })),
    },
  ].filter((g) => g.items.length > 0);

  if (groups.length === 0) {
    box.appendChild(el("p", { text: "Nie masz jeszcze wpisów pozapolisowych. Dodaj pierwszą ważną sprawę w formularzu obok." }));
    return;
  }

  for (const g of groups) {
    const ul = el(
      "ul",
      { className: "list" },
      g.items.map((item) =>
        el("li", {}, [
          el("span", { className: "badge", text: item.badge }),
          el("strong", { text: item.label }),
          el("span", { text: item.suffix }),
        ]),
      ),
    );
    box.appendChild(
      el("section", { className: "section-block", style: "margin-bottom:.85rem;" }, [
        el("div", { className: "section-block-head" }, [
          el("h3", { text: g.title }),
          el("span", { className: "badge", text: String(g.items.length) }),
        ]),
        ul,
      ]),
    );
  }
}

async function refreshVaultState() {
  const vaultState = await api("/api/vault/state", { requireAuth: true });
  state.demoMode = Boolean(vaultState.demoMode);
  state.b9Unlocked = Boolean(vaultState.b9Unlocked);
  state.vaultRevision = vaultState.vaultRevision;
  state.entities = vaultState.entities;
  updateViewVisibility();
  renderSummaryTiles(vaultState.entities);
  renderPoliciesList(vaultState.entities);
  renderLoansSection(vaultState.entities);
  renderRecordsOverview(vaultState.entities);

  const audit = await api("/api/domain/audit", {
    method: "POST",
    requireAuth: true,
    body: {},
  });
  renderAuditResults(audit);
}

async function handleRunDemo() {
  try {
    const res = await api("/api/vault/demo", { method: "POST", body: {} });
    state.sessionToken = res.sessionToken;
    state.demoMode = true;
    state.showPadlockHub = false;
    state.vaultRevision = res.vaultRevision;
    state.lastRecoveryKeyHex = null;
    state.expandedPolicyId = "polisa-zycie-2";
    state.showNewPolicyForm = false;
    state.pendingAttachment = null;
    renderPendingAttachmentInfo();
    if ($("ocr-feedback")) $("ocr-feedback").classList.add("hidden");
    $("new-policy-panel").classList.add("hidden");
    $("recovery-output").classList.add("hidden");
    setBanner("Oglądasz przykładowy sejf. Możesz kliknąć „Szczegóły i ryzyka” przy polisie, aby zobaczyć wszystkie zapisane ryzyka.");
    await refreshVaultState();
    if (state.mode === "crisis") await loadCrisisTimeline();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleInitVault() {
  try {
    const passphrase = $("init-pass").value;
    const res = await api("/api/vault/init", {
      method: "POST",
      body: { passphrase, unlockB9: true },
    });
    state.sessionToken = res.sessionToken;
    state.demoMode = false;
    state.b9Unlocked = true;
    state.vaultRevision = res.vaultRevision;
    state.lastRecoveryKeyHex = res.recoveryKeyHex;
    state.expandedPolicyId = null;
    $("init-pass").value = "";

    const recBox = el("section", { id: "recovery-card", className: "panel no-print" }, [
      el("div", { className: "alert warn" }, [
        el("h2", { text: "Zapisz zapasowy klucz odzyskiwania poza komputerem" }),
        el("p", { text: "Gdyby zabrakło hasła, ten kod pozwoli otworzyć Twój sejf:" }),
        el("p", { className: "mono", text: res.recoveryKeyHex }),
        el("p", { text: "Dodatkowo możesz przekazać 3 części klucza zaufanym osobom (wystarczą dowolne dwie):" }),
        el(
          "ul",
          { className: "list" },
          (res.recoveryShares2of3 ?? []).map((share) => el("li", { className: "mono", text: share })),
        ),
        el("div", { className: "actions-row" }, [
          el("button", {
            type: "button",
            className: "secondary",
            text: "Zapisałem klucze — ukryj ten komunikat",
            onClick: () => recBox.remove(),
          }),
        ]),
      ]),
    ]);
    const oldCard = $("recovery-card");
    if (oldCard) oldCard.remove();
    $("prepare-view").prepend(recBox);

    setBanner("Twój sejf jest gotowy. Zapisz klucz odzyskiwania z żółtego okna i dodaj swoją pierwszą polisę.");
    await refreshVaultState();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleUnlockVault() {
  try {
    const recoveryKeyHex = $("unlock-recovery").value.trim();
    const passphrase = $("unlock-pass").value;
    const unlockB9 = $("unlock-b9").checked;
    const body = recoveryKeyHex ? { recoveryKeyHex, unlockB9 } : { passphrase, unlockB9 };
    const res = await api("/api/vault/unlock", { method: "POST", body });
    state.sessionToken = res.sessionToken;
    state.demoMode = false;
    state.showPadlockHub = false;
    state.b9Unlocked = Boolean(res.b9Unlocked);
    state.vaultRevision = res.vaultRevision;
    state.lastRecoveryKeyHex = recoveryKeyHex || null;
    if (state.pendingDialTarget) {
      state.mode = state.pendingDialTarget.mode || "prepare";
      if (state.pendingDialTarget.tab) state.activeTab = state.pendingDialTarget.tab;
      state.pendingDialTarget = null;
    }
    $("unlock-pass").value = "";
    $("unlock-recovery").value = "";
    setBanner("Sejf został otwarty.");
    await refreshVaultState();
    if (state.mode === "crisis") await loadCrisisTimeline();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleLockVault() {
  try {
    if (state.sessionToken) {
      await api("/api/vault/lock", { method: "POST", requireAuth: true, body: {} });
    }
  } finally {
    state.sessionToken = null;
    state.entities = null;
    state.showPadlockHub = false;
    state.pendingDialTarget = null;
    state.lastRecoveryKeyHex = null;
    state.expandedPolicyId = null;
    state.showNewPolicyForm = false;
    state.pendingAttachment = null;
    renderPendingAttachmentInfo();
    if ($("ocr-feedback")) $("ocr-feedback").classList.add("hidden");
    if ($("ocr-pdf-file")) $("ocr-pdf-file").value = "";
    $("new-policy-panel").classList.add("hidden");
    $("shamir-key").value = "";
    clearNode($("shamir-output"));
    $("shamir-output").classList.add("hidden");
    const recCard = $("recovery-card");
    if (recCard) recCard.remove();
    clearNode($("print-envelope-area"));
    $("print-envelope-area").classList.add("hidden");
    clearNode($("crisis-timeline-container"));
    updateViewVisibility();
    setBanner("Sejf został bezpiecznie zamknięty.");
  }
}

async function handleSavePolicy(event) {
  event.preventDefault();
  if (state.demoMode) {
    setBanner("W trybie przykładu nie zapisujemy nowych polis. Zamknij podgląd i załóż swój sejf.", "warn");
    return;
  }
  if (state.draftRisks.length === 0) {
    setBanner("Dodaj co najmniej jedno ryzyko do nowej polisy.", "warn");
    return;
  }
  try {
    const typProduktu = $("pol-type").value;
    const prod = state.taxonomy?.products?.find((p) => p.id === typProduktu);
    const forma = $("pol-forma").value;
    const zakres = state.draftRisks.map((r) => {
      const entry = {
        ryzyko: r.ryzyko,
        suma: Number(r.suma ?? 0),
        waluta: r.waluta ?? "PLN",
        swiadczenie: r.swiadczenie ?? "jednorazowe",
      };
      const note = String(r.uwagi ?? "").trim();
      if (note) entry.uwagi = note;
      return entry;
    });
    const startDate = $("pol-start")?.value || "";
    const endDate = $("pol-end")?.value || "";
    const owuDate = $("pol-date").value || "";
    const premiumRaw = $("pol-premium")?.value.trim() || "";
    const kategoriaProduktu = $("pol-kategoria")?.value || prod?.productCategory || undefined;

    const record = {
      id: `pol-${crypto.randomUUID().slice(0, 8)}`,
      kategoriaProduktu,
      typProduktu,
      grupa: prod?.group ?? "zycie_dochod",
      forma,
      katalogUuid: prod?.katalogUuid ?? undefined,
      toryWiedzy: prod?.knowledgeTracks ?? [],
      ubezpieczycielNazwa: $("pol-tu").value.trim(),
      numerPolisy: $("pol-nr").value.trim() || undefined,
      owuVersionDate: owuDate || undefined,
      status: "aktywna",
      zakres,
    };
    if (owuDate || startDate || endDate) {
      record.okres = {};
      if (owuDate) record.okres.zawarcie = owuDate;
      if (startDate) record.okres.poczatek = startDate;
      if (endDate) record.okres.koniec = endDate;
    }
    if (premiumRaw && Number(premiumRaw) > 0) {
      record.skladka = { kwota: Number(premiumRaw), czestotliwosc: "M" };
    }
    if (state.pendingAttachment) {
      const savedAtt = await api("/api/vault/attachments", {
        method: "POST",
        requireAuth: true,
        body: {
          filename: state.pendingAttachment.filename,
          mimeType: state.pendingAttachment.mimeType,
          fileBase64: state.pendingAttachment.fileBase64,
        },
      });
      record.zalaczniki = [
        {
          id: savedAtt.id,
          filename: savedAtt.filename,
          mimeType: savedAtt.mimeType,
          sizeBytes: savedAtt.sizeBytes,
          sha256: savedAtt.sha256,
          uploadedAt: savedAtt.uploadedAt,
        },
      ];
    }
    if (forma === "grupowa-bank") {
      record.cesja = {
        sumaSplacajacaKredyt: Number($("pol-cesja-bank").value ?? 0),
        sumaDlaRodziny: Number($("pol-cesja-family").value ?? 0),
      };
    }
    if (isVehiclePolicyType(typProduktu)) {
      const pojazd = {};
      const model = $("pol-veh-model").value.trim();
      const plate = $("pol-veh-plate").value.trim();
      const yearRaw = $("pol-veh-year").value.trim();
      const vin = $("pol-veh-vin").value.trim();
      const ocEnd = $("pol-veh-oc-end").value;
      const insp = $("pol-veh-insp").value;
      const leasing = $("pol-veh-leasing").value.trim();
      if (model) pojazd.markaModel = model;
      if (plate) pojazd.nrRejestracyjny = plate;
      if (yearRaw) pojazd.rokProdukcji = Number(yearRaw);
      if (vin) pojazd.vin = vin;
      if (ocEnd) pojazd.dataKoncaOc = ocEnd;
      if (insp) pojazd.dataPrzegladu = insp;
      if (leasing) pojazd.leasingLubCesja = leasing;
      if (Object.keys(pojazd).length > 0) record.pojazd = pojazd;
    }
    const saved = await api("/api/vault/records", {
      method: "POST",
      requireAuth: true,
      body: { entityType: "Polisa", record },
    });
    state.vaultRevision = saved.vaultRevision;
    state.expandedPolicyId = saved.record.id;
    state.showNewPolicyForm = false;
    state.pendingAttachment = null;
    renderPendingAttachmentInfo();
    if ($("ocr-feedback")) $("ocr-feedback").classList.add("hidden");
    if ($("ocr-pdf-file")) $("ocr-pdf-file").value = "";
    $("new-policy-panel").classList.add("hidden");
    $("pol-tu").value = "";
    $("pol-nr").value = "";
    if ($("pol-start")) $("pol-start").value = "";
    if ($("pol-end")) $("pol-end").value = "";
    if ($("pol-premium")) $("pol-premium").value = "";
    $("pol-veh-model").value = "";
    $("pol-veh-plate").value = "";
    $("pol-veh-year").value = "";
    $("pol-veh-vin").value = "";
    $("pol-veh-oc-end").value = "";
    $("pol-veh-insp").value = "";
    $("pol-veh-leasing").value = "";
    resetDraftRisks();
    setBanner(`Zapisano nową polisę (${saved.record.ubezpieczycielNazwa}) z ${zakres.length} ryzykami${record.zalaczniki ? " oraz załącznikiem PDF" : ""}.`);
    await refreshVaultState();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleDecodeAztec() {
  try {
    let payloadBase64 = $("aztec-b64-input").value.trim();
    const file = $("aztec-image-file")?.files?.[0];
    if (!payloadBase64 && file) {
      if ("BarcodeDetector" in window) {
        const detector = new window.BarcodeDetector({ formats: ["aztec"] });
        const bmp = await createImageBitmap(file);
        const codes = await detector.detect(bmp);
        payloadBase64 = codes?.[0]?.rawValue ?? "";
      }
      if (!payloadBase64) {
        const imageBase64 = await fileToBase64(file);
        const resImg = await api("/api/vault/decode-aztec", { method: "POST", requireAuth: true, body: { imageBase64, mimeType: file.type || "image/png" } });
        applyVehicleFromAztec(resImg.pojazd);
        return;
      }
    }
    const res = await api("/api/vault/decode-aztec", { method: "POST", requireAuth: true, body: { payloadBase64 } });
    applyVehicleFromAztec(res.pojazd);
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

function applyVehicleFromAztec(pojazd) {
  if (!pojazd) return;
  state.showNewPolicyForm = true;
  $("new-policy-panel").classList.remove("hidden");
  $("pol-kategoria").value = "komunikacyjne";
  syncProductFromCategory();
  $("pol-type").value = "komunikacyjne";
  syncPolicyDefaultsFromProduct();
  if (pojazd.markaModel) $("pol-veh-model").value = pojazd.markaModel;
  if (pojazd.nrRejestracyjny) $("pol-veh-plate").value = pojazd.nrRejestracyjny;
  if (pojazd.rokProdukcji) $("pol-veh-year").value = String(pojazd.rokProdukcji);
  if (pojazd.vin) $("pol-veh-vin").value = pojazd.vin;
  setBanner("Odczytano dane techniczne pojazdu z kodu Aztec (dane właściciela odrzucone). Sprawdź pola i zapisz polisę.");
}

async function handleCsvImport(dryRun) {
  const file = $("csv-file-input")?.files?.[0];
  if (!file) { setBanner("Wybierz plik CSV z polisami.", "warn"); return; }
  try {
    const csvText = await file.text();
    const res = await api("/api/vault/import-csv", { method: "POST", requireAuth: true, body: { csvText, dryRun } });
    const box = $("csv-import-feedback");
    clearNode(box);
    if (dryRun) {
      box.appendChild(el("p", { className: "small-hint", text: `Rozpoznano ${res.count} polis (błędów: ${res.errors.length}, uwag: ${res.warnings.length}).` }));
      for (const e of res.errors.slice(0, 5)) box.appendChild(el("p", { className: "small-hint", style: "color:#8a1d1d;", text: `Wiersz ${e.row}: ${e.message}` }));
      $("btn-csv-commit").disabled = res.count === 0;
    } else {
      box.appendChild(el("p", { className: "small-hint", text: `Zapisano ${res.importedCount} polis do sejfu.` }));
      $("btn-csv-commit").disabled = true;
      await refreshVaultState();
    }
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleExportDeadlinesIcs() {
  try {
    const res = await api("/api/export/deadlines-ics", { method: "POST", requireAuth: true, body: { includeDetails: false } });
    downloadBlob(res.filename, res.ics, "text/calendar");
    setBanner(`Pobrano kalendarz terminów (${res.count} pozycji, bez danych osobowych).`);
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleExportBriefV1() {
  try {
    const res = await api("/api/export/brief-v1", { method: "POST", requireAuth: true, body: {} });
    downloadBlob("arca-brief-v1.json", JSON.stringify(res, null, 2), "application/json");
    setBanner(`Wyeksportowano anonimowy brief portfela (${res.policies.length} polis, zero danych osobowych).`);
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function openPhotoEditor() {
  const file = $("ocr-pdf-file")?.files?.[0];
  if (!file || !file.type.startsWith("image/")) {
    setBanner("Wybierz najpierw plik zdjęcia (PNG lub JPG), aby je obrócić lub przyciąć.", "warn");
    return;
  }
  const bmp = await createImageBitmap(file);
  state.photoBitmap = bmp;
  state.photoAngle = 0;
  state.photoContrast = false;
  state.photoCropPct = 0;
  renderPhotoEditorCanvas();
  $("photo-editor-dialog")?.showModal?.();
}

function renderPhotoEditorCanvas() {
  const canvas = $("photo-editor-canvas");
  const bmp = state.photoBitmap;
  if (!canvas || !bmp) return;
  const rot = ((state.photoAngle ?? 0) % 360 + 360) % 360;
  const crop = state.photoCropPct ?? 0;
  const sx = Math.round(bmp.width * crop);
  const sy = Math.round(bmp.height * crop);
  const sw = Math.max(10, Math.round(bmp.width * (1 - 2 * crop)));
  const sh = Math.max(10, Math.round(bmp.height * (1 - 2 * crop)));
  const swap = rot === 90 || rot === 270;
  canvas.width = swap ? sh : sw;
  canvas.height = swap ? sw : sh;
  const ctx = canvas.getContext("2d");
  ctx.filter = state.photoContrast ? "contrast(1.45) grayscale(1)" : "none";
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(bmp, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
}

async function handleSaveExtraRecord(event) {
  event.preventDefault();
  if (state.demoMode) {
    setBanner("W trybie przykładu nie zapisujemy nowych wpisów. Zamknij podgląd i załóż swój sejf.", "warn");
    return;
  }
  try {
    const entityType = $("extra-entity").value;
    const cat = $("extra-category").value.trim();
    const title = $("extra-title").value.trim();
    const detail = $("extra-detail").value.trim();
    const valRaw = $("extra-value").value.trim();
    const contact = $("extra-contact").value.trim();

    let record;
    if (entityType === "Osoba") {
    record = { etykieta: title, relacja: category || "kontakt", kategoriaKontaktu: category || "rodzina", telefonAwaryjny: detail || undefined, poziomTeczki: "L1" };
  } else if (entityType === "CyfroweZycie") {
      record = {
        kategoria: "konto",
        platforma: cat || "inne",
        krytycznosc: "wysoka",
        zyczenie: "przekaz",
        usluga: title,
        mechanizmDziedziczenia: detail || undefined,
        koordynatorTechnicznyRef: contact || undefined,
      };
    } else if (entityType === "Wierzytelnosc") {
      record = {
        typ: cat || "pozyczka-rodzinna",
        status: "aktywna",
        waluta: "PLN",
        dluznikLubZrodlo: title,
        dowodGdzie: detail || undefined,
        kwotaPln: valRaw ? Number(valRaw) : undefined,
        notatka: contact || undefined,
      };
    } else if (entityType === "MajatekFizyczny") {
      record = {
        kategoria: cat || "kolekcja-sprzet",
        nazwa: title,
        lokalizacja: detail || undefined,
        szacunkowaWartoscPln: valRaw ? Number(valRaw) : undefined,
        kontaktyBranzowe: contact || undefined,
      };
    } else {
      record = {
        kategoria: cat || "media-awaria",
        tytul: title,
        krokiAwaryjne: detail || undefined,
        kontakt: contact || undefined,
      };
    }

    const saved = await api("/api/vault/records", {
      method: "POST",
      requireAuth: true,
      body: { entityType, record },
    });
    state.vaultRevision = saved.vaultRevision;
    $("extra-title").value = "";
    $("extra-detail").value = "";
    $("extra-value").value = "";
    $("extra-contact").value = "";
    setBanner("Zapisano nowy wpis w sejfie.");
    await refreshVaultState();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleSaveDebtLoan(event) {
  event.preventDefault();
  if (state.demoMode) {
    setBanner("W trybie przykładu nie zapisujemy nowych zobowiązań. Załóż swój sejf.", "warn");
    return;
  }
  try {
    const typ = $("debt-typ").value;
    const rataRaw = $("debt-rata").value.trim();
    const record = {
      typ,
      wierzyciel: $("debt-creditor").value.trim(),
      saldoPln: Number($("debt-saldo").value || 0),
      rataMiesiecznaPln: rataRaw ? Number(rataRaw) : undefined,
      dataKonca: $("debt-end").value || undefined,
      gdzieUmowa: $("debt-where").value.trim() || undefined,
      maCesjeNaBank: $("debt-cesja").checked,
      czyLeasing: typ === "leasing",
      notatka: $("debt-note").value.trim() || undefined,
    };
    const saved = await api("/api/vault/records", {
      method: "POST",
      requireAuth: true,
      body: { entityType: "Zobowiazanie", record },
    });
    state.vaultRevision = saved.vaultRevision;
    $("debt-creditor").value = "";
    $("debt-saldo").value = "";
    $("debt-rata").value = "";
    $("debt-end").value = "";
    $("debt-where").value = "";
    $("debt-note").value = "";
    $("debt-cesja").checked = false;
    setBanner("Zapisano ręcznie nową pożyczkę / kredyt do spłaty.", "info");
    await refreshVaultState();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleSaveReceivableLoan(event) {
  event.preventDefault();
  if (state.demoMode) {
    setBanner("W trybie przykładu nie zapisujemy nowych należności. Załóż swój sejf.", "warn");
    return;
  }
  try {
    const amountRaw = $("rec-amount").value.trim();
    const record = {
      typ: $("rec-typ").value,
      status: "aktywna",
      waluta: "PLN",
      dluznikLubZrodlo: $("rec-debtor").value.trim(),
      kwotaPln: amountRaw ? Number(amountRaw) : 0,
      terminSplaty: $("rec-due").value || undefined,
      dowodGdzie: $("rec-proof").value.trim() || undefined,
      notatka: $("rec-note").value.trim() || undefined,
    };
    const saved = await api("/api/vault/records", {
      method: "POST",
      requireAuth: true,
      body: { entityType: "Wierzytelnosc", record },
    });
    state.vaultRevision = saved.vaultRevision;
    $("rec-debtor").value = "";
    $("rec-amount").value = "";
    $("rec-due").value = "";
    $("rec-proof").value = "";
    $("rec-note").value = "";
    setBanner("Zapisano ręcznie udzieloną pożyczkę / należność.", "info");
    await refreshVaultState();
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleCalcTvm() {
  try {
    const res = await api("/api/domain/tvm", {
      method: "POST",
      requireAuth: true,
      body: {
        income: Number($("tvm-income").value),
        supportYears: Number($("tvm-years").value),
        liabilities: Number($("tvm-liabilities").value),
        wealth: Number($("tvm-wealth").value),
        portfolioPln: Number($("tvm-portfolio").value),
        annualRate: Number($("tvm-rate").value),
      },
    });
    const out = $("tvm-output");
    clearNode(out);
    out.appendChild(el("strong", { text: res.gapText }));
    out.appendChild(el("p", { text: `Szacowana kwota na zabezpieczenie rodziny: ${formatMoney(res.capitalNeedPln)} | Łączna suma zgon z Twoich aktywnych polis: ${formatMoney(res.deathSumPln)}` }));
    if (res.withdrawal?.schedule?.length) {
      const y1 = res.withdrawal.schedule[0];
      out.appendChild(
        el("p", {
          text: `Pierwszy rok spokojnych wypłat z oszczędności: na rękę ${formatMoney(res.withdrawal.netYear1Pln)}, po odliczeniu podatku Belki (ok. ${formatMoney(y1.estimatedTaxPln)}).`,
        }),
      );
      out.appendChild(el("p", { className: "small-hint", text: res.withdrawal.disclaimer }));
    }
    out.classList.remove("hidden");
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

function renderEnvelopeProjection(projection) {
  const area = $("print-envelope-area");
  clearNode(area);
  area.appendChild(el("h2", { text: `Kartka awaryjna dla bliskich (${projection.level})` }));

  if (projection.vaultLocationHint) {
    area.appendChild(el("div", { className: "alert", text: projection.vaultLocationHint }));
  }

  if (Array.isArray(projection.emergencyContacts) && projection.emergencyContacts.length) {
    area.appendChild(el("h3", { text: "Zaufane osoby do kontaktu" }));
    const ul = el("ul", { className: "list" });
    for (const c of projection.emergencyContacts) {
      ul.appendChild(el("li", { text: `${c.etykieta} (${c.relacja || "kontakt"}) — tel.: ${c.telefonAwaryjny || "brak"}` }));
    }
    area.appendChild(ul);
  }

  if (projection.entities) {
    for (const [entityType, items] of Object.entries(projection.entities)) {
      if (!Array.isArray(items) || items.length === 0) continue;
      area.appendChild(el("h3", { text: entityType }));
      const ul = el("ul", { className: "list" });
      for (const item of items) {
        const label =
          item.ubezpieczycielNazwa ??
          item.nazwa ??
          item.tytul ??
          item.dluznikLubZrodlo ??
          item.etykieta ??
          item.usluga ??
          item.platforma ??
          item.klasa ??
          item.rodzaj ??
          item.id;
        const extra = [
          item.typProduktu ? getProductLabel(item.typProduktu) : null,
          item.numerPolisy,
          item.pojazd ? `${item.pojazd.markaModel ?? "Pojazd"} (${item.pojazd.nrRejestracyjny ?? "-"})` : null,
          item.instytucjaNazwa ?? item.broker,
          item.lokalizacja ?? item.dowodGdzie ?? item.lokalizacjaZaworuLubSprzetu,
          item.gdzieOryginal ?? item.gdziePrzechowywany,
        ]
          .filter(Boolean)
          .join(" | ");
        ul.appendChild(el("li", { text: extra ? `${label} — ${extra}` : String(label) }));
      }
      area.appendChild(ul);
    }
  }
  area.classList.remove("hidden");
}

async function handlePreviewEnvelope() {
  try {
    const level = $("export-level").value;
    const res = await api("/api/export/envelope", {
      method: "POST",
      requireAuth: true,
      body: { level },
    });
    renderEnvelopeProjection(res.projection);
    if (res.qrSvg) {
      const qrWrap = el("div", { className: "qr-card" }, [svgToDataImg(res.qrSvg, "Kod QR karty alarmowej L0", 132), el("span", { className: "small-hint", text: "Kod QR karty L0 (zero haseł)" })]);
      $("print-envelope-area")?.appendChild(qrWrap);
    }
    return true;
  } catch (err) {
    setBanner(err.message, "stop");
    return false;
  }
}

async function handlePreviewMedicalCard() {
  try {
    const res = await api("/api/export/medical-card", {
      method: "POST",
      requireAuth: true,
      body: {},
    });
    const area = $("print-envelope-area");
    clearNode(area);
    area.appendChild(el("h2", { text: "Karta medyczna do portfela" }));
    area.appendChild(el("div", { className: "alert", text: res.card.note }));
    if (Array.isArray(res.card.cards) && res.card.cards.length) {
      const ul = el("ul", { className: "list" });
      for (const c of res.card.cards) {
        ul.appendChild(
          el("li", {
            text: `${c.etykieta} | Krew: ${c.grupaKrwi ?? "-"} | Alergie: ${c.alergieKrytyczne ?? "-"} | Leki: ${c.lekiStale ?? "-"} | Dawca: ${c.dawcaOrganow ?? "-"} | Terapia: ${c.decyzjaUporczywaTerapia ?? "-"}`,
          }),
        );
      }
      area.appendChild(ul);
    } else {
      area.appendChild(el("p", { text: "Brak uzupełnionych danych medycznych u osób w sejfie." }));
    }
    if (Array.isArray(res.card.emergencyContacts) && res.card.emergencyContacts.length) {
      area.appendChild(el("h3", { text: "Kontakty w razie wypadku" }));
      area.appendChild(
        el(
          "ul",
          { className: "list" },
          res.card.emergencyContacts.map((c) => el("li", { text: `${c.etykieta} (${c.relacja || "kontakt"}) — tel.: ${c.telefonAwaryjny || "brak"}` })),
        ),
      );
    }
    area.classList.remove("hidden");
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handlePrintEnvelope() {
  const ok = await handlePreviewEnvelope();
  if (ok) window.print();
}

async function handleExportAge() {
  try {
    const archivePassphrase = $("export-age-pass").value;
    const res = await api("/api/export/age", {
      method: "POST",
      requireAuth: true,
      body: { archivePassphrase },
    });
    const bytes = base64ToUint8Array(res.ageBase64);
    downloadBlob(res.filename, bytes, "application/octet-stream");

    const status = $("export-status");
    clearNode(status);
    status.appendChild(el("strong", { text: `Pobrano zaszyfrowaną kopię zapasową ${res.filename}.` }));
    status.appendChild(el("p", { text: "Schowaj ten plik na pendrivie lub w bezpiecznym miejscu i zapisz osobno hasło, którego użyłeś." }));

    if (!state.demoMode) {
      const fileInput = el("input", { type: "file", accept: ".age" });
      const importBtn = el("button", {
        type: "button",
        className: "secondary",
        text: "Wczytaj kopię z pliku .age",
        onClick: async () => {
          const file = fileInput.files?.[0];
          if (!file) {
            setBanner("Wybierz najpierw plik kopii zapasowej (.age).", "warn");
            return;
          }
          try {
            const buf = new Uint8Array(await file.arrayBuffer());
            const imp = await api("/api/export/import-age", {
              method: "POST",
              requireAuth: true,
              body: {
                ageBase64: uint8ArrayToBase64(buf),
                archivePassphrase: $("export-age-pass").value,
              },
            });
            setBanner(`Przywrócono dane z kopii zapasowej (wersja ${imp.vaultRevision}).`);
            await refreshVaultState();
          } catch (e) {
            setBanner(e.message, "stop");
          }
        },
      });
      status.appendChild(el("div", { className: "actions-row" }, [fileInput, importBtn]));
    }
    status.classList.remove("hidden");
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleExportIcs() {
  try {
    const res = await api("/api/export/rehearsal-ics", {
      method: "POST",
      requireAuth: true,
      body: {},
    });
    downloadBlob(res.filename, res.ics, "text/calendar;charset=utf-8");
    const status = $("export-status");
    clearNode(status);
    status.appendChild(el("p", { text: `Pobrano przypomnienie do kalendarza (${res.filename}) — odświeżaj spis raz na pół roku.` }));
    status.classList.remove("hidden");
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function handleShamirSplit() {
  try {
    const recoveryKeyHex = ($("shamir-key").value.trim() || state.lastRecoveryKeyHex || "").trim();
    if (!/^[0-9a-f]{64}$/i.test(recoveryKeyHex)) {
      setBanner("Wpisz swój 64-znakowy klucz odzyskiwania lub utwórz nowy sejf w tej sesji.", "warn");
      return;
    }
    const threshold = Number($("shamir-k").value);
    const total = Number($("shamir-n").value);
    const res = await api("/api/export/recovery-split", {
      method: "POST",
      requireAuth: true,
      body: { recoveryKeyHex, mode: "kofn", threshold, total },
    });
    const out = $("shamir-output");
    clearNode(out);
    out.appendChild(el("strong", { text: `Wygenerowano ${res.total} części klucza (do otwarcia wystarczy dowolne ${res.threshold}):` }));
    out.appendChild(
      el(
        "ul",
        { className: "list" },
        (res.shares ?? []).map((s, idx) => {
          const qr = res.shareQrSvgs?.[idx];
          return el("li", {}, [
            el("div", { className: "mono", text: `Udział ${idx + 1}: ${s}` }),
            ...(qr ? [el("div", { className: "qr-card" }, [svgToDataImg(qr, `QR udziału ${idx + 1}`, 120), el("span", { className: "small-hint", text: `Osobna kartka dla osoby nr ${idx + 1}` })])] : []),
          ]);
        }),
      ),
    );
    out.classList.remove("hidden");
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function loadCrisisTimeline() {
  if (!state.sessionToken) return;
  try {
    const res = await api("/api/domain/crisis", {
      method: "POST",
      requireAuth: true,
      body: {
        scenario: $("crisis-scenario").value,
        eventDate: $("crisis-date").value,
      },
    });
    const container = $("crisis-timeline-container");
    clearNode(container);

    const calm = el("div", { className: "alert warn" }, [
      el("h2", { text: "Tego nie musisz robić dziś" }),
      el("ul", { className: "list" }, res.notNeededToday.map((txt) => el("li", { text: txt }))),
    ]);
    container.appendChild(calm);

    for (const h of res.horizons ?? []) {
      const list = el("ul", { className: "list" });
      for (const act of h.actions) {
        const chk = el("input", { type: "checkbox" });
        const lbl = el("label", { style: "display:flex;align-items:center;gap:.65rem;font-weight:500;" }, [
          chk,
          el("span", { text: act }),
        ]);
        list.appendChild(el("li", {}, [lbl]));
      }
      container.appendChild(
        el("article", { className: "crisis-card" }, [
          el("span", { className: "badge", text: `${h.horizon} (do ${h.dueDate})` }),
          el("h3", { text: h.title }),
          list,
          el("p", { className: "small-hint", text: `Podstawa: ${h.zrodlo} | Aktualne na dzień: ${h.stanNaDzien}` }),
        ]),
      );
    }

    container.appendChild(
      el("section", { className: "panel" }, [
        el("h2", { text: "Gdzie szukać polis i kont, jeśli brakuje spisu" }),
        el("ul", { className: "list" }, (res.assetDiscoveryProtocol ?? []).map((x) => el("li", { text: x }))),
      ]),
    );

    const glossaryGrid = el("div", { className: "glossary-grid" });
    for (const [term, desc] of Object.entries(res.glossary ?? {})) {
      glossaryGrid.appendChild(
        el("div", { className: "tile" }, [el("dt", { text: term }), el("p", { text: desc })]),
      );
    }
    container.appendChild(
      el("section", { className: "panel" }, [
        el("h2", { text: "Słowniczek prostymi słowami" }),
        glossaryGrid,
      ]),
    );
  } catch (err) {
    setBanner(err.message, "stop");
  }
}

async function switchMode(nextMode) {
  state.mode = nextMode;
  state.showPadlockHub = false;
  updateViewVisibility();
  if (!state.sessionToken) {
    setBanner("Kliknij najpierw „Zobacz przykład” albo otwórz swój sejf.", "warn");
    return;
  }
  if (nextMode === "crisis") {
    await loadCrisisTimeline();
  }
}

async function bootstrap() {
  $("btn-mode-prepare").addEventListener("click", () => switchMode("prepare"));
  $("btn-mode-crisis").addEventListener("click", () => switchMode("crisis"));
  $("btn-demo").addEventListener("click", handleRunDemo);
  $("btn-demo-hero").addEventListener("click", handleRunDemo);
  $("btn-init").addEventListener("click", handleInitVault);
  $("btn-unlock").addEventListener("click", handleUnlockVault);
  $("btn-lock").addEventListener("click", handleLockVault);
  $("brand-home-link")?.addEventListener("click", (ev) => {
    ev.preventDefault();
    state.showPadlockHub = true;
    updateViewVisibility();
    $("padlock-dial")?.querySelector("button")?.focus?.();
  });
  $("btn-back-to-vault")?.addEventListener("click", () => {
    state.showPadlockHub = false;
    updateViewVisibility();
  });
  $("btn-hub-lock")?.addEventListener("click", handleLockVault);
  $("unlock-pass")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      handleUnlockVault();
    }
  });
  $("padlock-dial")?.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
      ev.preventDefault();
      const idx = PADLOCK_DIAL_ITEMS.findIndex((i) => i.digit === state.selectedDialDigit);
      const next = PADLOCK_DIAL_ITEMS[(idx + 1) % PADLOCK_DIAL_ITEMS.length];
      selectPadlockItem(next, { activate: false });
      document.querySelector(`#padlock-dial .dial-btn[data-digit="${next.digit}"]`)?.focus?.();
    } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
      ev.preventDefault();
      const idx = PADLOCK_DIAL_ITEMS.findIndex((i) => i.digit === state.selectedDialDigit);
      const prev = PADLOCK_DIAL_ITEMS[(idx - 1 + PADLOCK_DIAL_ITEMS.length) % PADLOCK_DIAL_ITEMS.length];
      selectPadlockItem(prev, { activate: false });
      document.querySelector(`#padlock-dial .dial-btn[data-digit="${prev.digit}"]`)?.focus?.();
    } else if (/^[1-9]$/.test(ev.key)) {
      const item = PADLOCK_DIAL_ITEMS.find((i) => i.digit === ev.key);
      if (item) {
        ev.preventDefault();
        selectPadlockItem(item, { activate: true });
      }
    }
  });
  padlockController = createPadlockShader($("padlock-canvas"), {
    initialIndex: 0,
    unlocked: Boolean(state.sessionToken),
    active: true,
  });
  renderPadlockDial();

  for (const btn of document.querySelectorAll(".subnav button[data-tab]")) {
    btn.addEventListener("click", () => switchSubTab(btn.dataset.tab));
  }

  $("btn-toggle-new-policy").addEventListener("click", () => {
    const opening = !state.showNewPolicyForm || isVehiclePolicyType($("pol-type").value);
    state.showNewPolicyForm = opening;
    if (opening && isVehiclePolicyType($("pol-type").value)) {
      $("pol-type").value = "terminowe-zycie";
      syncPolicyDefaultsFromProduct();
    }
    $("new-policy-panel").classList.toggle("hidden", !state.showNewPolicyForm);
  });
  $("btn-toggle-new-vehicle-policy").addEventListener("click", () => {
    const opening = !state.showNewPolicyForm || !isVehiclePolicyType($("pol-type").value);
    state.showNewPolicyForm = opening;
    if (opening) {
      $("pol-type").value = "komunikacyjne";
      syncPolicyDefaultsFromProduct();
    }
    $("new-policy-panel").classList.toggle("hidden", !state.showNewPolicyForm);
  });
  $("btn-cancel-new-policy").addEventListener("click", () => {
    state.showNewPolicyForm = false;
    $("new-policy-panel").classList.add("hidden");
  });
  $("btn-add-draft-risk").addEventListener("click", () => {
    const isVeh = isVehiclePolicyType($("pol-type").value);
    state.draftRisks.push(
      isVeh
        ? { ryzyko: "assistance_pojazd", suma: 5000, waluta: "PLN", swiadczenie: "limit", uwagi: "" }
        : { ryzyko: "uszczerbek", suma: 100000, waluta: "PLN", swiadczenie: "jednorazowe", uwagi: "" },
    );
    renderDraftRisks();
  });

  $("btn-run-ocr").addEventListener("click", handleRunOcr);
  $("btn-open-aztec").addEventListener("click", () => $("aztec-panel").classList.toggle("hidden"));
  $("btn-decode-aztec").addEventListener("click", handleDecodeAztec);
  $("btn-open-csv-import").addEventListener("click", () => $("csv-import-panel").classList.toggle("hidden"));
  $("btn-csv-preview").addEventListener("click", () => handleCsvImport(true));
  $("btn-csv-commit").addEventListener("click", () => handleCsvImport(false));
  $("btn-export-deadlines-ics").addEventListener("click", handleExportDeadlinesIcs);
  $("btn-export-brief").addEventListener("click", handleExportBriefV1);
  $("renew-policy-form").addEventListener("submit", handleConfirmRenew);
  $("btn-cancel-renew").addEventListener("click", () => $("renew-policy-dialog")?.close?.());
  $("btn-open-photo-editor").addEventListener("click", openPhotoEditor);
  $("btn-photo-rot-left").addEventListener("click", () => { state.photoAngle = (state.photoAngle ?? 0) - 90; renderPhotoEditorCanvas(); });
  $("btn-photo-rot-right").addEventListener("click", () => { state.photoAngle = (state.photoAngle ?? 0) + 90; renderPhotoEditorCanvas(); });
  $("btn-photo-contrast").addEventListener("click", () => { state.photoContrast = !state.photoContrast; renderPhotoEditorCanvas(); });
  $("btn-photo-crop").addEventListener("click", () => { state.photoCropPct = Math.min(0.25, (state.photoCropPct ?? 0) + 0.05); renderPhotoEditorCanvas(); });
  $("btn-photo-apply").addEventListener("click", () => {
    const canvas = $("photo-editor-canvas");
    if (canvas) {
      const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
      state.editedPhotoBase64 = dataUrl.replace(/^data:[^;]+;base64,/, "");
      state.editedPhotoMime = "image/jpeg";
      setBanner("Poprawione zdjęcie gotowe — kliknij teraz „Odczytaj PDF lokalnym OCR”.");
    }
    $("photo-editor-dialog")?.close?.();
  });
  $("btn-photo-close").addEventListener("click", () => $("photo-editor-dialog")?.close?.());
  $("global-search-input")?.addEventListener("input", (ev) => { state.searchQuery = ev.target.value; if (state.entities) renderPoliciesList(state.entities); });
  window.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      $("global-search-input")?.focus();
    }
  });
  $("pol-kategoria").addEventListener("change", syncProductFromCategory);
  $("pol-type").addEventListener("change", syncPolicyDefaultsFromProduct);
  $("pol-forma").addEventListener("change", toggleBankCessionBox);
  $("policy-form").addEventListener("submit", handleSavePolicy);
  $("loan-debt-form").addEventListener("submit", handleSaveDebtLoan);
  $("loan-receivable-form").addEventListener("submit", handleSaveReceivableLoan);
  $("extra-record-form").addEventListener("submit", handleSaveExtraRecord);
  $("btn-shamir-split").addEventListener("click", handleShamirSplit);
  $("btn-calc-tvm").addEventListener("click", handleCalcTvm);
  $("btn-preview-envelope").addEventListener("click", handlePreviewEnvelope);
  $("btn-medical-card").addEventListener("click", handlePreviewMedicalCard);
  $("btn-print-envelope").addEventListener("click", handlePrintEnvelope);
  $("btn-export-age").addEventListener("click", handleExportAge);
  $("btn-export-ics").addEventListener("click", handleExportIcs);
  $("btn-load-crisis").addEventListener("click", loadCrisisTimeline);
  $("btn-print-crisis").addEventListener("click", () => window.print());

  try {
    const [health, tax] = await Promise.all([api("/api/health"), api("/api/vault/taxonomy")]);
    state.taxonomy = tax;
    populateTaxonomySelect();
    renderNewPolicyQuickRisks();
    resetDraftRisks();
    if (health.initialized) {
      setBanner("Masz już założony sejf na tym komputerze — wpisz hasło albo zobacz najpierw przykład.");
    }
  } catch (err) {
    setBanner(`Brak połączenia z aplikacją lokalną: ${err.message}`, "stop");
  }
  updateViewVisibility();
}

bootstrap();

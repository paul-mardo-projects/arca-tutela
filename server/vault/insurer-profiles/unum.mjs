import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "unum",
  insurerCanonical: "Unum Życie TUiR S.A.",
  aliases: ["unum", "unum zycie", "unum tuir"],
  defaultCategory: "terminowe",
  defaultProduct: "terminowe-zycie",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|umowa\s*nr)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU\s+[A-Z0-9._/-]{3,36})/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:smierc\s+ubezpieczonego|zgon|zycie)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:niezdolnosc\s+do\s+pracy|trwala\s+i\s+calkowita\s+niezdolnosc)/i, ryzyko: "niezdolnosc_do_pracy", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:powazne\s+zachorowan|choroba\s+powazna)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:nowotwor|onkolog)/i, ryzyko: "onkologia", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:hospitalizac|pobyt\s+w\s+szpitalu)/i, ryzyko: "hospitalizacja", currency: "PLN", payout: "dzienne" },
    { re: /(?:operacj|zabieg\s+chirurgiczn)/i, ryzyko: "operacje", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:leczenie\s+za\s+granic|global\s+health)/i, ryzyko: "leczenie_za_granica", currency: "EUR", payout: "limit" }
  ],
  productHints: [
    { re: /(?:grupowe|na\s+zycie\s+dla\s+pracownik)/i, kategoriaProduktu: "grupy_otwarte", typProduktu: "grupa-otwarta", forma: "grupowa-pracodawca" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

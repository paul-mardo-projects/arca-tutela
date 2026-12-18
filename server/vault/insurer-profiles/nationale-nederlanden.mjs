import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "nationale-nederlanden",
  insurerCanonical: "Nationale-Nederlanden",
  aliases: ["nationale nederlanden", "nationale-nederlanden", "nn tunz", "ing tunz"],
  defaultCategory: "terminowe",
  defaultProduct: "terminowe-zycie",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|polisa\s*nn|umowa\s*nr)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU\s+[A-Z0-9._/-]{3,36})/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:smierc\s+ubezpieczonego|zgon|ochrona\s+jutra)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:powazne\s+zachorowan|powazna\s+choroba)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:nowotwor|onkolog|rak)/i, ryzyko: "onkologia", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:leczenie\s+za\s+granic|global\s+care)/i, ryzyko: "leczenie_za_granica", currency: "EUR", payout: "limit" },
    { re: /(?:niezdolnosc\s+do\s+pracy|trwala\s+niezdolnosc)/i, ryzyko: "niezdolnosc_do_pracy", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:pobyt\s+w\s+szpitalu|hospitalizac)/i, ryzyko: "hospitalizacja", currency: "PLN", payout: "dzienne" },
    { re: /(?:operacj)/i, ryzyko: "operacje", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:trwaly\s+uszczerbek|uszczerbek)/i, ryzyko: "uszczerbek", currency: "PLN", payout: "jednorazowe" }
  ],
  productHints: [
    { re: /(?:grupowe|dla\s+pracownik)/i, kategoriaProduktu: "grupy_otwarte", typProduktu: "grupa-otwarta", forma: "grupowa-pracodawca" },
    { re: /(?:w\s+razie\s+nowotworu)/i, kategoriaProduktu: "osobowe", typProduktu: "nowotwor", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

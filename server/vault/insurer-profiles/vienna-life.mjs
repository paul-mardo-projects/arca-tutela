import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "vienna-life",
  insurerCanonical: "Vienna Life",
  aliases: ["vienna life", "viennalife", "compensavienna"],
  defaultCategory: "terminowe",
  defaultProduct: "terminowe-zycie",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|certyfikat\s*nr)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU[-/\s][A-Z0-9._-]{3,36})/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:smierc\s+ubezpieczonego|zgon|ochrona\s+zycia)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:powazne\s+zachorowan|ciezkie\s+chorob)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:nowotwor|onkolog)/i, ryzyko: "onkologia", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:niezdolnosc\s+do\s+pracy)/i, ryzyko: "niezdolnosc_do_pracy", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:hospitalizac|pobyt\s+w\s+szpitalu)/i, ryzyko: "hospitalizacja", currency: "PLN", payout: "dzienne" },
    { re: /(?:uszczerbek|inwalidztwo)/i, ryzyko: "uszczerbek", currency: "PLN", payout: "jednorazowe" }
  ],
  productHints: [
    { re: /(?:grupowe|w\s+pracy)/i, kategoriaProduktu: "grupy_otwarte", typProduktu: "grupa-otwarta", forma: "grupowa-pracodawca" },
    { re: /(?:ufk|fundusz\s+kapitalow|inwestycyjn)/i, kategoriaProduktu: "terminowe", typProduktu: "terminowe-zycie", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

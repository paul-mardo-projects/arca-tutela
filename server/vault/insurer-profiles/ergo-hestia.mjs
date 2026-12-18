import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "ergo-hestia",
  insurerCanonical: "Ergo Hestia",
  aliases: ["ergo hestia", "stu er hestia", "ergo 4", "hestia"],
  defaultCategory: "terminowe",
  defaultProduct: "terminowe-zycie",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|polisa\s*nr)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU\s+[A-Z0-9._/-]{3,36})/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:smierc|zgon)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:powazne\s+zachorowan|powazne\s+zdarzen)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:nowotwor|onkolog)/i, ryzyko: "onkologia", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:niezdolnosc\s+do\s+pracy|trwala\s+niezdolnosc)/i, ryzyko: "niezdolnosc_do_pracy", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:hospitalizac|pobyt\s+w\s+szpitalu)/i, ryzyko: "hospitalizacja", currency: "PLN", payout: "dzienne" },
    { re: /(?:operacj)/i, ryzyko: "operacje", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:oc\s+posiadacz|oc\s+komunikacyjn)/i, ryzyko: "oc_komunikacyjne", currency: "PLN", payout: "limit" },
    { re: /(?:autocasco|\bac\b)/i, ryzyko: "ac_autocasco", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:assistance)/i, ryzyko: "assistance", currency: "PLN", payout: "limit" },
    { re: /(?:szyby)/i, ryzyko: "szyby", currency: "PLN", payout: "limit" }
  ],
  productHints: [
    { re: /(?:ergo\s+4|ergo\s+7|mieszkan)/i, kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe", forma: "indywidualna" },
    { re: /(?:hestia\s+biznes|msp)/i, kategoriaProduktu: "msp", typProduktu: "msp", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "link4",
  insurerCanonical: "Link4",
  aliases: ["link4", "link 4"],
  defaultCategory: "komunikacyjne",
  defaultProduct: "komunikacyjne",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|polisa\s*link\s*4)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU[-/\s]?[A-Z0-9._/-]{3,36})/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:oc\s+posiadacz|oc\s+komunikacyjn|obowiazkowe\s+oc)/i, ryzyko: "oc_komunikacyjne", currency: "PLN", payout: "limit" },
    { re: /(?:autocasco|smart\s+casco|\bac\b)/i, ryzyko: "ac_autocasco", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:nnw\s+komunikacyjn|nnw\s+kierowc)/i, ryzyko: "nnw_komunikacyjne", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:auto\s+assistance|assistance)/i, ryzyko: "assistance", currency: "PLN", payout: "limit" },
    { re: /(?:kluczyki|szyby)/i, ryzyko: "szyby", currency: "PLN", payout: "limit" },
    { re: /(?:ochrona\s+znizki)/i, ryzyko: "ochrona_znizki", currency: "PLN", payout: "jednorazowe" }
  ],
  productHints: [
    { re: /(?:dom|mieszkan|nieruchomosc)/i, kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe", forma: "indywidualna" },
    { re: /(?:podroz|turystyczn)/i, kategoriaProduktu: "podrozne", typProduktu: "podrozne", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

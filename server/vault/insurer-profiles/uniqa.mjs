import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "uniqa",
  insurerCanonical: "Uniqa",
  aliases: ["uniqa", "uniqa tu", "uniqa tunz"],
  defaultCategory: "terminowe",
  defaultProduct: "terminowe-zycie",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|polisa\s*uniqa)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU\s+[A-Z0-9._/-]{3,36})/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:smierc|zgon)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:powazne\s+zachorowan)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:nowotwor|onkolog)/i, ryzyko: "onkologia", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:trwaly\s+uszczerbek|uszczerbek)/i, ryzyko: "uszczerbek", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:oc\s+posiadacz|oc\s+komunikacyjn)/i, ryzyko: "oc_komunikacyjne", currency: "PLN", payout: "limit" },
    { re: /(?:autocasco|\bac\b)/i, ryzyko: "ac_autocasco", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:assistance)/i, ryzyko: "assistance", currency: "PLN", payout: "limit" }
  ],
  productHints: [
    { re: /(?:twoje\s+zycie|grupa\s+otwarta)/i, kategoriaProduktu: "grupy_otwarte", typProduktu: "grupa-otwarta", forma: "grupowa-otwarta" },
    { re: /(?:twoj\s+dom|mieszkan)/i, kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

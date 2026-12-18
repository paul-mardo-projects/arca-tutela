import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "interrisk",
  insurerCanonical: "InterRisk",
  aliases: ["interrisk", "inter risk"],
  defaultCategory: "osobowe",
  defaultProduct: "nnw-dziecko",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|polisa\s*interrisk)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU\s+[A-Z0-9._/-]{3,36})/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:edu\s+plus|trwaly\s+uszczerbek|uszczerbek\s+na\s+zdrowiu|\bnnw\b)/i, ryzyko: "uszczerbek", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:smierc\s+wskutek|zgon)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:powazne\s+zachorowan)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:oc\s+posiadacz|oc\s+komunikacyjn)/i, ryzyko: "oc_komunikacyjne", currency: "PLN", payout: "limit" },
    { re: /(?:autocasco|\bac\b)/i, ryzyko: "ac_autocasco", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:szyby)/i, ryzyko: "szyby", currency: "PLN", payout: "limit" },
    { re: /(?:assistance)/i, ryzyko: "assistance", currency: "PLN", payout: "limit" }
  ],
  productHints: [
    { re: /(?:edu\s+plus|szkoln|dziecka)/i, kategoriaProduktu: "osobowe", typProduktu: "nnw-dziecko", forma: "indywidualna" },
    { re: /(?:antidotum|zdrowie)/i, kategoriaProduktu: "osobowe", typProduktu: "osobowe", forma: "indywidualna" },
    { re: /(?:dom\s+max|mieszkan)/i, kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

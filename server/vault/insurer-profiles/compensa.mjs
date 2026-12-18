import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "compensa",
  insurerCanonical: "Compensa",
  aliases: ["compensa", "compensa tu", "compensa zycie"],
  defaultCategory: "komunikacyjne",
  defaultProduct: "komunikacyjne",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|polisa\s*compensa)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(?:OWU\s+COMPENSA[^\n]{0,40}|symbol\s*OWU\s*[:#]?\s*([A-Z0-9/_-]{3,40}))/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:smierc|zgon)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:powazne\s+zachorowan|compensa\s+zdrowie)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:oc\s+posiadacz|oc\s+komunikacyjn)/i, ryzyko: "oc_komunikacyjne", currency: "PLN", payout: "limit" },
    { re: /(?:autocasco|ac\s+standard|ac\s+komfort)/i, ryzyko: "ac_autocasco", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:nnw\s+komunikacyjn|nnw\s+kierowc)/i, ryzyko: "nnw_komunikacyjne", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:assistance|pomoc\s+w\s+drodze)/i, ryzyko: "assistance", currency: "PLN", payout: "limit" },
    { re: /(?:szyby|ubezpieczenie\s+szyb)/i, ryzyko: "szyby", currency: "PLN", payout: "limit" }
  ],
  productHints: [
    { re: /(?:compensa\s+rodzina|multi\s+ochrona|zycie)/i, kategoriaProduktu: "terminowe", typProduktu: "terminowe-zycie", forma: "indywidualna" },
    { re: /(?:twoje\s+mieszkanie|nieruchomosc|dom)/i, kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

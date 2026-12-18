import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "pzu",
  insurerCanonical: "PZU Życie S.A.",
  aliases: ["pzu zycie", "pzu sa", "pzu", "powszechny zaklad ubezpieczen"],
  defaultCategory: "terminowe",
  defaultProduct: "terminowe-zycie",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|numer\s*certyfikatu|polisa\s*nr)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU\s+[A-Z0-9._/-]{3,36}|kod\s*OWU\s*[:#]?\s*([A-Z0-9._/-]{3,36}))/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:smierc\s+ubezpieczonego|zgon|p\s*plus\s*zgon)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:trwaly\s+uszczerbek|uszczerbek\s+na\s+zdrowiu)/i, ryzyko: "uszczerbek", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:ciezkie\s+chorob|powazne\s+zachorowan)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:nowotwor|onkolog)/i, ryzyko: "onkologia", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:leczenie\s+za\s+granic|lzg)/i, ryzyko: "leczenie_za_granica", currency: "EUR", payout: "limit" },
    { re: /(?:leczenie\s+szpitalne|hospitalizac)/i, ryzyko: "hospitalizacja", currency: "PLN", payout: "dzienne" },
    { re: /(?:operacje\s+chirurgiczn|operacj)/i, ryzyko: "operacje", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:oc\s+posiadacz|oc\s+komunikacyjn|pzu\s+oc)/i, ryzyko: "oc_komunikacyjne", currency: "PLN", payout: "limit" },
    { re: /(?:autocasco|pzu\s+ac)/i, ryzyko: "ac_autocasco", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:pzu\s+auto\s+assistance|assistance)/i, ryzyko: "assistance", currency: "PLN", payout: "limit" },
    { re: /(?:pzu\s+auto\s+szyba|szyby)/i, ryzyko: "szyby", currency: "PLN", payout: "limit" }
  ],
  productHints: [
    { re: /(?:p\s*plus|typ\s+p\b|grupowe\s+pracownicze)/i, kategoriaProduktu: "grupy_otwarte", typProduktu: "grupa-otwarta", forma: "grupowa-pracodawca" },
    { re: /(?:pzu\s+dom|mieszkan)/i, kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe", forma: "indywidualna" },
    { re: /(?:pzu\s+auto|autocasco|oc\s+posiadacz)/i, kategoriaProduktu: "komunikacyjne", typProduktu: "komunikacyjne", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

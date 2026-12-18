import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "pru",
  insurerCanonical: "Pru (Prudential)",
  aliases: ["prudential", "pru plc", "pru polska", "pru"],
  defaultCategory: "terminowe",
  defaultProduct: "terminowe-zycie",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|nr\s*umowy|komfort\s+zycia)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU\s+[A-Z0-9._/-]{3,36})/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:smierc|zgon|ochrona\s+zycia)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:powazne\s+zachorowan|powazny\s+uszczerbek)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:nowotwor|onkolog)/i, ryzyko: "onkologia", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:niezdolnosc\s+do\s+pracy|trwala\s+niezdolnosc)/i, ryzyko: "niezdolnosc_do_pracy", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:hospitalizac|pobyt\s+w\s+szpitalu)/i, ryzyko: "hospitalizacja", currency: "PLN", payout: "dzienne" },
    { re: /(?:operacj)/i, ryzyko: "operacje", currency: "PLN", payout: "jednorazowe" }
  ],
  productHints: [
    { re: /(?:oszczednosciow|start\s+w\s+zycie|emerytur)/i, kategoriaProduktu: "terminowe", typProduktu: "posagowe", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

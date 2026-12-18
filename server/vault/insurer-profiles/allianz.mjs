import { runDeclarativeProfile } from "./shared.mjs";

export const profile = Object.freeze({
  profileId: "allianz",
  insurerCanonical: "Allianz",
  aliases: ["allianz", "allianz polska", "tuz allianz"],
  defaultCategory: "terminowe",
  defaultProduct: "terminowe-zycie",
  defaultForma: "indywidualna",
  policyNumberRe: /(?:nr\s*polisy|numer\s*polisy|polisa\s*allianz)\s*[:#]?\s*([A-Z0-9][A-Z0-9/_-]{4,32})/i,
  owuRe: /(OWU\s+[A-Z0-9._/-]{3,36})/i,
  periodRe: /(?:okres\s*(?:ochrony|ubezpieczenia)|waznosc)\s*[:#]?\s*(?:od\s*)?(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s*(?:do|-)\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i,
  premiumRe: /\b(?:skladka|do\s+zaplaty)\b/i,
  risks: [
    { re: /(?:smierc|zgon)/i, ryzyko: "zgon", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:powazne\s+zachorowan|ciezkie\s+chorob)/i, ryzyko: "powazne_zachorowanie", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:onkolog|nowotwor)/i, ryzyko: "onkologia", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:niezdolnosc\s+do\s+pracy|trwala\s+niezdolnosc)/i, ryzyko: "niezdolnosc_do_pracy", currency: "PLN", payout: "jednorazowe" },
    { re: /(?:leczenie\s+za\s+granic|best\s+doctors)/i, ryzyko: "leczenie_za_granica", currency: "EUR", payout: "limit" },
    { re: /(?:oc\s+posiadacz|oc\s+komunikacyjn)/i, ryzyko: "oc_komunikacyjne", currency: "PLN", payout: "limit" },
    { re: /(?:autocasco|moj\s+samochod)/i, ryzyko: "ac_autocasco", currency: "PLN", payout: "jednorazowe" }
  ],
  productHints: [
    { re: /(?:rodzina\s+allianz|grupow)/i, kategoriaProduktu: "grupy_otwarte", typProduktu: "grupa-otwarta", forma: "grupowa-otwarta" },
    { re: /(?:moj\s+dom|mieszkan)/i, kategoriaProduktu: "mieszkaniowe", typProduktu: "mieszkaniowe", forma: "indywidualna" }
  ],
});

export function parse(lines, normLines) {
  return runDeclarativeProfile(profile, lines, normLines);
}

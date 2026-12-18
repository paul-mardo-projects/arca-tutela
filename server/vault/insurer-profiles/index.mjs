import * as compensa from "./compensa.mjs";
import * as vienna_life from "./vienna-life.mjs";
import * as interrisk from "./interrisk.mjs";
import * as link4 from "./link4.mjs";
import * as generali from "./generali.mjs";
import * as allianz from "./allianz.mjs";
import * as unum from "./unum.mjs";
import * as pru from "./pru.mjs";
import * as pzu from "./pzu.mjs";
import * as warta from "./warta.mjs";
import * as nationale_nederlanden from "./nationale-nederlanden.mjs";
import * as uniqa from "./uniqa.mjs";
import * as ergo_hestia from "./ergo-hestia.mjs";

export const INSURER_PROFILES = Object.freeze([compensa, vienna_life, interrisk, link4, generali, allianz, unum, pru, pzu, warta, nationale_nederlanden, uniqa, ergo_hestia]);

/**
 * Matches a canonical insurer name (or normalized full text) against the 13 Polish insurer profiles.
 * @param {string | null} insurerCanonical
 * @param {string[]} lines
 * @param {string[]} normLines
 */
export function matchInsurerProfile(insurerCanonical, lines, normLines) {
  const normInsurer = String(insurerCanonical ?? "").toLowerCase();
  const fullNorm = normLines.join("\n");
  const found =
    INSURER_PROFILES.find((mod) => mod.profile.insurerCanonical.toLowerCase() === normInsurer) ??
    INSURER_PROFILES.find((mod) => mod.profile.aliases.some((alias) => fullNorm.includes(alias)));
  if (!found) return null;
  return found.parse(lines, normLines);
}

/**
 * KNF IDD (`art. 4 Dz.U. 2026/12`) & UKNF MiFID II (`robo-doradztwo`) neutrality guards.
 * Fail-closed lexical, sorting, and gap-formatting checks preventing insurance/investment advice.
 */

export const FORBIDDEN_IDD_PATTERNS = Object.freeze([
  /najlepsz[aeyoąę]/iu,
  /polecamy/iu,
  /rekomenduj/iu,
  /\branking\b/iu,
  /zwyci[eę]zc/iu,
  /korzystniejsz/iu,
  /warto\s+wybra[cć]/iu,
  /powiniene[sś]\s+kupi[cć]/iu,
  /kup\s+teraz/iu,
  /um[oó]w\s+rozmow[eę]\s+sprzeda[zż]ow/iu,
]);

/**
 * Scans text for prohibited evaluative, ranking, or advisory/sales phrasing.
 * @param {string} text
 * @returns {{ ok: boolean, violations: string[] }}
 */
export function lintKnfIdd(text) {
  const input = String(text ?? "");
  const violations = [];
  for (const re of FORBIDDEN_IDD_PATTERNS) {
    const m = input.match(re);
    if (m) violations.push(m[0]);
  }
  return { ok: violations.length === 0, violations };
}

/**
 * Formats insurance capital gap strictly according to the neutral factual template.
 * @param {{ deathSumPln: number, capitalNeedPln: number }} params
 * @returns {string}
 */
export function formatNeutralGap({ deathSumPln, capitalNeedPln }) {
  if (!Number.isFinite(deathSumPln) || deathSumPln < 0 || !Number.isFinite(capitalNeedPln) || capitalNeedPln < 0) {
    throw new RangeError("Kwoty luki ubezpieczeniowej muszą być nieujemnymi liczbami skończonymi.");
  }
  const diff = Math.round(capitalNeedPln - deathSumPln);
  const text = `Suma na wypadek śmierci: ${Math.round(deathSumPln)} PLN. Wynik Twojego kalkulatora potrzeb: ${Math.round(capitalNeedPln)} PLN. Różnica: ${diff} PLN.`;
  const lint = lintKnfIdd(text);
  if (!lint.ok) {
    throw new Error(`Naruszenie neutralności KNF/IDD w szablonie luki: ${lint.violations.join(", ")}`);
  }
  return text;
}

/**
 * Neutral insurer sorter (strictly alphabetical PL or preserving user order).
 * Rejects `"score"`, `"rank"`, or any evaluative sort mode (FAIL-CLOSED).
 * @template {{ nazwa?: string, name?: string }} T
 * @param {T[]} items
 * @param {"alpha" | "user"} [mode]
 * @returns {T[]}
 */
export function sortInsurersNeutral(items, mode = "alpha") {
  if (mode !== "alpha" && mode !== "user") {
    throw new RangeError(`Zabroniony tryb sortowania TU (KNF/IDD FAIL-CLOSED): "${mode}". Dozwolone: "alpha" lub "user".`);
  }
  if (!Array.isArray(items)) return [];
  if (mode === "user") return [...items];
  return [...items].sort((a, b) =>
    String(a?.nazwa ?? a?.name ?? "").localeCompare(String(b?.nazwa ?? b?.name ?? ""), "pl"),
  );
}

/**
 * Formats a factual OWU field entry; missing citations return `"brak danych w OWU"`.
 * @param {{ paramName: string, value?: string | null, page?: number | null, paragraph?: string | null, versionDate?: string | null }} entry
 */
export function formatOwuFact({ paramName, value, page, paragraph, versionDate }) {
  if (!value || !versionDate || (!page && !paragraph)) {
    return { status: "BRAK_DANYCH", label: `${paramName}: brak danych w OWU` };
  }
  const loc = [page ? `str. ${page}` : null, paragraph ? `§ ${paragraph}` : null, `wersja ${versionDate}`]
    .filter(Boolean)
    .join(", ");
  const text = `${paramName}: ${value} (${loc})`;
  const lint = lintKnfIdd(text);
  if (!lint.ok) {
    return { status: "BLAD_IDD", label: `${paramName}: zablokowano treść ocenną (${lint.violations.join(", ")})` };
  }
  return { status: "ZWERYFIKOWANE", label: text };
}

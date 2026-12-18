/**
 * Local zero-dependency TVM / capital need & net withdrawal math (Arca Tutela | plan.paulmardo.pl).
 */

export const UKNF_NEUTRAL_DISCLAIMER =
  "Symulacja matematyczna wyłącznie informacyjna. Nie stanowi doradztwa inwestycyjnego ani gwarancji trwałości kapitału.";

/**
 * Family capital need calculation.
 * Formula: `Math.max(300_000, income * 12 * supportYears + liabilities - wealth)`.
 * @param {{ income: number, supportYears: number, liabilities?: number, wealth?: number }} input
 * @returns {number | { error: string }}
 */
export function obliczPotrzebeKapitalowa({ income, supportYears, liabilities = 0, wealth = 0 } = {}) {
  if (!Number.isFinite(income) || income <= 0 || !Number.isInteger(supportYears) || supportYears <= 0) {
    return { error: "Błędne dane wejściowe: dochód i lata wsparcia muszą być liczbami dodatnimi." };
  }
  if (!Number.isFinite(liabilities) || liabilities < 0 || !Number.isFinite(wealth) || wealth < 0) {
    return { error: "Błędne dane wejściowe: zobowiązania i majątek nie mogą być ujemne." };
  }
  return Math.max(300_000, Math.round(income * 12 * supportYears + liabilities - wealth));
}

/**
 * Compound portfolio projection.
 * @param {number} startPortfolio
 * @param {number} monthlyContrib
 * @param {number} years
 * @param {number} [monthlyRate]
 * @returns {{ year: number, value: number }[]}
 */
export function projectPortfolio(startPortfolio, monthlyContrib, years, monthlyRate = 0.004) {
  const safeYears = Number.isFinite(years) ? Math.max(0, Math.min(80, Math.round(years))) : 0;
  const safeContrib = Number.isFinite(monthlyContrib) ? Math.max(0, monthlyContrib) : 0;
  let p = Number.isFinite(startPortfolio) ? Math.max(0, startPortfolio) : 0;
  const r = Number.isFinite(monthlyRate) ? monthlyRate : 0.004;
  const data = [{ year: 0, value: Math.round(p) }];
  for (let y = 1; y <= safeYears; y++) {
    for (let m = 0; m < 12; m++) p = (p + safeContrib) * (1 + r);
    data.push({ year: y, value: Math.round(Math.max(0, p)) });
  }
  return data;
}

/**
 * Net `3.5–4%` withdrawal simulation applying `sprzedazBrutto = potrzebaNetto / (1 - 0.19 * gainShare)`.
 * Never accepts risk-profile questionnaires or picks financial instruments (UKNF compliance).
 * @param {{ portfolioPln: number, annualRate?: number, gainShare?: number, years?: number, inflation?: number, annualReturn?: number, annualCostRate?: number }} input
 */
export function simulateNetWithdrawal({
  portfolioPln,
  annualRate = 0.035,
  gainShare = 0.4,
  years = 25,
  inflation = 0.03,
  annualReturn = 0.05,
  annualCostRate = 0.002,
} = {}) {
  if (
    !Number.isFinite(portfolioPln) ||
    portfolioPln <= 0 ||
    !Number.isFinite(annualRate) ||
    annualRate <= 0 ||
    annualRate > 0.2 ||
    !Number.isFinite(gainShare) ||
    gainShare < 0 ||
    gainShare > 1 ||
    !Number.isInteger(years) ||
    years < 1 ||
    years > 60
  ) {
    return { error: "Nieprawidłowe parametry symulacji wypłat." };
  }

  const taxMultiplier = 1 - 0.19 * gainShare;
  const netYear1 = portfolioPln * annualRate;
  const grossYear1 = netYear1 / taxMultiplier;
  let capital = portfolioPln;
  let depletedYear = null;
  const schedule = [];

  for (let y = 1; y <= years; y++) {
    const netTarget = netYear1 * Math.pow(1 + inflation, y - 1);
    const grossNeeded = netTarget / taxMultiplier;
    // Apply fee + investment return, with conservative year-1..2 stress note if real return <= 0
    const netReturnRate = annualReturn - annualCostRate;
    capital = capital * (1 + netReturnRate) - grossNeeded;
    if (capital <= 0 && depletedYear === null) {
      depletedYear = y;
      capital = 0;
    }
    schedule.push({
      year: y,
      netWithdrawalPln: Math.round(netTarget),
      grossSalePln: Math.round(grossNeeded),
      estimatedTaxPln: Math.round(grossNeeded - netTarget),
      endCapitalPln: Math.round(capital),
    });
  }

  const realReturn = annualReturn - annualCostRate - inflation;
  return {
    netYear1Pln: Math.round(netYear1),
    grossYear1Pln: Math.round(grossYear1),
    effectiveTaxRatePct: Number(((1 - netYear1 / grossYear1) * 100).toFixed(2)),
    depletedYear,
    endingCapitalPln: Math.round(capital),
    sequenceRiskWarning:
      realReturn < 0.02 || depletedYear !== null
        ? "Wysoka wrażliwość na kolejność stóp zwrotu (niski realny zwrot po inflacji i kosztach)."
        : "Symulacja wrażliwa na spadki na starcie wypłat.",
    schedule,
    disclaimer: UKNF_NEUTRAL_DISCLAIMER,
  };
}

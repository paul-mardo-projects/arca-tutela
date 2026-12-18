/**
 * Grief-mode readability lint (`<= 15 words per sentence`, zero `—`/`–`) & legal freshness checker.
 */

export const MAX_WORDS_PER_SENTENCE = 15;

/**
 * Splits text into sentences and verifies grief-mode readability invariants.
 * @param {string | string[]} input
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function lintGriefCopy(input) {
  const strings = Array.isArray(input) ? input : [String(input ?? "")];
  const errors = [];

  for (const text of strings) {
    const str = String(text ?? "");
    if (/[—–]/.test(str)) {
      errors.push(`Zakazany myślnik typograficzny (—/–) w tekście: "${str}"`);
    }
    const sentences = str
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sentence of sentences) {
      const words = sentence.split(/\s+/).filter(Boolean);
      if (words.length > MAX_WORDS_PER_SENTENCE) {
        errors.push(`Zdanie ma ${words.length} słów (limit ${MAX_WORDS_PER_SENTENCE}): "${sentence}"`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Checks freshness metadata (`stanNaDzien`) of legal/domain items against `now`.
 * @param {Array<{ title?: string, stanNaDzien?: string }>} items
 * @param {Date} [now]
 * @param {number} [maxAgeDays]
 */
export function checkFreshness(items, now = new Date(), maxAgeDays = 365) {
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return (Array.isArray(items) ? items : []).map((item) => {
    const verifiedAt = item?.stanNaDzien ? new Date(item.stanNaDzien) : null;
    if (!verifiedAt || Number.isNaN(verifiedAt.getTime())) {
      return { ...item, stale: true, notice: "Brak daty weryfikacji: może być nieaktualne." };
    }
    const ageDays = Math.floor((nowMs - verifiedAt.getTime()) / 86_400_000);
    const stale = ageDays > maxAgeDays;
    return {
      ...item,
      ageDays,
      stale,
      notice: stale ? `Zweryfikowano ${ageDays} dni temu: może być nieaktualne.` : null,
    };
  });
}

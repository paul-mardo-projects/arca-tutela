import crypto from "node:crypto";

/**
 * Offline OWU catalog snapshot verifier & policy matcher (one-way import, ZERO network calls).
 * Verifies SHA-256 digest of a downloaded public OWU catalog manifest before matching by version date.
 * @param {string | Record<string, unknown>} snapshotInput
 * @param {string} expectedSha256
 * @param {{ typProduktu?: string, owuSymbol?: string, owuVersionDate?: string }} policy
 */
export function verifyAndMatchSnapshot(snapshotInput, expectedSha256, policy = {}) {
  const rawString = typeof snapshotInput === "string" ? snapshotInput : JSON.stringify(snapshotInput);
  const actualHash = crypto.createHash("sha256").update(rawString, "utf8").digest("hex");
  if (!expectedSha256 || actualHash.toLowerCase() !== String(expectedSha256).toLowerCase()) {
    return {
      ok: false,
      status: "INTEGRITY_MISMATCH",
      reason: "Odrzucono migawkę katalogu OWU: niezgodna suma SHA-256 (FAIL-CLOSED).",
    };
  }

  let parsed;
  try {
    parsed = typeof snapshotInput === "string" ? JSON.parse(snapshotInput) : snapshotInput;
  } catch {
    return { ok: false, status: "INVALID_JSON", reason: "Uszkodzony JSON migawki OWU." };
  }

  const entries = Array.isArray(parsed?.entries) ? parsed.entries : [];
  const policyDate = policy?.owuVersionDate ? new Date(policy.owuVersionDate) : null;
  if (!policyDate || Number.isNaN(policyDate.getTime())) {
    return { ok: false, status: "MISSING_POLICY_DATE", reason: "Brak daty zawarcia/wersji OWU do lokalnego dopasowania." };
  }

  const matches = entries.filter((item) => {
    if (policy.typProduktu && item.typProduktu !== policy.typProduktu) return false;
    if (policy.owuSymbol && item.owuSymbol && item.owuSymbol !== policy.owuSymbol) return false;
    const from = item.validFrom ? new Date(item.validFrom) : null;
    const to = item.validTo ? new Date(item.validTo) : null;
    if (from && policyDate < from) return false;
    if (to && policyDate > to) return false;
    return true;
  });

  if (matches.length === 0) {
    return { ok: true, status: "NO_MATCH", matches: [] };
  }
  return { ok: true, status: "MATCHED_OFFLINE", matches };
}

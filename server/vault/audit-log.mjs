import crypto from "node:crypto";

export const GENESIS_HASH = "0".repeat(64);

/**
 * Deterministic canonical JSON serialization (RFC 8785-style sorted object keys).
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

function hmacHex(key, text) {
  return crypto.createHmac("sha256", key).update(text, "utf8").digest("hex");
}

function computeEntryHash(auditHmacKey, prevHash, payload) {
  return hmacHex(auditHmacKey, `${prevHash}|${canonicalJson(payload)}`);
}

/**
 * Appends a tamper-evident keyed-HMAC audit log entry.
 * Stores strictly non-PII event metadata + keyed digest (zero raw personal identifiers or passwords).
 * @param {Array<object>} entries
 * @param {Buffer} auditHmacKey
 * @param {{ eventType: string, entityType?: string | null, vaultRevision: number, ts: string, meta?: object }} event
 */
export function appendAuditEntry(entries, auditHmacKey, event) {
  if (!Buffer.isBuffer(auditHmacKey) || auditHmacKey.length !== 32) {
    throw new Error("Klucz HMAC dziennika zdarzeń musi mieć 32 bajty.");
  }
  const list = Array.isArray(entries) ? [...entries] : [];
  const prev = list.length > 0 ? list[list.length - 1] : null;
  const prevHash = prev ? prev.entryHash : GENESIS_HASH;
  const seq = prev ? prev.seq + 1 : 1;

  const metaClean = event.meta && typeof event.meta === "object" ? event.meta : {};
  const payloadHmac = hmacHex(auditHmacKey, canonicalJson(metaClean));
  const payload = {
    seq,
    ts: String(event.ts),
    eventType: String(event.eventType),
    entityType: event.entityType ? String(event.entityType) : null,
    vaultRevision: Number(event.vaultRevision ?? 0),
    payloadHmac,
  };
  const entryHash = computeEntryHash(auditHmacKey, prevHash, payload);
  list.push({ ...payload, prevHash, entryHash });
  return list;
}

/**
 * Verifies integrity, ordering, and completeness of the entire keyed-HMAC audit chain.
 * Fail-closed: returns `valid: false` on any modification, deletion, reordering, or wrong key.
 * @param {Array<object>} entries
 * @param {Buffer} auditHmacKey
 */
export function verifyAuditChain(entries, auditHmacKey) {
  if (!Buffer.isBuffer(auditHmacKey) || auditHmacKey.length !== 32) {
    return { valid: false, count: 0, headHash: GENESIS_HASH, lastEventAt: null, error: "INVALID_AUDIT_KEY" };
  }
  if (!Array.isArray(entries)) {
    return { valid: false, count: 0, headHash: GENESIS_HASH, lastEventAt: null, error: "INVALID_AUDIT_FORMAT" };
  }

  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    if (!e || typeof e !== "object") {
      return { valid: false, count: entries.length, headHash: expectedPrev, lastEventAt: null, error: `CORRUPT_ENTRY_${i + 1}` };
    }
    if (e.seq !== i + 1 || e.prevHash !== expectedPrev) {
      return { valid: false, count: entries.length, headHash: expectedPrev, lastEventAt: null, error: `CHAIN_BREAK_${i + 1}` };
    }
    const payload = {
      seq: e.seq,
      ts: e.ts,
      eventType: e.eventType,
      entityType: e.entityType ?? null,
      vaultRevision: e.vaultRevision,
      payloadHmac: e.payloadHmac,
    };
    const expectedHash = computeEntryHash(auditHmacKey, e.prevHash, payload);
    const actualBuf = Buffer.from(String(e.entryHash ?? ""), "hex");
    const expectedBuf = Buffer.from(expectedHash, "hex");
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return { valid: false, count: entries.length, headHash: expectedPrev, lastEventAt: null, error: `HMAC_MISMATCH_${i + 1}` };
    }
    expectedPrev = e.entryHash;
  }

  const last = entries.length > 0 ? entries[entries.length - 1] : null;
  return {
    valid: true,
    count: entries.length,
    headHash: expectedPrev,
    lastEventAt: last?.ts ?? null,
  };
}

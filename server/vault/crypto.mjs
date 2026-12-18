import crypto from "node:crypto";

/** Hard OWASP minimum parameters for Argon2id & fallback protection. */
export const MIN_ARGON2_MEMORY_KIB = 19_456;
export const MIN_ARGON2_PASSES = 2;
export const MIN_ARGON2_PARALLELISM = 1;
/** Recommended default profile for newly initialized vaults (backward compatible with MIN_ARGON2_*). */
export const DEFAULT_ARGON2_MEMORY_KIB = 65_536;
export const DEFAULT_ARGON2_PASSES = 3;
export const DEFAULT_ARGON2_PARALLELISM = 1;
export const SUBKEY_INFOS = Object.freeze({
  A: "arca-tutela/v1/layer-A",
  B: "arca-tutela/v1/layer-B",
  B9: "arca-tutela/v1/layer-B9",
  ART10: "arca-tutela/v1/layer-ART10",
  AUDIT_HMAC: "arca-tutela/v1/audit-hmac",
});

/** Error thrown for cryptographic validation, KDF policy, or AEAD integrity failures. */
export class CryptoPolicyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "CryptoPolicyError";
    this.code = code;
  }
}

/**
 * Derives a 32-byte key via Node 24 native `crypto.argon2Sync("argon2id", ...)`.
 * Refuses parameters weaker than OWASP minimums.
 * @param {string | Buffer} passphrase
 * @param {Buffer} salt16
 * @param {{ memory?: number, passes?: number, parallelism?: number }} [params]
 * @returns {Buffer}
 */
export function deriveKeyArgon2id(passphrase, salt16, params = {}) {
  const memory = params.memory ?? DEFAULT_ARGON2_MEMORY_KIB;
  const passes = params.passes ?? DEFAULT_ARGON2_PASSES;
  const parallelism = params.parallelism ?? DEFAULT_ARGON2_PARALLELISM;

  if (!Number.isSafeInteger(memory) || memory < MIN_ARGON2_MEMORY_KIB) {
    throw new CryptoPolicyError("KDF_TOO_WEAK", `Argon2id memory (${memory} KiB) jest poniżej minimum OWASP (${MIN_ARGON2_MEMORY_KIB} KiB).`);
  }
  if (!Number.isSafeInteger(passes) || passes < MIN_ARGON2_PASSES) {
    throw new CryptoPolicyError("KDF_TOO_WEAK", `Argon2id passes (${passes}) jest poniżej minimum OWASP (${MIN_ARGON2_PASSES}).`);
  }
  if (!Number.isSafeInteger(parallelism) || parallelism < MIN_ARGON2_PARALLELISM) {
    throw new CryptoPolicyError("KDF_TOO_WEAK", `Argon2id parallelism (${parallelism}) musi wynosić >= ${MIN_ARGON2_PARALLELISM}.`);
  }
  if (!Buffer.isBuffer(salt16) || salt16.length < 16) {
    throw new CryptoPolicyError("INVALID_SALT", "Sól Argon2id musi mieć co najmniej 16 bajtów.");
  }

  const msg = Buffer.isBuffer(passphrase) ? passphrase : Buffer.from(String(passphrase).normalize("NFKC"), "utf8");
  return crypto.argon2Sync("argon2id", {
    message: msg,
    nonce: salt16,
    parallelism,
    tagLength: 32,
    memory,
    passes,
  });
}

/**
 * Derives isolated 32-byte subkeys for layers A, B, B9, and ART10 via HKDF-SHA-256.
 * @param {Buffer} masterKey
 * @returns {{ A: Buffer, B: Buffer, B9: Buffer, ART10: Buffer }}
 */
export function deriveLayerKeys(masterKey) {
  if (!Buffer.isBuffer(masterKey) || masterKey.length !== 32) {
    throw new CryptoPolicyError("INVALID_MASTER_KEY", "Klucz główny musi mieć 32 bajty.");
  }
  return {
    A: Buffer.from(crypto.hkdfSync("sha256", masterKey, Buffer.alloc(0), Buffer.from(SUBKEY_INFOS.A, "utf8"), 32)),
    B: Buffer.from(crypto.hkdfSync("sha256", masterKey, Buffer.alloc(0), Buffer.from(SUBKEY_INFOS.B, "utf8"), 32)),
    B9: Buffer.from(crypto.hkdfSync("sha256", masterKey, Buffer.alloc(0), Buffer.from(SUBKEY_INFOS.B9, "utf8"), 32)),
    ART10: Buffer.from(crypto.hkdfSync("sha256", masterKey, Buffer.alloc(0), Buffer.from(SUBKEY_INFOS.ART10, "utf8"), 32)),
    AUDIT_HMAC: Buffer.from(crypto.hkdfSync("sha256", masterKey, Buffer.alloc(0), Buffer.from(SUBKEY_INFOS.AUDIT_HMAC, "utf8"), 32)),
  };
}

/**
 * Wraps a 32-byte secret key using AES-256-GCM with fresh 12-byte random nonce and context AAD.
 * @param {Buffer} wrappingKey
 * @param {Buffer} targetKey
 * @param {string} slotContext
 */
export function wrapKey(wrappingKey, targetKey, slotContext) {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", wrappingKey, nonce);
  cipher.setAAD(Buffer.from(slotContext, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(targetKey), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    alg: "AES-256-GCM",
    nonce: nonce.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

/**
 * Unwraps a wrapped 32-byte secret key using AES-256-GCM.
 * @param {Buffer} wrappingKey
 * @param {{ alg: string, nonce: string, tag: string, ciphertext: string }} slot
 * @param {string} slotContext
 * @returns {Buffer}
 */
export function unwrapKey(wrappingKey, slot, slotContext) {
  if (!slot || slot.alg !== "AES-256-GCM") {
    throw new CryptoPolicyError("INVALID_SLOT", "Niepoprawny format slotu klucza.");
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", wrappingKey, Buffer.from(slot.nonce, "base64"));
  decipher.setAAD(Buffer.from(slotContext, "utf8"));
  decipher.setAuthTag(Buffer.from(slot.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(slot.ciphertext, "base64")), decipher.final()]);
}

/**
 * Encrypts a JSON record using AES-256-GCM bound via AAD to `arca-tutela/v1:<recordId>:<layer>`.
 * @param {Buffer} layerKey
 * @param {unknown} payloadObj
 * @param {{ recordId: string, layer: string }} ctx
 */
export function encryptRecord(layerKey, payloadObj, { recordId, layer }) {
  const nonce = crypto.randomBytes(12);
  const aad = Buffer.from(`arca-tutela/v1:${recordId}:${layer}`, "utf8");
  const cipher = crypto.createCipheriv("aes-256-gcm", layerKey, nonce);
  cipher.setAAD(aad);
  const plain = Buffer.from(JSON.stringify(payloadObj), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: "AES-256-GCM",
    recordId,
    layer,
    nonce: nonce.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

/**
 * Decrypts and authenticates an encrypted record envelope. Rejects tampering or AAD swap.
 * @param {Buffer} layerKey
 * @param {{ v: number, alg: string, recordId: string, layer: string, nonce: string, tag: string, ciphertext: string }} envelope
 * @param {{ recordId: string, layer: string }} expectedCtx
 */
export function decryptRecord(layerKey, envelope, { recordId, layer }) {
  if (!envelope || envelope.v !== 1 || envelope.alg !== "AES-256-GCM") {
    throw new CryptoPolicyError("INVALID_ENVELOPE", "Nieobsługiwana koperta szyfrowana.");
  }
  const aad = Buffer.from(`arca-tutela/v1:${recordId}:${layer}`, "utf8");
  const decipher = crypto.createDecipheriv("aes-256-gcm", layerKey, Buffer.from(envelope.nonce, "base64"));
  decipher.setAAD(aad);
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
  let plain;
  try {
    plain = Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "base64")), decipher.final()]);
  } catch {
    throw new CryptoPolicyError("DECRYPT_AUTH_FAILED", `Błąd integralności rekordu ${recordId} w warstwie ${layer}.`);
  }
  return JSON.parse(plain.toString("utf8"));
}

/**
 * Splits a 32-byte recovery key into 2-of-2 XOR shares (`share1`, `share2`).
 * @param {Buffer} keyBuf
 * @returns {[string, string]}
 */
export function splitRecovery2of2(keyBuf) {
  if (!Buffer.isBuffer(keyBuf) || keyBuf.length !== 32) {
    throw new CryptoPolicyError("INVALID_KEY_LENGTH", "Klucz do podziału musi mieć 32 bajty.");
  }
  const s1 = crypto.randomBytes(32);
  const s2 = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) s2[i] = keyBuf[i] ^ s1[i];
  return [`arcatutela-r2of2-1:${s1.toString("hex")}`, `arcatutela-r2of2-2:${s2.toString("hex")}`];
}

/**
 * Combines 2-of-2 shares back into the original 32-byte recovery key.
 * @param {string} share1
 * @param {string} share2
 * @returns {Buffer}
 */
export function combineRecovery2of2(share1, share2) {
  const b1 = Buffer.from(String(share1).replace(/^arcatutela-r2of2-\d:/, ""), "hex");
  const b2 = Buffer.from(String(share2).replace(/^arcatutela-r2of2-\d:/, ""), "hex");
  if (b1.length !== 32 || b2.length !== 32) {
    throw new CryptoPolicyError("INVALID_SHARE", "Nieprawidłowa długość udziału 2-z-2.");
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) out[i] = b1[i] ^ b2[i];
  return out;
}

// GF(256) arithmetic with AES irreducible polynomial x^8 + x^4 + x^3 + x + 1 (0x11b)
function gfMul(a, b) {
  let res = 0;
  let aa = a;
  let bb = b;
  for (let i = 0; i < 8; i++) {
    if (bb & 1) res ^= aa;
    const hi = aa & 0x80;
    aa = (aa << 1) & 0xff;
    if (hi) aa ^= 0x1b;
    bb >>= 1;
  }
  return res;
}

function gfInv(a) {
  if (a === 0) throw new CryptoPolicyError("GF_ZERO_DIV", "Dzielenie przez zero w GF(256).");
  // Fermat's Little Theorem: a^254 in GF(2^8)
  let res = 1;
  let base = a;
  let exp = 254;
  while (exp > 0) {
    if (exp & 1) res = gfMul(res, base);
    base = gfMul(base, base);
    exp >>= 1;
  }
  return res;
}

/**
 * Splits a 32-byte recovery key into 2-of-3 Shamir Secret Sharing shares over GF(256).
 * Any 2 of the 3 shares reconstruct the exact 32-byte key.
 * @param {Buffer} keyBuf
 * @returns {[string, string, string]}
 */
export function splitRecovery2of3(keyBuf) {
  if (!Buffer.isBuffer(keyBuf) || keyBuf.length !== 32) {
    throw new CryptoPolicyError("INVALID_KEY_LENGTH", "Klucz do podziału musi mieć 32 bajty.");
  }
  const slopes = crypto.randomBytes(32);
  const shares = [1, 2, 3].map((x) => {
    const out = Buffer.alloc(32);
    for (let i = 0; i < 32; i++) {
      // f(x) = secret + a1 * x in GF(256)
      out[i] = keyBuf[i] ^ gfMul(slopes[i], x);
    }
    return `arcatutela-r2of3-${x}:${out.toString("hex")}`;
  });
  return /** @type {[string, string, string]} */ (shares);
}

/**
 * Combines any 2 (or 3) distinct 2-of-3 shares via Lagrange interpolation at x = 0 in GF(256).
 * @param {string[]} shares
 * @returns {Buffer}
 */
export function combineRecovery2of3(shares) {
  if (!Array.isArray(shares) || shares.length < 2) {
    throw new CryptoPolicyError("INSUFFICIENT_SHARES", "Wymagane są co najmniej 2 udziały z 3.");
  }
  const parsed = shares.slice(0, 2).map((s) => {
    const m = /^arcatutela-r2of3-([123]):([0-9a-f]{64})$/i.exec(String(s).trim());
    if (!m) throw new CryptoPolicyError("INVALID_SHARE", "Nieprawidłowy format udziału 2-z-3.");
    return { x: Number(m[1]), y: Buffer.from(m[2], "hex") };
  });
  if (parsed[0].x === parsed[1].x) {
    throw new CryptoPolicyError("DUPLICATE_SHARE", "Udziały muszą pochodzić od dwóch różnych depozytariuszy.");
  }
  const [p0, p1] = parsed;
  // At x = 0: l0(0) = x1 / (x1 ^ x0), l1(0) = x0 / (x0 ^ x1)
  const denom = p0.x ^ p1.x;
  const l0 = gfMul(p1.x, gfInv(denom));
  const l1 = gfMul(p0.x, gfInv(denom));
  const out = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) {
    out[i] = gfMul(p0.y[i], l0) ^ gfMul(p1.y[i], l1);
  }
  return out;
}

/**
 * Splits a 32-byte key into parametric `threshold`-of-`total` Shamir shares over GF(256).
 * @param {Buffer} keyBuf
 * @param {number} threshold
 * @param {number} total
 * @returns {string[]}
 */
export function splitRecoveryKofN(keyBuf, threshold, total) {
  if (!Buffer.isBuffer(keyBuf) || keyBuf.length !== 32) {
    throw new CryptoPolicyError("INVALID_KEY_LENGTH", "Klucz do podziału musi mieć 32 bajty.");
  }
  if (!Number.isInteger(threshold) || !Number.isInteger(total) || threshold < 2 || threshold > total || total > 16) {
    throw new CryptoPolicyError(
      "INVALID_SHAMIR_PARAMS",
      `Nieprawidłowe parametry Shamira ${threshold}-z-${total}. Wymagane: 2 <= K <= N <= 16.`,
    );
  }
  const coeffs = Array.from({ length: threshold - 1 }, () => crypto.randomBytes(32));
  const shares = [];
  for (let x = 1; x <= total; x += 1) {
    const out = Buffer.alloc(32);
    for (let byteIdx = 0; byteIdx < 32; byteIdx += 1) {
      let acc = 0;
      for (let d = coeffs.length - 1; d >= 0; d -= 1) {
        acc = gfMul(acc ^ coeffs[d][byteIdx], x);
      }
      out[byteIdx] = keyBuf[byteIdx] ^ acc;
    }
    shares.push(`arcatutela-rkofn-${threshold}of${total}-${x}:${out.toString("hex")}`);
  }
  return shares;
}

/**
 * Combines >= `threshold` distinct parametric Shamir shares via Lagrange interpolation at x = 0 in GF(256).
 * @param {string[]} shares
 * @returns {Buffer}
 */
export function combineRecoveryKofN(shares) {
  if (!Array.isArray(shares) || shares.length < 2) {
    throw new CryptoPolicyError("INSUFFICIENT_SHARES", "Wymagane są co najmniej K udziałów Shamira.");
  }
  const parsed = [];
  let expectedThreshold = null;
  let expectedTotal = null;
  const seenX = new Set();

  for (const s of shares) {
    const m = /^arcatutela-rkofn-(\d+)of(\d+)-(\d+):([0-9a-f]{64})$/i.exec(String(s).trim());
    if (!m) {
      throw new CryptoPolicyError("INVALID_SHARE", "Nieprawidłowy format udziału K-z-N.");
    }
    const threshold = Number(m[1]);
    const total = Number(m[2]);
    const x = Number(m[3]);
    if (threshold < 2 || threshold > total || total > 16 || x < 1 || x > total) {
      throw new CryptoPolicyError("INVALID_SHAMIR_PARAMS", "Niepoprawne parametry udziału K-z-N.");
    }
    if (expectedThreshold === null) {
      expectedThreshold = threshold;
      expectedTotal = total;
    } else if (threshold !== expectedThreshold || total !== expectedTotal) {
      throw new CryptoPolicyError("MISMATCHED_SHARES", "Udziały pochodzą z różnych schematów K-z-N.");
    }
    if (seenX.has(x)) {
      throw new CryptoPolicyError("DUPLICATE_SHARE", "Udziały muszą pochodzić od różnych depozytariuszy.");
    }
    seenX.add(x);
    parsed.push({ x, y: Buffer.from(m[4], "hex") });
  }

  if (parsed.length < expectedThreshold) {
    throw new CryptoPolicyError(
      "INSUFFICIENT_SHARES",
      `Wymagane są co najmniej ${expectedThreshold} z ${expectedTotal} udziałów (podano ${parsed.length}).`,
    );
  }

  const pts = parsed.slice(0, expectedThreshold);
  const out = Buffer.alloc(32);
  for (let i = 0; i < pts.length; i += 1) {
    let lagrangeAtZero = 1;
    for (let j = 0; j < pts.length; j += 1) {
      if (i === j) continue;
      const num = pts[j].x;
      const denom = pts[j].x ^ pts[i].x;
      lagrangeAtZero = gfMul(lagrangeAtZero, gfMul(num, gfInv(denom)));
    }
    for (let byteIdx = 0; byteIdx < 32; byteIdx += 1) {
      out[byteIdx] ^= gfMul(pts[i].y[byteIdx], lagrangeAtZero);
    }
  }
  return out;
}

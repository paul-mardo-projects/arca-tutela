import crypto from "node:crypto";

const AGE_VERSION_LINE = "age-encryption.org/v1";
const SCRYPT_LABEL = Buffer.from("age-encryption.org/v1/scrypt", "utf8");
const HEADER_INFO = Buffer.from("header", "utf8");
const PAYLOAD_INFO = Buffer.from("payload", "utf8");
const CHUNK_SIZE = 65_536;
const TAG_SIZE = 16;

export const MIN_AGE_SCRYPT_LOG_N = 14;
export const DEFAULT_AGE_SCRYPT_LOG_N = 17;

/** Error thrown on age v1 format, KDF parameter, MAC, or STREAM chunk failures. */
export class AgeFormatError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "AgeFormatError";
    this.code = code;
  }
}

function b64NoPad(buf) {
  return buf.toString("base64").replace(/=+$/g, "");
}

function decodeStrictB64NoPad(str) {
  if (typeof str !== "string" || !/^[A-Za-z0-9+/]*$/.test(str) || str.length % 4 === 1) {
    throw new AgeFormatError("INVALID_BASE64", "Nieprawidłowe kodowanie Base64 w nagłówku age.");
  }
  const padLen = (4 - (str.length % 4)) % 4;
  const decoded = Buffer.from(str + "=".repeat(padLen), "base64");
  if (b64NoPad(decoded) !== str) {
    throw new AgeFormatError("NON_CANONICAL_BASE64", "Niekanoniczne kodowanie Base64 w nagłówku age.");
  }
  return decoded;
}

function wrap64(str) {
  const lines = [];
  for (let i = 0; i < str.length; i += 64) lines.push(str.slice(i, i + 64));
  if (str.length % 64 === 0) lines.push("");
  return lines.join("\n");
}

function deriveScryptWrappingKey(passphraseBuf, salt16, logN) {
  if (!Number.isSafeInteger(logN) || logN < MIN_AGE_SCRYPT_LOG_N || logN > 22) {
    throw new AgeFormatError("INVALID_LOG_N", `Parametr scrypt logN (${logN}) musi mieścić się w [14, 22].`);
  }
  const N = 1 << logN;
  const r = 8;
  const p = 1;
  const maxmem = Math.max(256 * 1024 * 1024, 256 * r * N);
  const ctxSalt = Buffer.concat([SCRYPT_LABEL, salt16]);
  return crypto.scryptSync(passphraseBuf, ctxSalt, 32, { N, r, p, maxmem });
}

function chachaSeal(key, nonce12, plaintext) {
  const cipher = crypto.createCipheriv("chacha20-poly1305", key, nonce12, { authTagLength: TAG_SIZE });
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([enc, cipher.getAuthTag()]);
}

function chachaOpen(key, nonce12, sealed) {
  if (sealed.length < TAG_SIZE) {
    throw new AgeFormatError("TRUNCATED_CHUNK", "Uszkodzony lub ucięty blok danych age.");
  }
  const ct = sealed.subarray(0, sealed.length - TAG_SIZE);
  const tag = sealed.subarray(sealed.length - TAG_SIZE);
  const decipher = crypto.createDecipheriv("chacha20-poly1305", key, nonce12, { authTagLength: TAG_SIZE });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

function makeStreamNonce(counter, isFinal) {
  const nonce = Buffer.alloc(12, 0);
  nonce.writeBigUInt64BE(BigInt(counter), 3);
  nonce[11] = isFinal ? 0x01 : 0x00;
  return nonce;
}

/**
 * Encrypts plaintext into the open `age-encryption.org/v1` scrypt passphrase format.
 * Compatible with standalone `age -d` tools for 15-year offline recovery.
 * @param {Buffer | string} plaintext
 * @param {string | Buffer} passphrase
 * @param {{ logN?: number }} [opts]
 * @returns {Buffer}
 */
export function encryptAgeScrypt(plaintext, passphrase, { logN = DEFAULT_AGE_SCRYPT_LOG_N } = {}) {
  const plainBuf = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(String(plaintext), "utf8");
  const passBuf = Buffer.isBuffer(passphrase) ? passphrase : Buffer.from(String(passphrase), "utf8");
  if (passBuf.length === 0) {
    throw new AgeFormatError("EMPTY_PASSPHRASE", "Hasło archiwum age nie może być puste.");
  }

  const fileKey = crypto.randomBytes(16);
  const salt16 = crypto.randomBytes(16);
  const wrapKey = deriveScryptWrappingKey(passBuf, salt16, logN);
  const wrappedFileKey = chachaSeal(wrapKey, Buffer.alloc(12, 0), fileKey);

  const headerWithoutMac = [
    AGE_VERSION_LINE,
    `-> scrypt ${b64NoPad(salt16)} ${logN}`,
    wrap64(b64NoPad(wrappedFileKey)),
    "---",
  ].join("\n");

  const hmacKey = Buffer.from(crypto.hkdfSync("sha256", fileKey, Buffer.alloc(0), HEADER_INFO, 32));
  const mac = crypto.createHmac("sha256", hmacKey).update(Buffer.from(headerWithoutMac, "ascii")).digest();
  const headerBuf = Buffer.from(`${headerWithoutMac} ${b64NoPad(mac)}\n`, "ascii");

  const payloadNonce = crypto.randomBytes(16);
  const payloadKey = Buffer.from(crypto.hkdfSync("sha256", fileKey, payloadNonce, PAYLOAD_INFO, 32));

  const chunks = [headerBuf, payloadNonce];
  if (plainBuf.length === 0) {
    chunks.push(chachaSeal(payloadKey, makeStreamNonce(0, true), Buffer.alloc(0)));
  } else {
    let offset = 0;
    let counter = 0;
    while (offset < plainBuf.length) {
      const end = Math.min(offset + CHUNK_SIZE, plainBuf.length);
      const isFinal = end === plainBuf.length;
      const slice = plainBuf.subarray(offset, end);
      chunks.push(chachaSeal(payloadKey, makeStreamNonce(counter, isFinal), slice));
      offset = end;
      counter += 1;
    }
  }
  return Buffer.concat(chunks);
}

/**
 * Decrypts and verifies an `age-encryption.org/v1` scrypt-encrypted buffer.
 * Verifies header MAC (timing-safe) and STREAM chunk boundaries/truncation.
 * @param {Buffer} ageBuf
 * @param {string | Buffer} passphrase
 * @returns {Buffer}
 */
export function decryptAgeScrypt(ageBuf, passphrase) {
  if (!Buffer.isBuffer(ageBuf)) {
    throw new AgeFormatError("INVALID_INPUT", "Dane wejściowe age muszą być buforem.");
  }
  const passBuf = Buffer.isBuffer(passphrase) ? passphrase : Buffer.from(String(passphrase), "utf8");

  // Find header terminator "\n--- " followed by MAC line "\n"
  const marker = Buffer.from("\n--- ", "ascii");
  const markerIdx = ageBuf.indexOf(marker);
  if (markerIdx === -1) {
    throw new AgeFormatError("INVALID_HEADER", "Brak separatora nagłówka `---` w pliku age.");
  }
  const macLineEnd = ageBuf.indexOf(0x0a, markerIdx + marker.length);
  if (macLineEnd === -1) {
    throw new AgeFormatError("INVALID_HEADER", "Brak końca linii MAC w nagłówku age.");
  }

  const headerWithMac = ageBuf.subarray(0, macLineEnd).toString("ascii");
  const macSepIdx = headerWithMac.lastIndexOf("\n--- ");
  const headerWithoutMac = headerWithMac.slice(0, macSepIdx + 4); // ends with "\n---"
  const macB64 = headerWithMac.slice(macSepIdx + 5);
  const expectedMac = decodeStrictB64NoPad(macB64);
  if (expectedMac.length !== 32) {
    throw new AgeFormatError("INVALID_MAC", "Nieprawidłowa długość MAC nagłówka age.");
  }

  const lines = headerWithoutMac.split("\n");
  if (lines[0] !== AGE_VERSION_LINE) {
    throw new AgeFormatError("UNSUPPORTED_VERSION", `Nieobsługiwana wersja age: ${lines[0]}`);
  }
  const stanzaLines = lines.slice(1, -1);
  if (stanzaLines.length < 2 || !stanzaLines[0].startsWith("-> ")) {
    throw new AgeFormatError("INVALID_STANZA", "Brak poprawnej sekcji odbiorcy age.");
  }
  const args = stanzaLines[0].slice(3).split(" ");
  if (args[0] !== "scrypt" || args.length !== 3) {
    throw new AgeFormatError("UNSUPPORTED_STANZA", `Nieobsługiwany typ odbiorcy age: ${args[0]}`);
  }
  if (!/^[1-9][0-9]*$/.test(args[2])) {
    throw new AgeFormatError("INVALID_LOG_N", "Nieprawidłowy parametr logN w nagłówku age.");
  }
  const salt16 = decodeStrictB64NoPad(args[1]);
  if (salt16.length !== 16) {
    throw new AgeFormatError("INVALID_SALT", "Sól scrypt w age musi mieć 16 bajtów.");
  }
  const logN = Number(args[2]);

  const bodyLines = stanzaLines.slice(1);
  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i];
    if (i < bodyLines.length - 1 && line.length !== 64) {
      throw new AgeFormatError("INVALID_STANZA_BODY", "Niepoprawne zawijanie linii w sekcji age.");
    }
    if (i === bodyLines.length - 1 && line.length >= 64) {
      throw new AgeFormatError("INVALID_STANZA_BODY", "Ostatnia linia sekcji age musi mieć < 64 znaków.");
    }
  }
  const wrappedFileKey = decodeStrictB64NoPad(bodyLines.join(""));
  if (wrappedFileKey.length !== 32) {
    throw new AgeFormatError("INVALID_FILE_KEY", "Nieprawidłowa długość zaszyfrowanego klucza pliku age.");
  }

  const wrapKey = deriveScryptWrappingKey(passBuf, salt16, logN);
  let fileKey;
  try {
    fileKey = chachaOpen(wrapKey, Buffer.alloc(12, 0), wrappedFileKey);
  } catch {
    throw new AgeFormatError("WRONG_PASSPHRASE", "Nieprawidłowe hasło archiwum age.");
  }
  if (fileKey.length !== 16) {
    throw new AgeFormatError("INVALID_FILE_KEY", "Odszyfrowany klucz pliku musi mieć 16 bajtów.");
  }

  const hmacKey = Buffer.from(crypto.hkdfSync("sha256", fileKey, Buffer.alloc(0), HEADER_INFO, 32));
  const actualMac = crypto.createHmac("sha256", hmacKey).update(Buffer.from(headerWithoutMac, "ascii")).digest();
  if (!crypto.timingSafeEqual(actualMac, expectedMac)) {
    throw new AgeFormatError("HEADER_MAC_MISMATCH", "Błąd integralności nagłówka age (MAC).");
  }

  const payload = ageBuf.subarray(macLineEnd + 1);
  if (payload.length < 16 + TAG_SIZE) {
    throw new AgeFormatError("TRUNCATED_PAYLOAD", "Ucięty ładunek pliku age.");
  }
  const payloadNonce = payload.subarray(0, 16);
  const cipherStream = payload.subarray(16);
  const payloadKey = Buffer.from(crypto.hkdfSync("sha256", fileKey, payloadNonce, PAYLOAD_INFO, 32));

  const out = [];
  let offset = 0;
  let counter = 0;
  const fullSealedChunkSize = CHUNK_SIZE + TAG_SIZE;

  while (offset < cipherStream.length) {
    const remaining = cipherStream.length - offset;
    const isFinal = remaining <= fullSealedChunkSize;
    const chunkLen = isFinal ? remaining : fullSealedChunkSize;
    const slice = cipherStream.subarray(offset, offset + chunkLen);
    try {
      const dec = chachaOpen(payloadKey, makeStreamNonce(counter, isFinal), slice);
      if (!isFinal && dec.length !== CHUNK_SIZE) {
        throw new AgeFormatError("INVALID_CHUNK_SIZE", "Nieprawidłowy rozmiar bloku pośredniego age.");
      }
      if (counter > 0 && isFinal && dec.length === 0) {
        throw new AgeFormatError("EMPTY_FINAL_CHUNK", "Pusty końcowy blok po pełnym bloku w strumieniu age.");
      }
      out.push(dec);
    } catch (err) {
      if (err instanceof AgeFormatError) throw err;
      throw new AgeFormatError("CHUNK_AUTH_FAILED", "Niepowodzenie weryfikacji bloku STREAM (błąd danych lub ucięcie).");
    }
    offset += chunkLen;
    counter += 1;
    if (isFinal) break;
  }

  if (counter === 0 || offset !== cipherStream.length) {
    throw new AgeFormatError("TRAILING_BYTES", "Nieprzetworzone bajty po zakończeniu strumienia age.");
  }
  return Buffer.concat(out);
}

/**
 * Serializes, digests, and encrypts a full Arca Tutela archival package into `age v1`.
 * @param {{ vaultRevision: number, records: Record<string, Array<Record<string, unknown>>> }} decryptedVault
 * @param {string | Buffer} archivePassphrase
 * @param {{ exportedAt: string, logN?: number }} opts
 * @returns {Buffer}
 */
export function buildArchivalPackage(decryptedVault, archivePassphrase, { exportedAt, logN = DEFAULT_AGE_SCRYPT_LOG_N }) {
  const canonicalRecords = JSON.stringify(decryptedVault.records ?? {});
  const manifestSha256 = crypto.createHash("sha256").update(canonicalRecords, "utf8").digest("hex");
  const pkg = {
    format: "arca-tutela-archive/v1",
    vaultRevision: decryptedVault.vaultRevision ?? 1,
    exportedAt,
    manifestSha256,
    readme: [
      "INSTRUKCJA ODTWORZENIA ARCHIWUM ARCA TUTELA (BEZ NODE.JS I BEZ APLIKACJI):",
      "1. Zainstaluj referencyjne narzedzie age (https://age-encryption.org).",
      "2. Uruchom: age -d nazwa-archiwum.age > archiwum.json",
      "3. Zweryfikuj pole manifestSha256 wobec sekcji records oraz przejrzyj dane w dowolnym edytorze UTF-8.",
    ].join("\n"),
    records: decryptedVault.records ?? {},
  };
  return encryptAgeScrypt(Buffer.from(JSON.stringify(pkg, null, 2), "utf8"), archivePassphrase, { logN });
}

/**
 * Decrypts and validates an Arca Tutela `age v1` archive buffer and verifies its SHA-256 manifest.
 * @param {Buffer} ageBuffer
 * @param {string | Buffer} archivePassphrase
 */
export function parseArchivalPackage(ageBuffer, archivePassphrase) {
  const raw = decryptAgeScrypt(ageBuffer, archivePassphrase);
  let parsed;
  try {
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new AgeFormatError("ARCHIVE_NOT_JSON", "Odszyfrowane archiwum nie jest poprawnym plikiem JSON.");
  }
  if (parsed?.format !== "arca-tutela-archive/v1" || typeof parsed.manifestSha256 !== "string") {
    throw new AgeFormatError("ARCHIVE_SCHEMA_INVALID", "Nieznany format archiwum Arca Tutela.");
  }
  const actualHash = crypto.createHash("sha256").update(JSON.stringify(parsed.records ?? {}), "utf8").digest("hex");
  if (actualHash !== parsed.manifestSha256) {
    throw new AgeFormatError("MANIFEST_HASH_MISMATCH", "Suma kontrolna SHA-256 archiwum nie zgadza się z danymi.");
  }
  return parsed;
}

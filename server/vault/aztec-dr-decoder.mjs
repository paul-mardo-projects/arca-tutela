import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const MAX_BASE64_CHARS = 16_384;
const MAX_UNCOMPRESSED_BYTES = 65_536;
const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
const PLATE_RE = /^[A-Z]{1,3}[A-Z0-9]{3,5}$/;
const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Error thrown on invalid, truncated, or unsafe Aztec barcode payload. */
export class AztecDecodeError extends Error {
  constructor(code, message, statusCode = 422) {
    super(message);
    this.name = "AztecDecodeError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Pure-JS UCL NRV2E_99 byte-stream decompressor (fail-closed bounds checks).
 * Used for Polish vehicle registration certificate 2D Aztec payloads.
 * @param {Buffer} src
 * @param {number} expectedLen
 * @returns {Buffer}
 */
export function decompressNrv2e(src, expectedLen) {
  if (!Buffer.isBuffer(src) || src.length === 0) {
    throw new AztecDecodeError("AZTEC_INVALID", "Strumień NRV2E jest pusty.");
  }
  if (!Number.isInteger(expectedLen) || expectedLen <= 0 || expectedLen > MAX_UNCOMPRESSED_BYTES) {
    throw new AztecDecodeError("AZTEC_INVALID", "Nieprawidłowa długość rozpakowanych danych Aztec.");
  }

  let bb = 0;
  let ilen = 0;
  let lastOff = 1;
  const dst = [];

  const getbit = () => {
    if ((bb & 0x7f) === 0) {
      if (ilen >= src.length) {
        throw new AztecDecodeError("AZTEC_TRUNCATED", "Strumień Aztec jest urwany.");
      }
      bb = (src[ilen] * 2) + 1;
      ilen += 1;
    } else {
      bb *= 2;
    }
    return (bb >>> 8) & 1;
  };

  while (true) {
    while (getbit() === 1) {
      if (ilen >= src.length) {
        throw new AztecDecodeError("AZTEC_TRUNCATED", "Strumień Aztec jest urwany (literał).");
      }
      dst.push(src[ilen]);
      ilen += 1;
      if (dst.length > expectedLen) {
        throw new AztecDecodeError("AZTEC_OVERFLOW", "Rozmiar wyjściowy przekroczył nagłówek.");
      }
    }

    let mOff = 1;
    while (true) {
      mOff = mOff * 2 + getbit();
      if (getbit() === 1) break;
      mOff = (mOff - 1) * 2 + getbit();
      if (mOff > 0x2000000) {
        throw new AztecDecodeError("AZTEC_CORRUPT", "Uszkodzony offset w strumieniu Aztec.");
      }
    }

    let mLen;
    if (mOff === 2) {
      mOff = lastOff;
      mLen = getbit();
    } else {
      if (ilen >= src.length) {
        throw new AztecDecodeError("AZTEC_TRUNCATED", "Strumień Aztec jest urwany (offset).");
      }
      const nextByte = src[ilen];
      ilen += 1;
      const combined = (((mOff - 3) * 256) + nextByte) >>> 0;
      if (combined === 0xffffffff) break;
      mLen = (combined ^ 0xffffffff) & 1;
      mOff = (combined >>> 1) + 1;
      lastOff = mOff;
    }

    if (mLen !== 0) {
      mLen = 1 + getbit();
    } else if (getbit() === 1) {
      mLen = 3 + getbit();
    } else {
      mLen = 1;
      while (true) {
        mLen = mLen * 2 + getbit();
        if (getbit() === 1) break;
        if (mLen > MAX_UNCOMPRESSED_BYTES) {
          throw new AztecDecodeError("AZTEC_CORRUPT", "Uszkodzona długość dopasowania w kodzie Aztec.");
        }
      }
      mLen += 3;
    }
    if (mOff > 0x500) mLen += 1;

    if (mOff <= 0 || mOff > dst.length) {
      throw new AztecDecodeError("AZTEC_CORRUPT", "Odwołanie poza bufor w strumieniu Aztec.");
    }
    let copyPos = dst.length - mOff;
    const copies = mLen + 1;
    if (dst.length + copies > expectedLen) {
      throw new AztecDecodeError("AZTEC_OVERFLOW", "Dane Aztec przekroczyły zadeklarowany rozmiar.");
    }
    for (let k = 0; k < copies; k += 1) {
      dst.push(dst[copyPos]);
      copyPos += 1;
    }
  }

  if (dst.length !== expectedLen) {
    throw new AztecDecodeError("AZTEC_LENGTH_MISMATCH", "Niezgodna długość rozpakowanych danych Aztec.");
  }
  return Buffer.from(dst);
}

/**
 * Deterministic literal NRV2E encoder (for synthetic tests; 0 PII).
 * Emits 1-bit literal prefixes followed by standard NRV2E EOF token.
 * @param {Buffer} raw
 * @returns {Buffer}
 */
export function compressNrv2eLiteral(raw) {
  const out = [];
  let flagByteIdx = -1;
  let bitPos = 0;

  const ensureFlagSlot = () => {
    if (flagByteIdx === -1 || bitPos === 8) {
      flagByteIdx = out.length;
      out.push(0);
      bitPos = 0;
    }
  };
  const writeBit = (bit) => {
    ensureFlagSlot();
    if (bit) out[flagByteIdx] |= 1 << (7 - bitPos);
    bitPos += 1;
  };
  const writeByte = (b) => {
    out.push(b & 0xff);
  };

  for (let i = 0; i < raw.length; i += 1) {
    writeBit(1);
    writeByte(raw[i]);
  }

  // Match prefix = 0 -> then gamma encoding for mOff = 0x1000002 -> (mOff - 3)*256 + 0xFF == 0xFFFFFFFF
  // Start: mOff = 1; write 24 iterations of pairs to reach mOff = 0x1000002?
  // Note: for exact EOF in decompressNrv2e: combined = (((mOff - 3)*256) + 0xFF) >>> 0 === 0xFFFFFFFF
  // => (mOff - 3) === 0x00FFFFFF => mOff === 0x01000002.
  // Encode target mOff using NRV2E MSB-first bit transitions (reverse simulation).
  const target = 0x01000002;
  const pathBits = [];
  let cur = target;
  // Last step: cur = prev * 2 + bLast, with break=1
  pathBits.unshift(1);
  pathBits.unshift(cur & 1);
  cur = Math.floor(cur / 2);
  // Preceding steps: mOff = (p * 2 + b1 - 1) * 2 + b2 = 4*p + 2*b1 - 2 + b2
  while (cur > 1) {
    // Choose b2 = cur & 1, then (cur - b2)/2 + 1 = 2*p + b1
    const b2 = cur & 1;
    const mid = (cur - b2) / 2 + 1;
    const b1 = mid & 1;
    const p = (mid - b1) / 2;
    pathBits.unshift(b2);
    pathBits.unshift(0); // continue bit
    pathBits.unshift(b1);
    cur = p;
  }
  writeBit(0);
  for (const bit of pathBits) writeBit(bit);
  writeByte(0xff);
  return Buffer.from(out);
}

function normalizeDateCandidate(raw) {
  const s = String(raw ?? "").trim();
  if (DATE_ISO_RE.test(s)) return s;
  const m = /^(\d{2})[./-](\d{2})[./-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

/**
 * Extracts ONLY technical vehicle fields from decoded Polish DR UCS-2LE pipe-delimited text.
 * Explicitly discards owner/holder names, addresses, PESEL, and REGON (`piiStripped: true`).
 * @param {string} text
 */
export function extractVehicleFieldsFromDrText(text) {
  const parts = String(text ?? "").split("|").map((p) => p.trim());
  if (parts.length < 4) {
    throw new AztecDecodeError("AZTEC_FORMAT_UNKNOWN", "Odczytany tekst nie przypomina kodu dowodu rejestracyjnego.");
  }

  let nrRejestracyjny = null;
  let vin = null;
  let marka = null;
  let model = null;
  let dataPierwszejRejestracji = null;
  let rokProdukcji = null;

  // Support tagged format (A|...|D.1|...|E|...) and canonical positional XXC1 DR payload
  const tagMap = new Map();
  for (let i = 0; i + 1 < parts.length; i += 2) {
    if (/^[A-Z](?:\.\d+){0,2}$/.test(parts[i])) {
      tagMap.set(parts[i], parts[i + 1]);
    }
  }

  if (tagMap.has("A") || tagMap.has("E") || tagMap.has("D.1")) {
    const rawPlate = (tagMap.get("A") ?? "").replace(/\s+/g, "").toUpperCase();
    if (PLATE_RE.test(rawPlate)) nrRejestracyjny = rawPlate;
    const rawVin = (tagMap.get("E") ?? "").replace(/\s+/g, "").toUpperCase();
    if (VIN_RE.test(rawVin)) vin = rawVin;
    marka = tagMap.get("D.1") || null;
    model = tagMap.get("D.3") || null;
    dataPierwszejRejestracji = normalizeDateCandidate(tagMap.get("B"));
    const yearMatch = /\b((?:19[5-9]\d)|(?:20[0-3]\d))\b/.exec(tagMap.get("ROK") ?? tagMap.get("Y") ?? dataPierwszejRejestracji ?? "");
    if (yearMatch) rokProdukcji = Number(yearMatch[1]);
  } else {
    // Positional scan strictly constrained to technical fields (skipping header XXC* and C.1/C.2 owner blocks)
    const startIdx = /^XXC\d$/i.test(parts[0]) ? 2 : 0;
    for (let i = startIdx; i < parts.length; i += 1) {
      if (/^(?:XXC\d|SERIA|ORGAN|DEMO)$/i.test(parts[i])) continue;
      const token = parts[i].replace(/\s+/g, "").toUpperCase();
      if (!vin && VIN_RE.test(token)) {
        vin = token;
        continue;
      }
      if (!nrRejestracyjny && i <= 12 && PLATE_RE.test(token) && /\d/.test(token)) {
        nrRejestracyjny = token;
      }
      if (!dataPierwszejRejestracji && i <= 20) {
        const d = normalizeDateCandidate(parts[i]);
        if (d) dataPierwszejRejestracji = d;
      }
    }
    // In standard Polish DR layout after XXC1, make/model sit close before VIN
    const vinIdx = vin ? parts.findIndex((p) => p.replace(/\s+/g, "").toUpperCase() === vin) : -1;
    if (vinIdx >= 2) {
      const maybeMake = parts[vinIdx - 3] ?? "";
      const maybeModel = parts[vinIdx - 1] ?? "";
      if (maybeMake && maybeMake.length <= 32 && !/\d{11}/.test(maybeMake)) marka = maybeMake;
      if (maybeModel && maybeModel.length <= 40 && !/\d{11}/.test(maybeModel)) model = maybeModel;
    }
    if (!rokProdukcji && dataPierwszejRejestracji) {
      rokProdukcji = Number(dataPierwszejRejestracji.slice(0, 4));
    }
  }

  const markaModel = [marka, model].filter(Boolean).join(" ").trim().slice(0, 80) || null;
  if (!nrRejestracyjny && !vin && !markaModel) {
    throw new AztecDecodeError("AZTEC_NO_VEHICLE_DATA", "Nie znaleziono pól technicznych pojazdu w kodzie Aztec.");
  }

  const pojazd = {};
  if (markaModel) pojazd.markaModel = markaModel;
  if (nrRejestracyjny) pojazd.nrRejestracyjny = nrRejestracyjny;
  if (vin) pojazd.vin = vin;
  if (rokProdukcji && rokProdukcji >= 1950 && rokProdukcji <= 2035) pojazd.rokProdukcji = rokProdukcji;

  return {
    ok: true,
    piiStripped: true,
    pojazd,
    meta: {
      dataPierwszejRejestracji: dataPierwszejRejestracji ?? null,
    },
  };
}

/**
 * Decodes a Base64-encoded Polish vehicle registration Aztec payload strictly offline.
 * @param {string} payloadBase64
 */
export function decodePolishDrAztecBase64(payloadBase64) {
  const clean = String(payloadBase64 ?? "").replace(/\s+/g, "").trim();
  if (!clean) {
    throw new AztecDecodeError("AZTEC_EMPTY", "Brak danych kodu Aztec do odczytu.", 400);
  }
  if (clean.length > MAX_BASE64_CHARS || !/^[A-Za-z0-9+/=_-]+$/.test(clean)) {
    throw new AztecDecodeError("AZTEC_INVALID_BASE64", "Nieprawidłowy format Base64 kodu Aztec.", 400);
  }

  const normalizedB64 = clean.replace(/-/g, "+").replace(/_/g, "/");
  const rawBytes = Buffer.from(normalizedB64, "base64");
  if (rawBytes.length < 8) {
    throw new AztecDecodeError("AZTEC_INVALID", "Ładunek kodu Aztec jest zbyt krótki.");
  }

  const expectedLen = rawBytes.readUInt32LE(0);
  const compressed = rawBytes.subarray(4);
  const decompressed = decompressNrv2e(compressed, expectedLen);
  if (decompressed.length % 2 !== 0) {
    throw new AztecDecodeError("AZTEC_INVALID_ENCODING", "Rozpakowany tekst UCS-2LE ma nieparzystą liczbę bajtów.");
  }
  const text = decompressed.toString("utf16le").replace(/\0+$/g, "");
  return extractVehicleFieldsFromDrText(text);
}

/**
 * Optional OS fallback: tries `zbarimg` to read an Aztec barcode from an uploaded PNG/JPEG image.
 * Returns null cleanly when `zbarimg` is not installed.
 * @param {Buffer} imageBuffer
 * @param {"png" | "jpg"} ext
 */
export async function readAztecFromImageViaZbar(imageBuffer, ext = "png") {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "arcatutela-aztec-"));
  try {
    const imgPath = path.join(tmpDir, `dr.${ext}`);
    await writeFile(imgPath, imageBuffer, { mode: 0o600 });
    const { stdout } = await execFileAsync(
      "zbarimg",
      ["--raw", "--quiet", "-Sdisable", "-Saztec.enable", imgPath],
      {
        shell: false,
        timeout: 10_000,
        killSignal: "SIGKILL",
        maxBuffer: 512 * 1024,
        env: { PATH: "/usr/local/bin:/usr/bin:/bin", LC_ALL: "C", TMPDIR: tmpDir, NO_PROXY: "*" },
      },
    );
    const b64 = String(stdout ?? "").trim();
    return b64 || null;
  } catch {
    return null;
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Builds a synthetic Polish DR Aztec Base64 payload (for unit tests only; 0 PII).
 * @param {{ nrRejestracyjny: string, marka: string, model: string, vin: string, dataPierwszejRejestracji?: string, rokProdukcji?: number }} fields
 * @param {{ tagged?: boolean }} [opts]
 * @returns {string}
 */
export function encodeSyntheticAztecPayload(fields, { tagged = true } = {}) {
  const text = tagged
    ? [
        "XXC1", "DEMO",
        "A", fields.nrRejestracyjny,
        "B", fields.dataPierwszejRejestracji ?? "",
        "D.1", fields.marka,
        "D.3", fields.model,
        "E", fields.vin,
        "ROK", fields.rokProdukcji ? String(fields.rokProdukcji) : "",
        "C.1.1", "HOLDER_DISCARDED_TEST",
      ].join("|")
    : [
        "XXC1", "SERIA", "ORGAN", fields.nrRejestracyjny,
        fields.dataPierwszejRejestracji ?? "2022-05-10",
        "HOLDER_DISCARDED_TEST", "00000000000", "ADRES_TESTOWY",
        fields.marka, "TYP", fields.model, fields.vin,
      ].join("|");

  const ucs2 = Buffer.from(text, "utf16le");
  const compressed = compressNrv2eLiteral(ucs2);
  const header = Buffer.alloc(4);
  header.writeUInt32LE(ucs2.length, 0);
  return Buffer.concat([header, compressed]).toString("base64");
}

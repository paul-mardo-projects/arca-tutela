import crypto from "node:crypto";
import zlib from "node:zlib";

// ISO 32000-1 Table (32-byte Standard Security Handler password padding string)
const PDF_PADDING = Buffer.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41,
  0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80,
  0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function md5(chunks) {
  const h = crypto.createHash("md5");
  for (const c of chunks) h.update(c);
  return h.digest();
}

/** Pure-JS RC4 (avoids OpenSSL legacy provider restrictions across Node builds). */
function rc4(key, data) {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i += 1) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
  }
  const out = Buffer.allocUnsafe(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k += 1) {
    i = (i + 1) & 0xff;
    j = (j + s[i]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
    out[k] = data[k] ^ s[(s[i] + s[j]) & 0xff];
  }
  return out;
}

function padPassword(passwordBytes) {
  const out = Buffer.alloc(32);
  const copyLen = Math.min(passwordBytes.length, 32);
  passwordBytes.copy(out, 0, 0, copyLen);
  if (copyLen < 32) PDF_PADDING.copy(out, copyLen, 0, 32 - copyLen);
  return out;
}

function parsePdfBytesToken(rawLatin1, startIdx) {
  let i = startIdx;
  while (i < rawLatin1.length && /\s/.test(rawLatin1[i])) i += 1;
  if (rawLatin1[i] === "<") {
    const close = rawLatin1.indexOf(">", i + 1);
    if (close === -1) return null;
    const hex = rawLatin1.slice(i + 1, close).replace(/\s+/g, "");
    const even = hex.length % 2 === 1 ? `${hex}0` : hex;
    return Buffer.from(even, "hex");
  }
  if (rawLatin1[i] === "(") {
    const out = [];
    i += 1;
    let depth = 1;
    while (i < rawLatin1.length && depth > 0) {
      const ch = rawLatin1.charCodeAt(i);
      if (ch === 0x5c) {
        const nxt = rawLatin1[i + 1];
        if (nxt === "n") { out.push(0x0a); i += 2; continue; }
        if (nxt === "r") { out.push(0x0d); i += 2; continue; }
        if (nxt === "t") { out.push(0x09); i += 2; continue; }
        if (nxt === "b") { out.push(0x08); i += 2; continue; }
        if (nxt === "f") { out.push(0x0c); i += 2; continue; }
        if (nxt >= "0" && nxt <= "7") {
          let oct = nxt;
          let k = i + 2;
          while (k < rawLatin1.length && oct.length < 3 && rawLatin1[k] >= "0" && rawLatin1[k] <= "7") {
            oct += rawLatin1[k];
            k += 1;
          }
          out.push(parseInt(oct, 8) & 0xff);
          i = k;
          continue;
        }
        out.push(rawLatin1.charCodeAt(i + 1));
        i += 2;
        continue;
      }
      if (ch === 0x28) depth += 1;
      else if (ch === 0x29) {
        depth -= 1;
        if (depth === 0) break;
      }
      out.push(ch);
      i += 1;
    }
    return Buffer.from(out);
  }
  return null;
}

function extractBalancedDict(rawLatin1, startIdx) {
  let depth = 0;
  for (let i = startIdx; i + 1 < rawLatin1.length; i += 1) {
    if (rawLatin1[i] === "<" && rawLatin1[i + 1] === "<") {
      depth += 1;
      i += 1;
    } else if (rawLatin1[i] === ">" && rawLatin1[i + 1] === ">") {
      depth -= 1;
      if (depth === 0) return rawLatin1.slice(startIdx, i + 2);
      i += 1;
    }
  }
  return null;
}

function findObjectDict(rawLatin1, objNum) {
  const re = new RegExp(`(?:^|[\\r\\n])${objNum}\\s+\\d+\\s+obj\\b`);
  const m = re.exec(rawLatin1);
  if (!m) return null;
  const openIdx = rawLatin1.indexOf("<<", m.index + m[0].length);
  if (openIdx === -1) return null;
  return extractBalancedDict(rawLatin1, openIdx);
}

function parseEncryptMetadata(rawLatin1) {
  // Locate /Encrypt reference or inline dict (prefer trailer tail)
  const encRefMatches = [...rawLatin1.matchAll(/\/Encrypt\s+(\d+)\s+\d+\s+R\b/g)];
  let encDict = null;
  if (encRefMatches.length > 0) {
    const objNum = Number(encRefMatches[encRefMatches.length - 1][1]);
    encDict = findObjectDict(rawLatin1, objNum);
  } else {
    const inlineIdx = rawLatin1.lastIndexOf("/Encrypt");
    if (inlineIdx !== -1) {
      const openIdx = rawLatin1.indexOf("<<", inlineIdx);
      if (openIdx !== -1 && openIdx - inlineIdx < 24) encDict = extractBalancedDict(rawLatin1, openIdx);
    }
  }
  if (!encDict) return null;

  const filterMatch = /\/Filter\s*\/([A-Za-z0-9]+)/.exec(encDict);
  if (!filterMatch || filterMatch[1] !== "Standard") {
    return { supported: false, reason: "NON_STANDARD_FILTER" };
  }

  const vMatch = /\/V\s+(-?\d+)/.exec(encDict);
  const rMatch = /\/R\s+(-?\d+)/.exec(encDict);
  const pMatch = /\/P\s+(-?\d+)/.exec(encDict);
  const lenMatch = /\/Length\s+(\d+)/.exec(encDict);
  const v = vMatch ? Number(vMatch[1]) : 0;
  const r = rMatch ? Number(rMatch[1]) : 0;
  const p = pMatch ? Number(pMatch[1]) : 0;
  const keyBits = lenMatch ? Number(lenMatch[1]) : v === 1 ? 40 : 128;

  if (v >= 5 || r >= 5) {
    return { supported: false, reason: "R5_OR_R6", v, r };
  }
  if (![1, 2, 4].includes(v) || ![2, 3, 4].includes(r)) {
    return { supported: false, reason: "UNSUPPORTED_VR", v, r };
  }
  if (!Number.isInteger(keyBits) || keyBits < 40 || keyBits > 128 || keyBits % 8 !== 0) {
    return { supported: false, reason: "UNSUPPORTED_LENGTH", keyBits };
  }

  const oIdx = encDict.indexOf("/O");
  const uIdx = encDict.indexOf("/U");
  const oBytes = oIdx !== -1 ? parsePdfBytesToken(encDict, oIdx + 2) : null;
  const uBytes = uIdx !== -1 ? parsePdfBytesToken(encDict, uIdx + 2) : null;

  const idMatches = [...rawLatin1.matchAll(/\/ID\s*\[/g)];
  let id0 = Buffer.alloc(0);
  if (idMatches.length > 0) {
    const startBracket = idMatches[idMatches.length - 1].index + idMatches[idMatches.length - 1][0].length;
    id0 = parsePdfBytesToken(rawLatin1, startBracket) ?? Buffer.alloc(0);
  }

  if (!oBytes || oBytes.length < 32 || !uBytes || uBytes.length < 32) {
    return { supported: false, reason: "INVALID_OU_ENTRIES", v, r };
  }

  let stmAlg = "rc4";
  let strAlg = "rc4";
  if (v === 4) {
    const resolveCfm = (keyName) => {
      const m = new RegExp(`\\/${keyName}\\s*\\/([A-Za-z0-9]+)`).exec(encDict);
      const cfName = m ? m[1] : "StdCF";
      if (cfName === "Identity") return "none";
      const cfBlockMatch = new RegExp(`\\/${cfName}\\s*<<([^>]+)>>`).exec(encDict);
      if (!cfBlockMatch) return "rc4";
      const cfmMatch = /\/CFM\s*\/([A-Za-z0-9]+)/.exec(cfBlockMatch[1]);
      if (!cfmMatch) return "rc4";
      if (cfmMatch[1] === "AESV2") return "aes128";
      if (cfmMatch[1] === "V2") return "rc4";
      if (cfmMatch[1] === "None") return "none";
      return "unsupported";
    };
    stmAlg = resolveCfm("StmF");
    strAlg = resolveCfm("StrF");
    if (stmAlg === "unsupported" || strAlg === "unsupported") {
      return { supported: false, reason: "UNSUPPORTED_CFM", v, r };
    }
  }

  const encryptMetadata = !/\/EncryptMetadata\s+false\b/.test(encDict);
  return { supported: true, v, r, p, keyLenBytes: keyBits / 8, oBytes, uBytes, id0, stmAlg, strAlg, encryptMetadata };
}

function deriveFileKey(passwordBytes, meta) {
  const padded = padPassword(passwordBytes);
  const pBuf = Buffer.alloc(4);
  pBuf.writeInt32LE(meta.p | 0, 0);
  const inputs = [padded, meta.oBytes.subarray(0, 32), pBuf, meta.id0];
  if (meta.r >= 4 && !meta.encryptMetadata) {
    inputs.push(Buffer.from([0xff, 0xff, 0xff, 0xff]));
  }
  let digest = md5(inputs);
  if (meta.r >= 3) {
    for (let i = 0; i < 50; i += 1) {
      digest = md5([digest.subarray(0, meta.keyLenBytes)]);
    }
  }
  return digest.subarray(0, meta.keyLenBytes);
}

function verifyUserPassword(fileKey, meta) {
  if (meta.r === 2) {
    const expected = rc4(fileKey, PDF_PADDING);
    return crypto.timingSafeEqual(expected, meta.uBytes.subarray(0, 32));
  }
  let val = rc4(fileKey, md5([PDF_PADDING, meta.id0]));
  const modKey = Buffer.allocUnsafe(fileKey.length);
  for (let i = 1; i <= 19; i += 1) {
    for (let j = 0; j < fileKey.length; j += 1) modKey[j] = fileKey[j] ^ i;
    val = rc4(modKey, val);
  }
  return crypto.timingSafeEqual(val.subarray(0, 16), meta.uBytes.subarray(0, 16));
}

function deriveObjectKey(fileKey, objNum, genNum, isAes) {
  const suffix = Buffer.alloc(isAes ? 9 : 5);
  suffix[0] = objNum & 0xff;
  suffix[1] = (objNum >> 8) & 0xff;
  suffix[2] = (objNum >> 16) & 0xff;
  suffix[3] = genNum & 0xff;
  suffix[4] = (genNum >> 8) & 0xff;
  if (isAes) Buffer.from("sAlT", "ascii").copy(suffix, 5);
  const digest = md5([fileKey, suffix]);
  return digest.subarray(0, Math.min(fileKey.length + 5, 16));
}

function decryptPayloadBytes(bytes, fileKey, objNum, genNum, alg) {
  if (alg === "none" || bytes.length === 0) return bytes;
  const isAes = alg === "aes128";
  const objKey = deriveObjectKey(fileKey, objNum, genNum, isAes);
  if (isAes) {
    if (bytes.length < 32 || (bytes.length - 16) % 16 !== 0) {
      throw new Error("Invalid AES-128-CBC PDF payload length.");
    }
    const iv = bytes.subarray(0, 16);
    const ct = bytes.subarray(16);
    const decipher = crypto.createDecipheriv("aes-128-cbc", objKey, iv);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
  }
  return rc4(objKey, bytes);
}

/**
 * Checks whether a PDF buffer declares an `/Encrypt` dictionary anywhere in head/tail.
 * @param {Buffer} pdfBuffer
 * @returns {boolean}
 */
export function isPdfEncrypted(pdfBuffer) {
  const head = pdfBuffer.subarray(0, Math.min(pdfBuffer.length, 65536)).toString("latin1");
  const tail = pdfBuffer.subarray(Math.max(0, pdfBuffer.length - 65536)).toString("latin1");
  return /\/Encrypt\b/.test(head) || /\/Encrypt\b/.test(tail);
}

/**
 * Decrypts PDF Standard Security Handler V=1/2/4 (RC4-128 / AES-128-CBC) streams in RAM.
 * Password buffers are zeroed in `finally` and never logged or written to disk.
 * @param {Buffer} pdfBuffer
 * @param {string} password
 * @returns {{ ok: true, buffer: Buffer, algorithm: string } | { ok: false, code: "DOCUMENT_PASSWORD_INVALID" | "DOCUMENT_ENCRYPTED_UNSUPPORTED" }}
 */
export function decryptPdfBufferInRam(pdfBuffer, password) {
  const rawLatin1 = pdfBuffer.toString("latin1");
  const meta = parseEncryptMetadata(rawLatin1);
  if (!meta) return { ok: true, buffer: pdfBuffer, algorithm: "none" };
  if (!meta.supported) {
    return { ok: false, code: "DOCUMENT_ENCRYPTED_UNSUPPORTED" };
  }

  const pwBuf = Buffer.from(String(password ?? ""), "latin1");
  let fileKey = null;
  try {
    fileKey = deriveFileKey(pwBuf, meta);
    if (!verifyUserPassword(fileKey, meta)) {
      return { ok: false, code: "DOCUMENT_PASSWORD_INVALID" };
    }

    const objRe = /(?:^|[\r\n])(\d+)\s+(\d+)\s+obj\b/g;
    const matches = [...rawLatin1.matchAll(objRe)];
    const chunks = [];
    let lastEnd = 0;

    for (const m of matches) {
      const objStart = m.index;
      const objNum = Number(m[1]);
      const genNum = Number(m[2]);
      const endObjIdx = rawLatin1.indexOf("endobj", m.index + m[0].length);
      if (endObjIdx === -1) break;

      const objEnd = endObjIdx + 6;
      const objText = rawLatin1.slice(objStart, objEnd);
      const streamPos = objText.indexOf("stream");
      const endStreamPos = objText.lastIndexOf("endstream");

      if (streamPos !== -1 && endStreamPos > streamPos) {
        let dataStart = streamPos + 6;
        if (objText[dataStart] === "\r" && objText[dataStart + 1] === "\n") dataStart += 2;
        else if (objText[dataStart] === "\n" || objText[dataStart] === "\r") dataStart += 1;
        else {
          continue;
        }
        let dataEnd = endStreamPos;
        if (dataEnd > dataStart && objText[dataEnd - 1] === "\n") dataEnd -= 1;
        if (dataEnd > dataStart && objText[dataEnd - 1] === "\r") dataEnd -= 1;

        const absStart = objStart + dataStart;
        const absEnd = objStart + dataEnd;
        const dictPart = objText.slice(0, streamPos);
        const isMetaStream = /\/Type\s*\/Metadata\b/.test(dictPart);

        if (!(isMetaStream && !meta.encryptMetadata)) {
          const encBytes = pdfBuffer.subarray(absStart, absEnd);
          let decBytes;
          try {
            decBytes = decryptPayloadBytes(encBytes, fileKey, objNum, genNum, meta.stmAlg);
          } catch {
            return { ok: false, code: "DOCUMENT_ENCRYPTED_UNSUPPORTED" };
          }
          chunks.push(pdfBuffer.subarray(lastEnd, absStart));
          chunks.push(decBytes);
          lastEnd = absEnd;
        }
      }
    }
    chunks.push(pdfBuffer.subarray(lastEnd));
    const out = Buffer.concat(chunks);
    return {
      ok: true,
      buffer: out,
      algorithm: meta.stmAlg === "aes128" ? "pdf-aes128-ram" : "pdf-rc4-ram",
    };
  } finally {
    pwBuf.fill(0);
    if (fileKey) fileKey.fill(0);
  }
}

function buildUserEntry(fileKey, id0, r) {
  if (r === 2) return rc4(fileKey, PDF_PADDING);
  let val = rc4(fileKey, md5([PDF_PADDING, id0]));
  const modKey = Buffer.allocUnsafe(fileKey.length);
  for (let i = 1; i <= 19; i += 1) {
    for (let j = 0; j < fileKey.length; j += 1) modKey[j] = fileKey[j] ^ i;
    val = rc4(modKey, val);
  }
  const full = Buffer.alloc(32);
  val.subarray(0, 16).copy(full, 0);
  return full;
}

function encryptPayloadBytes(plain, fileKey, objNum, genNum, alg) {
  const isAes = alg === "aes128";
  const objKey = deriveObjectKey(fileKey, objNum, genNum, isAes);
  if (isAes) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes-128-cbc", objKey, iv);
    return Buffer.concat([iv, cipher.update(plain), cipher.final()]);
  }
  return rc4(objKey, plain);
}

/**
 * Deterministic synthetic password-protected PDF builder (for unit tests only; 0 PII).
 * Produces valid ISO 32000-1 V=4/R=4 (AES-128-CBC) or V=2/R=3 (RC4-128) encrypted PDFs.
 * @param {string[]} lines
 * @param {string} password
 * @param {{ algorithm?: "aes128" | "rc4", compress?: boolean }} [opts]
 */
export function buildSyntheticEncryptedPdf(lines, password, { algorithm = "aes128", compress = true } = {}) {
  const escapePdf = (txt) => String(txt).replace(/([()\\])/gu, "\\$1");
  const asciiOnly = (txt) =>
    String(txt)
      .replace(/ą/g, "a").replace(/ć/g, "c").replace(/ę/g, "e").replace(/ł/g, "l")
      .replace(/ń/g, "n").replace(/ó/g, "o").replace(/ś/g, "s").replace(/ź/g, "z").replace(/ż/g, "z")
      .replace(/Ą/g, "A").replace(/Ć/g, "C").replace(/Ę/g, "E").replace(/Ł/g, "L")
      .replace(/Ń/g, "N").replace(/Ó/g, "O").replace(/Ś/g, "S").replace(/Ź/g, "Z").replace(/Ż/g, "Z")
      .replace(/[^\x20-\x7e]/g, " ");

  const content = (Array.isArray(lines) && lines.length ? lines : ["Syntetyczna polisa testowa (0 PII)"])
    .map((line, idx) => `BT /F1 11 Tf 40 ${780 - idx * 18} Td (${escapePdf(asciiOnly(line))}) Tj ET`)
    .join("\n");
  const rawStream = Buffer.from(content, "latin1");
  const streamPlain = compress ? zlib.deflateSync(rawStream) : rawStream;

  const v = algorithm === "aes128" ? 4 : 2;
  const r = algorithm === "aes128" ? 4 : 3;
  const p = -3904;
  const id0 = crypto.createHash("md5").update("arca-tutela-synthetic-id").digest();
  const oBytes = crypto.createHash("sha256").update(`owner:${password}`).digest();
  const meta = { v, r, p, keyLenBytes: 16, oBytes, id0, encryptMetadata: true };
  const fileKey = deriveFileKey(Buffer.from(password, "latin1"), meta);
  const uBytes = buildUserEntry(fileKey, id0, r);
  const encStream = encryptPayloadBytes(streamPlain, fileKey, 4, 0, algorithm);
  fileKey.fill(0);

  const filterHeader = compress ? " /Filter /FlateDecode" : "";
  const encObj = algorithm === "aes128"
    ? `<< /Filter /Standard /V 4 /R 4 /Length 128 /P ${p} /O <${oBytes.toString("hex").toUpperCase()}> /U <${uBytes.toString("hex").toUpperCase()}> /StmF /StdCF /StrF /StdCF /CF << /StdCF << /CFM /AESV2 /AuthEvent /DocOpen /Length 16 >> >> >>`
    : `<< /Filter /Standard /V 2 /R 3 /Length 128 /P ${p} /O <${oBytes.toString("hex").toUpperCase()}> /U <${uBytes.toString("hex").toUpperCase()}> >>`;

  const objects = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "latin1"),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "latin1"),
    Buffer.from("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>", "latin1"),
    Buffer.concat([
      Buffer.from(`<< /Length ${encStream.length}${filterHeader} >>\nstream\n`, "latin1"),
      encStream,
      Buffer.from("\nendstream", "latin1"),
    ]),
    Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "latin1"),
    Buffer.from(encObj, "latin1"),
  ];

  const chunks = [Buffer.from("%PDF-1.6\n%\xe2\xe3\xcf\xd3\n", "binary")];
  const offsets = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(chunks.reduce((sum, b) => sum + b.length, 0));
    chunks.push(Buffer.from(`${i + 1} 0 obj\n`, "latin1"));
    chunks.push(objects[i]);
    chunks.push(Buffer.from("\nendobj\n", "latin1"));
  }
  const startXref = chunks.reduce((sum, b) => sum + b.length, 0);
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  const idHex = id0.toString("hex").toUpperCase();
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 6 0 R /ID [<${idHex}> <${idHex}>] >>\nstartxref\n${startXref}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(chunks);
}

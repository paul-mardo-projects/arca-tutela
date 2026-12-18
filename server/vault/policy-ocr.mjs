import { execFile } from "node:child_process";
import crypto from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";
import { decryptPdfBufferInRam, isPdfEncrypted } from "./pdf-decrypt.mjs";

const execFileAsync = promisify(execFile);

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 60_000;
const SUBPROCESS_TIMEOUT_MS = 15_000;

const SIGNATURES = [
  { mime: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
];

const INJECTION_PATTERNS = [
  /ignor\w*\s+(poprzedni|powyzsz|wszystk)/iu,
  /zapomnij\s+(o\s+)?(poprzedni|instrukcj)/iu,
  /system\s*:\s*/iu,
  /\bpomin\s+(instrukcj|reguly)/iu,
  /ignore\s+(previous|all|above)/iu,
  /disregard\s+(previous|prior)/iu,
];

/** Error thrown when uploaded PDF/image violates security, signature, size, or encryption checks. */
export class OcrPolicyError extends Error {
  constructor(code, message, statusCode = 422) {
    super(message);
    this.name = "OcrPolicyError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Isolated subprocess environment for local OCR binaries.
 * Strips secrets and disables proxy/network variables.
 * @param {string} tmpdir
 */
export function srodowiskoPodprocesu(tmpdir) {
  return {
    PATH: "/usr/local/bin:/usr/bin:/bin",
    LC_ALL: "C",
    TMPDIR: tmpdir,
    HTTP_PROXY: "",
    HTTPS_PROXY: "",
    ALL_PROXY: "",
    NO_PROXY: "*",
    OMP_THREAD_LIMIT: "1",
  };
}

/**
 * Verifies real magic bytes against optional declared MIME type.
 * @param {Buffer} buffer
 * @param {string} [declaredMime]
 */
export function rozpoznajTyp(buffer, declaredMime) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new OcrPolicyError("DOCUMENT_UNREADABLE", "Plik dokumentu jest pusty.", 400);
  }
  if (buffer.length > MAX_DOCUMENT_BYTES) {
    throw new OcrPolicyError("DOCUMENT_TOO_LARGE", "Dokument przekracza limit 10 MiB.", 413);
  }
  const matched = SIGNATURES.find(({ bytes }) =>
    bytes.every((b, idx) => buffer[idx] === b),
  );
  if (!matched) {
    throw new OcrPolicyError(
      "DOCUMENT_UNREADABLE",
      "Nierozpoznany format pliku. Obsługiwane są wyłącznie PDF, PNG oraz JPEG.",
      400,
    );
  }
  if (declaredMime && matched.mime !== declaredMime) {
    throw new OcrPolicyError(
      "DOCUMENT_UNREADABLE",
      `Niezgodny format pliku: zadeklarowano ${declaredMime}, zawartość to ${matched.mime}.`,
      400,
    );
  }
  return matched.mime;
}

/**
 * Rejects encrypted/password-protected PDFs prior to parsing (`/Encrypt` trailer check).
 * @param {Buffer} buffer
 */
export function odrzucZaszyfrowanyPdf(buffer) {
  const sampleHead = buffer.subarray(0, Math.min(buffer.length, 65536)).toString("latin1");
  const sampleTail = buffer.subarray(Math.max(0, buffer.length - 65536)).toString("latin1");
  if (/\/Encrypt\b/.test(sampleHead) || /\/Encrypt\b/.test(sampleTail)) {
    throw new OcrPolicyError(
      "DOCUMENT_ENCRYPTED",
      "Ten plik PDF jest zabezpieczony hasłem — zdejmij hasło albo wpisz dane polisy ręcznie.",
      422,
    );
  }
  return true;
}

/**
 * Scans extracted text for prompt-injection patterns.
 * Returns warning codes instead of crashing local OCR so the user can manually inspect.
 * @param {string} text
 * @returns {string[]}
 */
export function wykryjWstrzykniecie(text) {
  const hits = [];
  for (const re of INJECTION_PATTERNS) {
    if (re.test(text)) hits.push("CONTENT_INSTRUCTION_WARNING");
  }
  return hits.length > 0 ? ["CONTENT_INSTRUCTION_WARNING"] : [];
}

async function runToolSafe(binary, args, tmpdir) {
  try {
    const { stdout } = await execFileAsync(binary, args, {
      shell: false,
      timeout: SUBPROCESS_TIMEOUT_MS,
      killSignal: "SIGKILL",
      maxBuffer: 8 * 1024 * 1024,
      env: srodowiskoPodprocesu(tmpdir),
      cwd: tmpdir,
      windowsHide: true,
    });
    return { ok: true, stdout: String(stdout ?? "") };
  } catch (err) {
    if (err?.code === "ENOENT") {
      return { ok: false, missing: true, stdout: "" };
    }
    return { ok: false, missing: false, stdout: "" };
  }
}

// WinAnsi extensions 0x80..0x9F mapped to Unicode
const WIN1252_EXTRA = new Map([
  [0x80, 0x20ac], [0x82, 0x201a], [0x83, 0x0192], [0x84, 0x201e], [0x85, 0x2026],
  [0x86, 0x2020], [0x87, 0x2021], [0x88, 0x02c6], [0x89, 0x2030], [0x8a, 0x0160],
  [0x8b, 0x2039], [0x8c, 0x0152], [0x8e, 0x017d], [0x91, 0x2018], [0x92, 0x2019],
  [0x93, 0x201c], [0x94, 0x201d], [0x95, 0x2022], [0x96, 0x2013], [0x97, 0x2014],
  [0x98, 0x02dc], [0x99, 0x2122], [0x9a, 0x0161], [0x9b, 0x203a], [0x9c, 0x0153],
  [0x9e, 0x017e], [0x9f, 0x0178],
]);

function decodeWinAnsiBytes(bytes) {
  let out = "";
  for (const b of bytes) {
    if (WIN1252_EXTRA.has(b)) out += String.fromCharCode(WIN1252_EXTRA.get(b));
    else out += String.fromCharCode(b);
  }
  return out;
}

function hexToUtf16String(hexStr) {
  const clean = hexStr.replace(/\s+/g, "");
  if (clean.length === 0) return "";
  if (clean.length <= 2) {
    return String.fromCharCode(parseInt(clean, 16));
  }
  let out = "";
  for (let i = 0; i + 3 < clean.length; i += 4) {
    const code = parseInt(clean.slice(i, i + 4), 16);
    if (Number.isFinite(code) && code > 0) out += String.fromCharCode(code);
  }
  if (!out && clean.length >= 2) {
    const code = parseInt(clean, 16);
    if (Number.isFinite(code) && code > 0) out = String.fromCharCode(code);
  }
  return out;
}

function parseToUnicodeCMap(text, cmap) {
  if (!text.includes("beginbfchar") && !text.includes("beginbfrange")) return;

  for (const m of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    const block = m[1];
    for (const pair of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const src = parseInt(pair[1], 16);
      const dst = hexToUtf16String(pair[2]);
      if (Number.isFinite(src) && dst) cmap.set(src, dst);
    }
  }

  for (const m of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const block = m[1];
    for (const row of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([\s\S]*?)\])/g)) {
      const start = parseInt(row[1], 16);
      const end = parseInt(row[2], 16);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start > 512) continue;
      if (row[3]) {
        const dstStart = parseInt(row[3], 16);
        for (let offset = 0; offset <= end - start; offset += 1) {
          cmap.set(start + offset, String.fromCharCode(dstStart + offset));
        }
      } else if (row[4]) {
        const targets = [...row[4].matchAll(/<([0-9a-fA-F]+)>/g)].map((x) => hexToUtf16String(x[1]));
        for (let offset = 0; offset <= end - start && offset < targets.length; offset += 1) {
          if (targets[offset]) cmap.set(start + offset, targets[offset]);
        }
      }
    }
  }
}

function unescapePdfLiteral(bytes, startIdx) {
  const out = [];
  let i = startIdx;
  let depth = 1;
  while (i < bytes.length && depth > 0) {
    const ch = bytes[i];
    if (ch === 0x28) { // (
      depth += 1;
      out.push(ch);
      i += 1;
    } else if (ch === 0x29) { // )
      depth -= 1;
      if (depth > 0) out.push(ch);
      i += 1;
    } else if (ch === 0x5c) { // \
      const next = bytes[i + 1];
      if (next === undefined) break;
      if (next === 0x6e) { out.push(0x0a); i += 2; }
      else if (next === 0x72) { out.push(0x0d); i += 2; }
      else if (next === 0x74) { out.push(0x09); i += 2; }
      else if (next === 0x62) { out.push(0x08); i += 2; }
      else if (next === 0x66) { out.push(0x0c); i += 2; }
      else if (next === 0x0d || next === 0x0a) {
        i += next === 0x0d && bytes[i + 2] === 0x0a ? 3 : 2;
      } else if (next >= 0x30 && next <= 0x37) {
        let oct = "";
        let k = i + 1;
        while (k < bytes.length && k < i + 4 && bytes[k] >= 0x30 && bytes[k] <= 0x37) {
          oct += String.fromCharCode(bytes[k]);
          k += 1;
        }
        out.push(parseInt(oct, 8) & 0xff);
        i = k;
      } else {
        out.push(next);
        i += 2;
      }
    } else {
      out.push(ch);
      i += 1;
    }
  }
  return { rawBytes: Buffer.from(out), nextIdx: i };
}

function decodePdfStringBytes(rawBytes, cmap) {
  if (rawBytes.length >= 2 && rawBytes[0] === 0xfe && rawBytes[1] === 0xff) {
    let utf16 = "";
    for (let i = 2; i + 1 < rawBytes.length; i += 2) {
      utf16 += String.fromCharCode((rawBytes[i] << 8) | rawBytes[i + 1]);
    }
    return utf16;
  }
  if (cmap.size > 0) {
    let mapped = "";
    if (rawBytes.length >= 2 && rawBytes.length % 2 === 0 && rawBytes[0] === 0x00) {
      let hits = 0;
      for (let i = 0; i + 1 < rawBytes.length; i += 2) {
        const code16 = (rawBytes[i] << 8) | rawBytes[i + 1];
        if (cmap.has(code16)) {
          mapped += cmap.get(code16);
          hits += 1;
        } else {
          mapped += String.fromCharCode(code16);
        }
      }
      if (hits > 0) return mapped;
    }
    let mapped1 = "";
    let hits1 = 0;
    for (const b of rawBytes) {
      if (cmap.has(b)) {
        mapped1 += cmap.get(b);
        hits1 += 1;
      } else {
        mapped1 += String.fromCharCode(b);
      }
    }
    if (hits1 > 0) return mapped1;
  }
  return decodeWinAnsiBytes(rawBytes);
}

function extractTextFromContentStream(streamText, cmap) {
  const bytes = Buffer.from(streamText, "latin1");
  const lines = [];
  let currentLine = "";

  const flushLine = () => {
    const trimmed = currentLine.replace(/\s+/g, " ").trim();
    if (trimmed) lines.push(trimmed);
    currentLine = "";
  };

  let inTextObj = false;
  let i = 0;
  while (i < bytes.length) {
    // Detect BT / ET delimiters cleanly
    if (bytes[i] === 0x42 && bytes[i + 1] === 0x54 && (i === 0 || bytes[i - 1] <= 0x20) && (bytes[i + 2] === undefined || bytes[i + 2] <= 0x20)) {
      inTextObj = true;
      i += 2;
      continue;
    }
    if (bytes[i] === 0x45 && bytes[i + 1] === 0x54 && (i === 0 || bytes[i - 1] <= 0x20) && (bytes[i + 2] === undefined || bytes[i + 2] <= 0x20)) {
      if (inTextObj) flushLine();
      inTextObj = false;
      i += 2;
      continue;
    }
    if (!inTextObj) {
      i += 1;
      continue;
    }

    const ch = bytes[i];
    if (ch === 0x28) { // (...)
      const { rawBytes, nextIdx } = unescapePdfLiteral(bytes, i + 1);
      currentLine += decodePdfStringBytes(rawBytes, cmap);
      i = nextIdx;
      continue;
    }
    if (ch === 0x3c && bytes[i + 1] !== 0x3c) { // <hex>
      const close = bytes.indexOf(0x3e, i + 1);
      if (close !== -1) {
        const hex = bytes.subarray(i + 1, close).toString("ascii").replace(/\s+/g, "");
        if (/^[0-9a-fA-F]+$/.test(hex)) {
          const evenHex = hex.length % 2 === 1 ? `${hex}0` : hex;
          currentLine += decodePdfStringBytes(Buffer.from(evenHex, "hex"), cmap);
        }
        i = close + 1;
        continue;
      }
    }
    if (ch === 0x54) { // T* Td TD Tm Tf
      const next = bytes[i + 1];
      if (next === 0x2a || next === 0x64 || next === 0x44) { // T*, Td, TD
        if (currentLine.trim()) flushLine();
        i += 2;
        continue;
      }
      if (next === 0x6d) { // Tm -> new text position line
        if (currentLine.trim()) flushLine();
        i += 2;
        continue;
      }
    }
    i += 1;
  }
  flushLine();
  return lines.join("\n");
}

/**
 * Pure Node 24 built-in PDF text layer extractor (`zlib` + `BT/ET` + `ToUnicode` CMap).
 * Runs with zero external binaries or network calls when `pdftotext` is unavailable.
 * @param {Buffer} pdfBuffer
 * @returns {string}
 */
export function extractPdfTextNative(pdfBuffer) {
  const rawLatin1 = pdfBuffer.toString("latin1");
  const streams = [];
  let cursor = 0;

  while (cursor < rawLatin1.length) {
    const streamIdx = rawLatin1.indexOf("stream", cursor);
    if (streamIdx === -1) break;
    let bodyStart = streamIdx + 6;
    if (rawLatin1[bodyStart] === "\r" && rawLatin1[bodyStart + 1] === "\n") bodyStart += 2;
    else if (rawLatin1[bodyStart] === "\n" || rawLatin1[bodyStart] === "\r") bodyStart += 1;
    else {
      cursor = streamIdx + 6;
      continue;
    }
    const endIdx = rawLatin1.indexOf("endstream", bodyStart);
    if (endIdx === -1) break;

    const dictHeader = rawLatin1.slice(Math.max(0, streamIdx - 400), streamIdx);
    const isFlate = /\/FlateDecode\b/.test(dictHeader);
    let streamBytes = pdfBuffer.subarray(bodyStart, endIdx);
    // Trim single trailing CR/LF before endstream
    if (streamBytes.length > 0 && streamBytes[streamBytes.length - 1] === 0x0a) streamBytes = streamBytes.subarray(0, streamBytes.length - 1);
    if (streamBytes.length > 0 && streamBytes[streamBytes.length - 1] === 0x0d) streamBytes = streamBytes.subarray(0, streamBytes.length - 1);

    let decodedText = "";
    if (isFlate) {
      try {
        decodedText = zlib.inflateSync(streamBytes).toString("latin1");
      } catch {
        try {
          decodedText = zlib.inflateRawSync(streamBytes).toString("latin1");
        } catch {
          decodedText = "";
        }
      }
    } else {
      decodedText = streamBytes.toString("latin1");
    }
    if (decodedText) streams.push(decodedText);
    cursor = endIdx + 9;
  }

  // Fallback for uncompressed content outside explicit stream delimiters
  if (streams.length === 0 && rawLatin1.includes("BT") && rawLatin1.includes("ET")) {
    streams.push(rawLatin1);
  }

  const cmap = new Map();
  for (const s of streams) parseToUnicodeCMap(s, cmap);

  const chunks = [];
  for (const s of streams) {
    if (!s.includes("BT") && !s.includes("Tj") && !s.includes("TJ")) continue;
    const text = extractTextFromContentStream(s, cmap);
    if (text) chunks.push(text);
  }
  return chunks.join("\n").slice(0, MAX_EXTRACTED_CHARS).trim();
}

/**
 * Extracts text locally without any AI tokens (`0 AI tokens`).
 * Order: 1) `pdftotext` (if present in OS) -> 2) native Node `zlib` PDF parser -> 3) `pdftoppm` + `tesseract` for scans/images.
 * Never makes network calls or executes shell interpolation.
 * @param {{ buffer: Buffer, filename?: string, mimeType?: string }} input
 */
export async function extractDocumentText({ buffer, filename = "polisa.pdf", mimeType, password = "" } = {}) {
  const actualMime = rozpoznajTyp(buffer, mimeType);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const cleanPassword = typeof password === "string" ? password : "";

  if (actualMime === "application/pdf") {
    let workingBuffer = buffer;
    let decryptedInRamAlg = null;

    if (isPdfEncrypted(buffer)) {
      if (!cleanPassword) {
        odrzucZaszyfrowanyPdf(buffer);
      }
      const dec = decryptPdfBufferInRam(buffer, cleanPassword);
      if (dec.ok) {
        workingBuffer = dec.buffer;
        decryptedInRamAlg = dec.algorithm;
        const ramText = extractPdfTextNative(workingBuffer);
        if (ramText.replace(/\s+/g, "").length >= 20) {
          return {
            status: "OK",
            mimeType: actualMime,
            filename: path.basename(String(filename)),
            sha256,
            sizeBytes: buffer.length,
            engineUsed: decryptedInRamAlg,
            aiTokensUsed: 0,
            warnings: wykryjWstrzykniecie(ramText),
            text: ramText,
          };
        }
      } else if (dec.code === "DOCUMENT_PASSWORD_INVALID") {
        throw new OcrPolicyError(
          "DOCUMENT_PASSWORD_INVALID",
          "Podane hasło do pliku PDF jest nieprawidłowe.",
          422,
        );
      }
    }

    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "arcatutela-ocr-"));
    try {
      const pdfPath = path.join(tmpDir, "document.pdf");
      await writeFile(pdfPath, workingBuffer, { mode: 0o600 });

      const pdftotextArgs =
        isPdfEncrypted(buffer) && !decryptedInRamAlg && cleanPassword
          ? ["-upw", cleanPassword, "-layout", "-enc", "UTF-8", pdfPath, "-"]
          : ["-layout", "-enc", "UTF-8", pdfPath, "-"];
      const pdftotextRes = await runToolSafe("pdftotext", pdftotextArgs, tmpDir);
      let text = "";
      let engineUsed = decryptedInRamAlg ?? "native-pdf-zlib";

      if (pdftotextRes.ok && pdftotextRes.stdout.trim().length > 0) {
        text = pdftotextRes.stdout.trim().slice(0, MAX_EXTRACTED_CHARS);
        engineUsed = decryptedInRamAlg ? `${decryptedInRamAlg}+pdftotext` : "local-pdftotext";
      } else if (isPdfEncrypted(buffer) && !decryptedInRamAlg && cleanPassword) {
        const qpdfOut = path.join(tmpDir, "unlocked.pdf");
        const pwFile = path.join(tmpDir, ".pw");
        await writeFile(pwFile, cleanPassword, { mode: 0o600 });
        try {
          const qpdfRes = await runToolSafe("qpdf", [`--password-file=${pwFile}`, "--decrypt", pdfPath, qpdfOut], tmpDir);
          if (qpdfRes.ok) {
            const unlockedBytes = await readFile(qpdfOut);
            text = extractPdfTextNative(unlockedBytes);
            engineUsed = "local-qpdf+native";
          } else {
            throw new OcrPolicyError(
              "DOCUMENT_ENCRYPTED_UNSUPPORTED",
              "Ten PDF używa szyfrowania nieobsługiwanego lokalnie bez narzędzi systemowych qpdf/pdftotext.",
              422,
            );
          }
        } finally {
          await rm(pwFile, { force: true });
        }
      } else {
        text = extractPdfTextNative(workingBuffer);
        engineUsed = decryptedInRamAlg ?? "native-pdf-zlib";
      }

      if (text.replace(/\s+/g, "").length >= 20) {
        return {
          status: "OK",
          mimeType: actualMime,
          filename: path.basename(String(filename)),
          sha256,
          sizeBytes: buffer.length,
          engineUsed,
          aiTokensUsed: 0,
          warnings: wykryjWstrzykniecie(text),
          text,
        };
      }

      // Scanned PDF fallback: 150 DPI first, retry at 300 DPI for fine print
      let bestOcrText = "";
      for (const [dpi, lastPage] of [[150, "10"], [300, "5"]]) {
        const prefix = path.join(tmpDir, `page${dpi}`);
        const ppmRes = await runToolSafe("pdftoppm", ["-png", "-r", String(dpi), "-f", "1", "-l", lastPage, pdfPath, prefix], tmpDir);
        if (!ppmRes.ok) break;
        const files = (await readdir(tmpDir)).filter((f) => f.startsWith(`page${dpi}`) && f.endsWith(".png")).sort();
        const ocrParts = [];
        for (const imgFile of files) {
          const tess = await runToolSafe("tesseract", [path.join(tmpDir, imgFile), "stdout", "-l", "pol+eng", "--psm", "3"], tmpDir);
          if (tess.ok && tess.stdout.trim()) ocrParts.push(tess.stdout.trim());
        }
        const ocrText = ocrParts.join("\n").slice(0, MAX_EXTRACTED_CHARS).trim();
        if (ocrText.length > bestOcrText.length) bestOcrText = ocrText;
        if (bestOcrText.length >= 80) break;
      }
      if (bestOcrText.length > 0) {
        return {
          status: "OK",
          mimeType: actualMime,
          filename: path.basename(String(filename)),
          sha256,
          sizeBytes: buffer.length,
          engineUsed: "local-tesseract",
          aiTokensUsed: 0,
          warnings: wykryjWstrzykniecie(bestOcrText),
          text: bestOcrText,
        };
      }

      return {
        status: "SCAN_NO_LOCAL_OCR",
        mimeType: actualMime,
        filename: path.basename(String(filename)),
        sha256,
        sizeBytes: buffer.length,
        engineUsed: "none",
        aiTokensUsed: 0,
        warnings: ["SCAN_NO_LOCAL_OCR"],
        text: "",
      };
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  }

  // Image input (PNG / JPEG): try local tesseract only
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "arcatutela-img-ocr-"));
  try {
    const ext = actualMime === "image/png" ? "png" : "jpg";
    const imgPath = path.join(tmpDir, `scan.${ext}`);
    await writeFile(imgPath, buffer, { mode: 0o600 });
    const tess = await runToolSafe("tesseract", [imgPath, "stdout", "-l", "pol+eng", "--psm", "3"], tmpDir);
    const ocrText = tess.ok ? tess.stdout.trim().slice(0, MAX_EXTRACTED_CHARS) : "";
    if (!ocrText) {
      return {
        status: "SCAN_NO_LOCAL_OCR",
        mimeType: actualMime,
        filename: path.basename(String(filename)),
        sha256,
        sizeBytes: buffer.length,
        engineUsed: "none",
        aiTokensUsed: 0,
        warnings: ["SCAN_NO_LOCAL_OCR"],
        text: "",
      };
    }
    return {
      status: "OK",
      mimeType: actualMime,
      filename: path.basename(String(filename)),
      sha256,
      sizeBytes: buffer.length,
      engineUsed: "local-tesseract",
      aiTokensUsed: 0,
      warnings: wykryjWstrzykniecie(ocrText),
      text: ocrText,
    };
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Deterministic synthetic PDF generator with optional FlateDecode compression.
 * Zero external packages, computes exact xref offsets, used in tests and Demo PDF downloads (`0 PII`).
 * @param {string[]} lines
 * @param {{ compress?: boolean }} [opts]
 * @returns {Buffer}
 */
export function buildSyntheticPdf(lines, { compress = false } = {}) {
  const safeLines = Array.isArray(lines) && lines.length ? lines : ["Arca Tutela — Polisa syntetyczna (0 PII)"];
  const escapePdf = (txt) => String(txt).replace(/([()\\])/gu, "\\$1");
  const asciiOnly = (txt) =>
    String(txt)
      .replace(/ą/g, "a").replace(/ć/g, "c").replace(/ę/g, "e").replace(/ł/g, "l")
      .replace(/ń/g, "n").replace(/ó/g, "o").replace(/ś/g, "s").replace(/ź/g, "z").replace(/ż/g, "z")
      .replace(/Ą/g, "A").replace(/Ć/g, "C").replace(/Ę/g, "E").replace(/Ł/g, "L")
      .replace(/Ń/g, "N").replace(/Ó/g, "O").replace(/Ś/g, "S").replace(/Ź/g, "Z").replace(/Ż/g, "Z")
      .replace(/[^\x20-\x7e]/g, " ");

  const content = safeLines
    .map((line, idx) => `BT /F1 11 Tf 40 ${780 - idx * 18} Td (${escapePdf(asciiOnly(line))}) Tj ET`)
    .join("\n");

  const rawStream = Buffer.from(content, "latin1");
  const payloadBuf = compress ? zlib.deflateSync(rawStream) : rawStream;
  const filterHeader = compress ? " /Filter /FlateDecode" : "";

  const headerObj = Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "latin1");
  const pagesObj = Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "latin1");
  const pageObj = Buffer.from(
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "latin1",
  );
  const streamObj = Buffer.concat([
    Buffer.from(`<< /Length ${payloadBuf.length}${filterHeader} >>\nstream\n`, "latin1"),
    payloadBuf,
    Buffer.from("\nendstream", "latin1"),
  ]);
  const fontObj = Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "latin1");

  const objects = [headerObj, pagesObj, pageObj, streamObj, fontObj];
  const chunks = [Buffer.from("%PDF-1.4\n", "latin1")];
  let offset = chunks[0].length;
  const offsets = [];

  for (let idx = 0; idx < objects.length; idx += 1) {
    offsets.push(offset);
    const prefix = Buffer.from(`${idx + 1} 0 obj\n`, "latin1");
    const suffix = Buffer.from("\nendobj\n", "latin1");
    chunks.push(prefix, objects[idx], suffix);
    offset += prefix.length + objects[idx].length + suffix.length;
  }

  const startXref = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, "0")} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(chunks);
}

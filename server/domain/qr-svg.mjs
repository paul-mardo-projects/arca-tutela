/**
 * Pure zero-dependency QR Code SVG generator (ISO/IEC 18004 byte mode, versions 1–10, ECC M/H).
 * Used exclusively for non-secret L0 ICE cards and separate individual Shamir recovery share sheets.
 */

// GF(256) log/exp tables with primitive polynomial 0x11d
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
let x = 1;
for (let i = 0; i < 255; i += 1) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data, 0);
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef === 0) continue;
    for (let j = 0; j < gen.length; j += 1) {
      res[i + j] ^= gfMul(gen[j], coef);
    }
  }
  return res.slice(data.length);
}

// Version specs (ECC Level M): [version, totalDataCodewords, ecPerBlock, numBlocks, alignCenters]
const VERSIONS_M = [
  null,
  [1, 16, 10, 1, []],
  [2, 28, 16, 1, [6, 18]],
  [3, 44, 26, 1, [6, 22]],
  [4, 64, 18, 2, [6, 26]],
  [5, 86, 24, 2, [6, 30]],
  [6, 108, 16, 4, [6, 34]],
  [7, 124, 18, 4, [6, 22, 38]],
  [8, 154, 22, 4, [6, 24, 42]],
  [9, 182, 22, 5, [6, 26, 46]],
  [10, 216, 26, 5, [6, 28, 50]],
];

function selectVersionM(byteLen) {
  for (let v = 1; v <= 10; v += 1) {
    const dataCw = VERSIONS_M[v][1];
    const headerBits = 4 + (v <= 9 ? 8 : 16);
    if (headerBits + byteLen * 8 <= dataCw * 8) return v;
  }
  return null;
}

function buildCodewordsM(bytes, version) {
  const [, totalData, ecPerBlock, numBlocks] = VERSIONS_M[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // byte mode
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    dataCw.push(byte);
  }
  let padToggle = true;
  while (dataCw.length < totalData) {
    dataCw.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  // Split into equal/nearly equal RS blocks
  const baseSize = Math.floor(totalData / numBlocks);
  const extraBlocks = totalData % numBlocks;
  const blocks = [];
  let pos = 0;
  for (let b = 0; b < numBlocks; b += 1) {
    const sz = baseSize + (b >= numBlocks - extraBlocks ? 1 : 0);
    const slice = Uint8Array.from(dataCw.slice(pos, pos + sz));
    pos += sz;
    blocks.push({ data: slice, ec: rsEncode(slice, ecPerBlock) });
  }

  const out = [];
  const maxDataLen = baseSize + (extraBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of blocks) if (i < blk.data.length) out.push(blk.data[i]);
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (const blk of blocks) out.push(blk.ec[i]);
  }
  return out;
}

function formatBitsM(mask) {
  // ECC level M = 00 -> 5-bit data = (0b00 << 3) | mask
  let data = (0b00 << 3) | mask;
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function versionBits(version) {
  let rem = version << 12;
  const poly = 0b1111100100101;
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function createMatrix(version) {
  const size = 17 + version * 4;
  const grid = Array.from({ length: size }, () => new Uint8Array(size));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setFixed = (r, c, v) => {
    if (r >= 0 && c >= 0 && r < size && c < size) {
      grid[r][c] = v ? 1 : 0;
      reserved[r][c] = 1;
    }
  };

  const drawFinder = (tr, tc) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark = inside && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFixed(tr + r, tc + c, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  const centers = VERSIONS_M[version][4];
  for (const cr of centers) {
    for (const cc of centers) {
      if (reserved[cr][cc]) continue;
      for (let r = -2; r <= 2; r += 1) {
        for (let c = -2; c <= 2; c += 1) {
          const dark = Math.max(Math.abs(r), Math.abs(c)) === 2 || (r === 0 && c === 0);
          setFixed(cr + r, cc + c, dark);
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFixed(8, i, false);
      setFixed(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFixed(8, size - 1 - i, false);
    if (i < 7) setFixed(size - 1 - i, 8, false);
  }
  setFixed(size - 8, 8, true);

  if (version >= 7) {
    const vb = versionBits(version);
    for (let i = 0; i < 18; i += 1) {
      const bit = Boolean((vb >>> i) & 1);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFixed(b, a, bit);
      setFixed(a, b, bit);
    }
  }
  return { size, grid, reserved };
}

function applyMaskAndFormat(baseGrid, reserved, size, codewords, maskId) {
  const g = baseGrid.map((row) => new Uint8Array(row));
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx;
        if (reserved[r][c]) continue;
        let bit = 0;
        if (bitIdx < codewords.length * 8) {
          bit = (codewords[Math.floor(bitIdx / 8)] >>> (7 - (bitIdx % 8))) & 1;
          bitIdx += 1;
        }
        const flip =
          maskId === 0 ? (r + c) % 2 === 0
            : maskId === 1 ? r % 2 === 0
              : maskId === 2 ? c % 3 === 0
                : (r + c) % 3 === 0;
        g[r][c] = flip ? bit ^ 1 : bit;
      }
    }
    upward = !upward;
  }

  const fb = formatBitsM(maskId);
  for (let i = 0; i <= 5; i += 1) g[8][i] = (fb >>> i) & 1;
  g[8][7] = (fb >>> 6) & 1;
  g[8][8] = (fb >>> 7) & 1;
  g[7][8] = (fb >>> 8) & 1;
  for (let i = 9; i <= 14; i += 1) g[14 - i][8] = (fb >>> i) & 1;

  for (let i = 0; i < 8; i += 1) g[8][size - 1 - i] = (fb >>> i) & 1;
  for (let i = 0; i < 7; i += 1) g[size - 1 - i][8] = (fb >>> (14 - i)) & 1;
  g[size - 8][8] = 1;
  return g;
}

/**
 * Generates a deterministic QR code matrix + clean inline SVG string (level M).
 * Throws if payload exceeds version 10 capacity (213 bytes).
 * @param {string} text
 * @param {{ moduleSize?: number, quietZone?: number, label?: string }} [opts]
 */
export function generateQrSvg(text, { moduleSize = 4, quietZone = 4, label = "Kod QR" } = {}) {
  const bytes = Buffer.from(String(text ?? ""), "utf8");
  const version = selectVersionM(bytes.length);
  if (!version) {
    throw new Error(`Tekst QR przekracza maksymalną pojemność wersji 10 M (213 B, podano ${bytes.length} B).`);
  }
  const codewords = buildCodewordsM(bytes, version);
  const { size, grid, reserved } = createMatrix(version);
  // Use mask 0 (or pick lowest run-length penalty among masks 0..3)
  let best = null;
  let bestScore = Infinity;
  for (let m = 0; m < 4; m += 1) {
    const candidate = applyMaskAndFormat(grid, reserved, size, codewords, m);
    let score = 0;
    for (let r = 0; r < size; r += 1) {
      let run = 1;
      for (let c = 1; c < size; c += 1) {
        if (candidate[r][c] === candidate[r][c - 1]) run += 1;
        else {
          if (run >= 5) score += run - 2;
          run = 1;
        }
      }
      if (run >= 5) score += run - 2;
    }
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  const totalModules = size + quietZone * 2;
  const px = totalModules * moduleSize;
  const rects = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (best[r][c]) {
        rects.push(`<rect x="${(c + quietZone) * moduleSize}" y="${(r + quietZone) * moduleSize}" width="${moduleSize}" height="${moduleSize}" />`);
      }
    }
  }
  const safeLabel = String(label).replace(/[&<>"']/g, "");
  return {
    version,
    size,
    matrix: best,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${px} ${px}" width="${px}" height="${px}" role="img" aria-label="${safeLabel}"><rect width="${px}" height="${px}" fill="#ffffff"/><g fill="#111827">${rects.join("")}</g></svg>`,
  };
}

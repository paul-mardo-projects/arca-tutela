import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDemoVaultData } from "../samples/demo-vault.mjs";
import { verifyAndMatchSnapshot } from "./domain/catalog-offline.mjs";
import {
  buildCrisisTimeline,
  evaluateBrokerTaxAsset,
  evaluateDigitalLegacyAudit,
  evaluateExtendedEstateAudit,
  evaluateFamilyAndMinorRisks,
  evaluateJdgSuccession,
  evaluateLimitation819,
  evaluateMortgageSwap,
} from "./domain/deadlines.mjs";
import { formatNeutralGap, lintKnfIdd, sortInsurersNeutral } from "./domain/knf-guard.mjs";
import { getProductCategories, getTaxonomy } from "./domain/taxonomy.mjs";
import { obliczPotrzebeKapitalowa, projectPortfolio, simulateNetWithdrawal } from "./domain/tvm.mjs";
import { checkFreshness, lintGriefCopy } from "./domain/ux-lint.mjs";
import { AgeFormatError, buildArchivalPackage, DEFAULT_AGE_SCRYPT_LOG_N } from "./vault/age.mjs";
import { CryptoPolicyError, splitRecovery2of2, splitRecovery2of3, splitRecoveryKofN } from "./vault/crypto.mjs";
import { assertSafeVaultDir, defaultSafeVaultDir, VaultSafetyError } from "./vault/git-guard.mjs";
import { buildDeadlinesIcs, buildExpiryTimeline } from "./domain/expiry-calendar.mjs";
import { generateQrSvg } from "./domain/qr-svg.mjs";
import { AztecDecodeError, decodePolishDrAztecBase64, readAztecFromImageViaZbar } from "./vault/aztec-dr-decoder.mjs";
import { parsePoliciesCsv } from "./vault/csv-import.mjs";
import { buildSyntheticPdf, extractDocumentText, OcrPolicyError } from "./vault/policy-ocr.mjs";
import { parseInsurerPolicyText } from "./vault/policy-ocr-parser.mjs";
import { projectForLevel, projectWalletMedicalCard, SchemaError, SecretForbiddenError } from "./vault/schema.mjs";
import { createVaultStore, VaultStoreError } from "./vault/store.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(HERE, "../public");
const MAX_BODY_BYTES = 1 * 1024 * 1024;
const MAX_UPLOAD_BODY_BYTES = 15 * 1024 * 1024;
const SESSION_TTL_MS = 15 * 60 * 1000;

const ASSETS = new Map([
  ["/", ["index.html", "text/html"]],
  ["/app.mjs", ["app.mjs", "text/javascript"]],
  ["/padlock-shader.mjs", ["padlock-shader.mjs", "text/javascript"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/manifest.webmanifest", ["manifest.webmanifest", "application/manifest+json"]],
  ["/sw.js", ["pwa/sw.js", "text/javascript"]],
  ["/pwa/register.mjs", ["pwa/register.mjs", "text/javascript"]],
  ["/pwa/icon.svg", ["pwa/icon.svg", "image/svg+xml"]],
]);

const MUTATION_POST_ONLY_PREFIXES = [
  "/api/vault/init",
  "/api/vault/unlock",
  "/api/vault/lock",
  "/api/vault/demo",
  "/api/vault/records",
  "/api/vault/policies/renew",
  "/api/vault/ocr-pdf",
  "/api/vault/decode-aztec",
  "/api/vault/import-csv",
  "/api/vault/attachments",
  "/api/export/",
  "/api/domain/",
];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sendResponse(res, status, body, type = "application/json") {
  res.writeHead(status, {
    "Content-Type": type.startsWith("image/svg") || type.startsWith("text/") || type === "application/json" || type === "application/manifest+json"
      ? `${type}; charset=utf-8`
      : type,
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

function sendBinaryDownload(res, { filename, mimeType, sha256, buffer }) {
  const safeName = String(filename || "polisa.pdf").replace(/[^\w.\- ()]/g, "_") || "polisa.pdf";
  res.writeHead(200, {
    "Content-Type": mimeType || "application/pdf",
    "Content-Disposition": `attachment; filename="${safeName}"`,
    "Content-Length": String(buffer.length),
    "X-Attachment-Sha256": String(sha256 || ""),
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(buffer);
}

function sendError(res, status, code, message, extraHeaders = {}) {
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  sendResponse(res, status, { error: true, code, message });
}

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  const ct = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (ct !== "application/json") {
    throw new VaultStoreError("UNSUPPORTED_MEDIA_TYPE", "Wymagany nagłówek Content-Type: application/json.", 415);
  }
  const limitMiB = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new VaultStoreError("BODY_TOO_LARGE", `Żądanie przekracza limit ${limitMiB} MiB.`, 413);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > maxBytes) {
      throw new VaultStoreError("BODY_TOO_LARGE", `Żądanie przekracza limit ${limitMiB} MiB.`, 413);
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new VaultStoreError("INVALID_JSON", "Niepoprawny JSON w ciele żądania.", 400);
  }
}

function renderEnvelopeHtml(projection) {
  const level = projection.level;
  const contactsHtml = (projection.emergencyContacts ?? [])
    .map((c) => `<li><strong>${escapeHtml(c.etykieta)}</strong> (${escapeHtml(c.relacja)}) — tel: ${escapeHtml(c.telefonAwaryjny)}</li>`)
    .join("");

  if (level === "L0") {
    return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Koperta L0 Arca Tutela</title></head><body>
      <h1>Karta Awaryjna Poziom L0 (Bez diagnoz, PESEL i IBAN)</h1>
      <p>${escapeHtml(projection.vaultLocationHint)}</p>
      <h2>Kontakty awaryjne</h2><ul>${contactsHtml || "<li>Brak wpisanych kontaktów awaryjnych</li>"}</ul>
    </body></html>`;
  }

  const categoryLabels = new Map(getProductCategories().map((c) => [c.id, c.label]));
  const policies = projection.entities?.Polisa ?? [];
  const polHtml = policies
    .map((p) => {
      const sum = Array.isArray(p.zakres) ? p.zakres.map((z) => `${escapeHtml(z.ryzyko)}: ${escapeHtml(z.suma ?? "-")} ${escapeHtml(z.waluta ?? "PLN")}`).join(", ") : "-";
      const kat = p.kategoriaProduktu ? ` [${escapeHtml(categoryLabels.get(p.kategoriaProduktu) ?? p.kategoriaProduktu)}]` : "";
      const veh = p.pojazd ? ` | Pojazd: ${escapeHtml(p.pojazd.markaModel ?? "-")} (${escapeHtml(p.pojazd.nrRejestracyjny ?? "-")})` : "";
      const files =
        Array.isArray(p.zalaczniki) && p.zalaczniki.length
          ? ` | Załączniki PDF: ${p.zalaczniki.map((a) => escapeHtml(a.filename ?? "polisa.pdf")).join(", ")}`
          : "";
      return `<li><strong>${escapeHtml(p.typProduktu)}</strong>${kat} | TU: ${escapeHtml(p.ubezpieczycielNazwa ?? "-")} | Forma: ${escapeHtml(p.forma ?? "-")} | Nr: ${escapeHtml(p.numerPolisy ?? "(ukryty w L1)")}${veh} | Zakres: ${sum}${files}</li>`;
    })
    .join("");

  const docsHtml = (projection.entities?.DokumentPrawny ?? [])
    .map((d) => `<li><strong>${escapeHtml(d.typ)}</strong> (${escapeHtml(d.forma ?? "-")}) | Data: ${escapeHtml(d.data ?? "-")} | Oryginał: ${escapeHtml(d.gdzieOryginal ?? "(ukryte w L1)")}</li>`)
    .join("");

  const assetsHtml = (projection.entities?.Aktywo ?? [])
    .map((a) => `<li><strong>${escapeHtml(a.klasa)}</strong> (${escapeHtml(a.instytucjaNazwa ?? "-")}) | Uposażony wskazany: ${escapeHtml(a.osobaUprawnionaWskazana ?? "nie-wiem")}</li>`)
    .join("");

  const digitalHtml = (projection.entities?.CyfroweZycie ?? [])
    .map((c) => `<li><strong>${escapeHtml(c.platforma ?? c.kategoria ?? "-")}</strong>: ${escapeHtml(c.usluga ?? "(ukryte w L1)")}</li>`)
    .join("");

  const recHtml = (projection.entities?.Wierzytelnosc ?? [])
    .map((w) => `<li><strong>${escapeHtml(w.typ ?? "wierzytelnosc")}</strong>: ${escapeHtml(w.dluznikLubZrodlo ?? "(ukryte w L1)")}</li>`)
    .join("");

  const physHtml = (projection.entities?.MajatekFizyczny ?? [])
    .map((m) => `<li><strong>${escapeHtml(m.kategoria ?? "-")}</strong>: ${escapeHtml(m.nazwa ?? "(ukryte w L1)")}</li>`)
    .join("");

  const homeHtml = (projection.entities?.InstrukcjaDomowa ?? [])
    .map((h) => `<li><strong>${escapeHtml(h.kategoria ?? "-")}</strong>: ${escapeHtml(h.tytul ?? "-")}</li>`)
    .join("");

  const b9Note = level === "L3" ? "<p><strong>Poziom L3 zawiera dane wrażliwe B9/art. 10 — przechowuj z dala od osób nieuprawnionych.</strong></p>" : "";
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Koperta ${escapeHtml(level)} Arca Tutela</title></head><body>
    <h1>Teczka Rodzinna Arca Tutela — Poziom ${escapeHtml(level)}</h1>
    ${b9Note}
    <h2>Kontakty zaufane</h2><ul>${contactsHtml || "<li>Brak kontaktów</li>"}</ul>
    <h2>Polisy</h2><ul>${polHtml || "<li>Brak polis</li>"}</ul>
    <h2>Dokumenty prawne</h2><ul>${docsHtml || "<li>Brak dokumentów</li>"}</ul>
    <h2>Aktywa</h2><ul>${assetsHtml || "<li>Brak aktywów</li>"}</ul>
    <h2>Życie cyfrowe</h2><ul>${digitalHtml || "<li>Brak wpisów</li>"}</ul>
    <h2>Wierzytelności</h2><ul>${recHtml || "<li>Brak wpisów</li>"}</ul>
    <h2>Majątek fizyczny</h2><ul>${physHtml || "<li>Brak wpisów</li>"}</ul>
    <h2>Instrukcja domu i etatu/firmy</h2><ul>${homeHtml || "<li>Brak wpisów</li>"}</ul>
  </body></html>`;
}

function renderMedicalCardHtml(cardData) {
  const cardsHtml = (cardData.cards ?? [])
    .map(
      (c) =>
        `<li><strong>${escapeHtml(c.etykieta)}</strong> | Krew: ${escapeHtml(c.grupaKrwi ?? "-")} | Alergie: ${escapeHtml(c.alergieKrytyczne ?? "-")} | Leki: ${escapeHtml(c.lekiStale ?? "-")} | Dawca: ${escapeHtml(c.dawcaOrganow ?? "-")} | Terapia: ${escapeHtml(c.decyzjaUporczywaTerapia ?? "-")}</li>`,
    )
    .join("");
  const contactsHtml = (cardData.emergencyContacts ?? [])
    .map((c) => `<li><strong>${escapeHtml(c.etykieta)}</strong> (${escapeHtml(c.relacja)}): ${escapeHtml(c.telefonAwaryjny)}</li>`)
    .join("");
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Karta Medyczna do Portfela Arca Tutela</title></head><body>
    <h1>Karta Medyczna do Portfela (Arca Tutela)</h1>
    <p>${escapeHtml(cardData.note)}</p>
    <h2>Dane medyczne (Warstwa B9)</h2><ul>${cardsHtml || "<li>Brak uzupełnionych kart medycznych</li>"}</ul>
    <h2>Kontakty awaryjne ICE</h2><ul>${contactsHtml || "<li>Brak kontaktów awaryjnych</li>"}</ul>
  </body></html>`;
}

function buildRehearsalIcs(startDateStr) {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(startDateStr ?? ""))
    ? String(startDateStr).replaceAll("-", "")
    : new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ArcaTutela//LocalVault//PL",
    "BEGIN:VEVENT",
    `UID:arcatutela-rehearsal-${cleanDate}`,
    `DTSTART;VALUE=DATE:${cleanDate}`,
    "RRULE:FREQ=MONTHLY;INTERVAL=6",
    "SUMMARY:Przeglad domowy",
    "DESCRIPTION:Polroczna proba generalna dokumentow rodzinnych i aktualnosci uposazen.",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/**
 * Creates a hardened loopback-only Arca Tutela server instance.
 * Refuses startup on non-loopback hosts or vault paths inside a Git repo.
 * @param {{ host?: string, port?: number, vaultDir?: string, clock?: () => Date }} [opts]
 */
export function createArcaTutelaApp({
  host = process.env.ARCA_TUTELA_HOST ?? "127.0.0.1",
  port = Number(process.env.ARCA_TUTELA_PORT ?? 3090),
  vaultDir = process.env.ARCA_TUTELA_VAULT_DIR ?? defaultSafeVaultDir(),
  clock = () => new Date(),
} = {}) {
  if (host !== "127.0.0.1" && host !== "::1") {
    throw new VaultSafetyError("NON_LOOPBACK_HOST", `Serwer Arca Tutela może słuchać wyłącznie na loopback (127.0.0.1 / ::1), podano: ${host}`);
  }

  const store = createVaultStore({ vaultDir, clock });
  let sessionToken = null;
  let sessionLastActiveMs = 0;
  let demoSession = null;
  let boundPort = port;

  function clearSession() {
    sessionToken = null;
    sessionLastActiveMs = 0;
    demoSession = null;
    store.lock();
  }

  function mintSession({ demo = false } = {}) {
    sessionToken = crypto.randomBytes(32).toString("hex");
    sessionLastActiveMs = clock().getTime();
    demoSession = demo ? createDemoVaultData() : null;
    return sessionToken;
  }

  function isSessionValid(reqToken) {
    if (!sessionToken || !reqToken || typeof reqToken !== "string") return false;
    const nowMs = clock().getTime();
    if (nowMs - sessionLastActiveMs > SESSION_TTL_MS) {
      clearSession();
      return false;
    }
    const a = Buffer.from(sessionToken, "utf8");
    const b = Buffer.from(reqToken, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    sessionLastActiveMs = nowMs;
    return true;
  }

  function isAllowedHost(hostHeader) {
    if (!hostHeader || typeof hostHeader !== "string") return false;
    const lower = hostHeader.trim().toLowerCase();
    return (
      lower === `127.0.0.1:${boundPort}` ||
      lower === `localhost:${boundPort}` ||
      lower === `[::1]:${boundPort}`
    );
  }

  function isAllowedOrigin(originHeader) {
    if (!originHeader) return true;
    const lower = String(originHeader).trim().toLowerCase();
    return (
      lower === `http://127.0.0.1:${boundPort}` ||
      lower === `http://localhost:${boundPort}` ||
      lower === `http://[::1]:${boundPort}`
    );
  }

  async function currentEntities() {
    if (demoSession) return demoSession.entities;
    const status = store.getStatus();
    return store.listRecords({ includeB9: status.b9Unlocked });
  }

  function runFullAudit(entities, overrides = {}) {
    const policies = entities.Polisa ?? [];
    const persons = entities.Osoba ?? [];
    const docs = entities.DokumentPrawny ?? [];
    const assets = entities.Aktywo ?? [];
    const digitalItems = entities.CyfroweZycie ?? [];
    const standingOrders = entities.ZlecenieStale ?? [];
    const receivables = entities.Wierzytelnosc ?? [];
    const physicalAssets = entities.MajatekFizyczny ?? [];
    const now = clock();

    const limitationChecks = policies.map((p) => ({
      policyId: p.id,
      ...evaluateLimitation819({
        eventDate: overrides.limitationEventDate ?? p.eventDate ?? now.toISOString().slice(0, 10),
        claimFiledDate: p.claimFiledDate ?? null,
        writtenDecisionDeliveredDate: p.writtenDecisionDeliveredDate ?? null,
        now,
      }),
    }));

    const mortgageChecks = policies
      .filter((p) => p.forma === "grupowa-bank")
      .map((p) => ({
        policyId: p.id,
        ...evaluateMortgageSwap({
          hasBankWrittenAcceptance: p.hasBankWrittenAcceptance,
          hasCessionConfirmed: p.hasCessionConfirmed,
          oldPolicyEndDate: p.oldPolicyEndDate,
          newPolicyStartDate: p.newPolicyStartDate,
        }),
      }));

    const familyAudit = evaluateFamilyAndMinorRisks({ policies, persons, legalDocs: docs });
    const jdgAudit = evaluateJdgSuccession(
      overrides.jdg ?? {
        shareNumerator: 86,
        shareDenominator: 100,
        appointedBeforeDeath: false,
        effectiveDate: now.toISOString().slice(0, 10),
        isDeceased: false,
      },
    );
    const brokerChecks = assets.map((a) => ({ assetId: a.id, ...evaluateBrokerTaxAsset(a) }));
    const digitalAudit = evaluateDigitalLegacyAudit({ digitalItems, standingOrders, persons });
    const extendedEstateAudit = evaluateExtendedEstateAudit({
      assets,
      debts: entities.Zobowiazanie ?? [],
      receivables,
      physicalAssets,
      legalDocs: docs,
      persons,
      policies,
      now,
    });

    return {
      limitationChecks,
      mortgageChecks,
      familyAudit,
      jdgAudit,
      brokerChecks,
      digitalAudit,
      extendedEstateAudit,
    };
  }

  const server = createServer(async (req, res) => {
    try {
      const hostHeader = req.headers.host;
      if (!isAllowedHost(hostHeader)) {
        return sendError(res, 403, "FORBIDDEN_HOST", "Odrzucono obcy nagłówek Host.");
      }

      if (req.method !== "GET" && req.method !== "HEAD" && !isAllowedOrigin(req.headers.origin)) {
        return sendError(res, 403, "FORBIDDEN_ORIGIN", "Odrzucono żądanie z niedozwolonego Origin.");
      }

      const url = new URL(req.url ?? "/", `http://127.0.0.1:${boundPort}`);
      const pathname = url.pathname;

      if (ASSETS.has(pathname)) {
        if (req.method !== "GET" && req.method !== "HEAD") {
          return sendError(res, 405, "METHOD_NOT_ALLOWED", "Zasoby statyczne obsługują tylko GET/HEAD.");
        }
        const [relFile, mime] = ASSETS.get(pathname);
        const content = await readFile(path.join(PUBLIC_DIR, relFile));
        return sendResponse(res, 200, req.method === "HEAD" ? "" : content, mime);
      }

      if ((req.method === "GET" || req.method === "HEAD") && MUTATION_POST_ONLY_PREFIXES.some((p) => pathname === p || pathname.startsWith(p))) {
        return sendError(res, 405, "METHOD_NOT_ALLOWED", "Operacje mutujące i domenowe wymagają metody POST.", { Allow: "POST" });
      }

      if (pathname === "/api/health" && req.method === "GET") {
        const initialized = await store.isInitialized();
        const st = store.getStatus();
        return sendResponse(res, 200, {
          status: "ok",
          initialized,
          unlocked: Boolean(sessionToken && (st.unlocked || demoSession)),
          b9Unlocked: Boolean(st.b9Unlocked),
          demoMode: Boolean(demoSession),
          vaultRevision: demoSession ? demoSession.vaultRevision : st.vaultRevision,
        });
      }

      if (pathname === "/api/vault/taxonomy" && req.method === "GET") {
        return sendResponse(res, 200, getTaxonomy());
      }

      if (pathname === "/api/vault/demo" && req.method === "POST") {
        await readJsonBody(req);
        store.lock();
        const token = mintSession({ demo: true });
        return sendResponse(res, 200, { sessionToken: token, demoMode: true, vaultRevision: 1 });
      }

      if (pathname === "/api/vault/init" && req.method === "POST") {
        const body = await readJsonBody(req);
        demoSession = null;
        const result = await store.init({ passphrase: body.passphrase, unlockB9: body.unlockB9 ?? true });
        const token = mintSession({ demo: false });
        return sendResponse(res, 201, { sessionToken: token, ...result });
      }

      if (pathname === "/api/vault/unlock" && req.method === "POST") {
        const body = await readJsonBody(req);
        demoSession = null;
        let result;
        if (body.recoveryKeyHex) {
          result = await store.unlockWithRecoveryKey({
            recoveryKeyHex: body.recoveryKeyHex,
            newPassphrase: body.newPassphrase,
            unlockB9: body.unlockB9 ?? true,
          });
        } else {
          result = await store.unlock({ passphrase: body.passphrase, unlockB9: body.unlockB9 ?? false });
        }
        const token = mintSession({ demo: false });
        return sendResponse(res, 200, { sessionToken: token, ...result });
      }

      const tokenHeader = req.headers["x-arcatutela-token"];
      if (!isSessionValid(tokenHeader)) {
        return sendError(res, 401, "UNAUTHORIZED", "Wymagany aktywny token sesji X-ArcaTutela-Token.");
      }

      if (pathname === "/api/vault/lock" && req.method === "POST") {
        await readJsonBody(req);
        clearSession();
        return sendResponse(res, 200, { locked: true });
      }

      if (pathname === "/api/vault/state" && req.method === "GET") {
        const entities = await currentEntities();
        const st = store.getStatus();
        return sendResponse(res, 200, {
          demoMode: Boolean(demoSession),
          b9Unlocked: Boolean(st.b9Unlocked),
          vaultRevision: demoSession ? demoSession.vaultRevision : st.vaultRevision,
          auditSummary: demoSession ? { valid: true, count: 0, headHash: null, lastEventAt: null } : (st.auditSummary ?? null),
          entities,
        });
      }

      if (pathname === "/api/vault/records" && req.method === "POST") {
        if (demoSession) {
          return sendError(res, 403, "DEMO_READ_ONLY", "Tryb Demo jest tylko do odczytu. Zainicjuj sejf lokalny.");
        }
        const body = await readJsonBody(req);
        const saved = await store.putRecord(body.entityType, body.record);
        return sendResponse(res, 201, saved);
      }

      if (pathname === "/api/vault/policies/renew" && req.method === "POST") {
        if (demoSession) {
          return sendError(res, 403, "DEMO_READ_ONLY", "Tryb Demo jest tylko do odczytu.");
        }
        const body = await readJsonBody(req);
        const renewed = await store.renewPolicy(body.previousPolicyId, body.newPolicyPatch);
        return sendResponse(res, 201, renewed);
      }

      if (pathname === "/api/vault/ocr-pdf" && req.method === "POST") {
        const body = await readJsonBody(req, MAX_UPLOAD_BODY_BYTES);
        const rawB64 = String(body.fileBase64 ?? "").replace(/^data:[^;]+;base64,/, "").trim();
        const buffer = rawB64 ? Buffer.from(rawB64, "base64") : Buffer.alloc(0);
        const ocr = await extractDocumentText({
          buffer,
          filename: body.filename ?? "polisa.pdf",
          mimeType: body.mimeType,
          password: typeof body.password === "string" ? body.password : "",
        });
        const parsed = parseInsurerPolicyText(ocr.text);
        return sendResponse(res, 200, {
          status: ocr.status,
          filename: ocr.filename,
          mimeType: ocr.mimeType,
          sha256: ocr.sha256,
          sizeBytes: ocr.sizeBytes,
          engineUsed: ocr.engineUsed,
          aiTokensUsed: 0,
          profileId: parsed.profileId,
          confidence: parsed.confidence,
          warnings: ocr.warnings,
          extractedTextPreview: ocr.text.slice(0, 1200),
          proposal: parsed.proposal,
          evidence: parsed.evidence,
          gaps: parsed.gaps,
        });
      }

      if (pathname === "/api/vault/decode-aztec" && req.method === "POST") {
        const body = await readJsonBody(req, MAX_UPLOAD_BODY_BYTES);
        let b64 = typeof body.payloadBase64 === "string" ? body.payloadBase64.trim() : "";
        if (!b64 && typeof body.imageBase64 === "string" && body.imageBase64.trim()) {
          const rawImg = Buffer.from(body.imageBase64.replace(/^data:[^;]+;base64,/, "").trim(), "base64");
          const ext = String(body.mimeType ?? "").includes("png") ? "png" : "jpg";
          b64 = (await readAztecFromImageViaZbar(rawImg, ext)) ?? "";
          if (!b64) {
            return sendError(res, 422, "AZTEC_SCANNER_UNAVAILABLE", "Użyj przeglądarki obsługującej odczyt kodu Aztec albo wklej ciąg Base64 ze skanera.");
          }
        }
        const decoded = decodePolishDrAztecBase64(b64);
        return sendResponse(res, 200, decoded);
      }

      if (pathname === "/api/vault/import-csv" && req.method === "POST") {
        const body = await readJsonBody(req, 4 * 1024 * 1024);
        const parsed = parsePoliciesCsv(body.csvText ?? "", { columnMap: body.columnMap ?? null });
        const dryRun = body.dryRun !== false;
        if (dryRun) {
          return sendResponse(res, 200, {
            dryRun: true,
            delimiter: parsed.delimiter,
            headers: parsed.headers,
            columnMap: parsed.columnMap,
            count: parsed.validRecords.length,
            preview: parsed.validRecords.slice(0, 50),
            errors: parsed.errors,
            warnings: parsed.warnings,
          });
        }
        if (demoSession) {
          return sendError(res, 403, "DEMO_READ_ONLY", "Tryb Demo jest tylko do odczytu.");
        }
        const saved = [];
        for (const rec of parsed.validRecords) {
          saved.push(await store.putRecord("Polisa", rec));
        }
        return sendResponse(res, 201, {
          dryRun: false,
          importedCount: saved.length,
          errors: parsed.errors,
          warnings: parsed.warnings,
        });
      }

      if (pathname === "/api/vault/attachments" && req.method === "POST") {
        if (demoSession) {
          return sendError(res, 403, "DEMO_READ_ONLY", "Tryb Demo jest tylko do odczytu. Zainicjuj sejf lokalny.");
        }
        const body = await readJsonBody(req, MAX_UPLOAD_BODY_BYTES);
        const rawB64 = String(body.fileBase64 ?? "").replace(/^data:[^;]+;base64,/, "").trim();
        const buffer = rawB64 ? Buffer.from(rawB64, "base64") : Buffer.alloc(0);
        const saved = await store.putAttachment({
          filename: body.filename,
          mimeType: body.mimeType,
          buffer,
        });
        return sendResponse(res, 201, saved);
      }

      if (pathname === "/api/vault/attachments/download" && req.method === "POST") {
        const body = await readJsonBody(req);
        const id = String(body.attachmentId ?? "").trim();
        if (demoSession) {
          const demoSamples = {
            "demo-pdf-zycie": {
              filename: "polisa-zycie-demo-POL-0002.pdf",
              lines: [
                "POLISA UBEZPIECZENIOWA NA ZYCIE NR DEMO-POL-0002",
                "Ubezpieczyciel: Demo Ubezpieczenia S.A.",
                "Kategoria: terminowe | Forma: indywidualna",
                "Okres ubezpieczenia: od 2026-01-15 do 2046-01-15",
                "OWU: OWU-DEMO-2026 (2026-01-15)",
                "Suma ubezpieczenia zgon: 900000 PLN",
                "Powazne zachorowanie: 200000 PLN",
                "Onkologia: 150000 PLN",
                "Leczenie za granica: 2000000 EUR",
                "Niezdolnosc do pracy: 300000 PLN",
                "Hospitalizacja: 300 PLN | Operacje: 50000 PLN",
                "Skladka miesieczna: 185 PLN",
              ],
            },
            "demo-pdf-auto": {
              filename: "polisa-auto-demo-OCAC-501.pdf",
              lines: [
                "POLISA KOMUNIKACYJNA OC / AC NR DEMO-OCAC-501",
                "Ubezpieczyciel: Towarzystwo Komunikacyjne Demo",
                "Kategoria: komunikacyjne | Forma: indywidualna",
                "Okres ubezpieczenia: od 2026-04-15 do 2027-04-15",
                "Pojazd: Samochod rodzinny kombi (demo) | Nr rejestracyjny: DEMO-W001",
                "Rok produkcji: 2022",
                "OC komunikacyjne suma gwarancyjna: 29876400 PLN",
                "AC Autocasco: 65000 PLN | NNW komunikacyjne: 50000 PLN",
                "Assistance: 5000 PLN | Szyby: 5000 PLN",
                "Skladka roczna: 2450 PLN",
              ],
            },
          };
          if (!/^[a-z0-9-]+$/i.test(id)) {
            return sendError(res, 400, "INVALID_ATTACHMENT_ID", "Nieprawidłowy identyfikator załącznika.");
          }
          const spec = demoSamples[id];
          if (!spec) {
            return sendError(res, 404, "ATTACHMENT_NOT_FOUND", `Nie znaleziono załącznika demo: ${id}.`);
          }
          const pdfBuf = buildSyntheticPdf(spec.lines, { compress: true });
          const sha256 = crypto.createHash("sha256").update(pdfBuf).digest("hex");
          return sendBinaryDownload(res, {
            filename: spec.filename,
            mimeType: "application/pdf",
            sha256,
            buffer: pdfBuf,
          });
        }
        const att = await store.getAttachment(id);
        return sendBinaryDownload(res, att);
      }

      if (pathname === "/api/domain/tvm" && req.method === "POST") {
        const body = await readJsonBody(req);
        const capitalNeedPln = obliczPotrzebeKapitalowa({
          income: Number(body.income ?? 10000),
          supportYears: Number(body.supportYears ?? 10),
          liabilities: Number(body.liabilities ?? 0),
          wealth: Number(body.wealth ?? 0),
        });
        if (typeof capitalNeedPln !== "number") {
          return sendError(res, 400, "INVALID_TVM_INPUT", capitalNeedPln.error);
        }
        const entities = await currentEntities();
        const activeLifeSum = (entities.Polisa ?? [])
          .filter((p) => p.status === "aktywna" && Array.isArray(p.zakres))
          .reduce(
            (sum, p) =>
              sum + p.zakres.filter((z) => z.ryzyko === "zgon").reduce((s, z) => s + Number(z.suma ?? 0), 0),
            0,
          );
        const deathSumPln = Number.isFinite(Number(body.deathSumPln)) ? Number(body.deathSumPln) : activeLifeSum;
        const gapText = formatNeutralGap({ deathSumPln, capitalNeedPln });
        const withdrawal = simulateNetWithdrawal({
          portfolioPln: Number(body.portfolioPln ?? 500000),
          annualRate: Number(body.annualRate ?? 0.035),
          gainShare: Number(body.gainShare ?? 0.4),
          years: Number(body.years ?? 25),
          inflation: Number(body.inflation ?? 0.03),
          annualReturn: Number(body.annualReturn ?? 0.05),
        });
        const insurersSorted = sortInsurersNeutral(
          (entities.Polisa ?? []).map((p) => ({ nazwa: p.ubezpieczycielNazwa ?? "" })),
          "alpha",
        );
        return sendResponse(res, 200, {
          capitalNeedPln,
          deathSumPln,
          gapText,
          lint: lintKnfIdd(gapText),
          withdrawal,
          projection: projectPortfolio(Number(body.portfolioPln ?? 0), Number(body.monthlyContrib ?? 1500), 10),
          insurersSorted,
        });
      }

      if (pathname === "/api/domain/audit" && req.method === "POST") {
        const body = await readJsonBody(req);
        const entities = await currentEntities();
        const audit = runFullAudit(entities, body);
        audit.expiryTimeline = buildExpiryTimeline(entities, clock());
        return sendResponse(res, 200, audit);
      }

      if (pathname === "/api/domain/crisis" && req.method === "POST") {
        const body = await readJsonBody(req);
        const entities = await currentEntities();
        const timeline = buildCrisisTimeline({
          scenario: body.scenario ?? "smierc",
          eventDate: body.eventDate ?? clock().toISOString().slice(0, 10),
          hasJdg: Boolean(body.hasJdg),
          hasMinors: Boolean(body.hasMinors ?? (entities.Osoba ?? []).some((o) => o.isMinor === true)),
          hasForeignBroker: Boolean(
            body.hasForeignBroker ?? (entities.Aktywo ?? []).some((a) => String(a.broker ?? "").toLowerCase() === "ibkr"),
          ),
        });
        const allTexts = [
          ...timeline.horizons.flatMap((h) => [h.title, ...h.actions]),
          ...timeline.notNeededToday,
          ...timeline.assetDiscoveryProtocol,
          ...Object.values(timeline.glossary ?? {}),
        ];
        return sendResponse(res, 200, {
          ...timeline,
          freshness: checkFreshness(timeline.horizons, clock()),
          griefLint: lintGriefCopy(allTexts),
        });
      }

      if (pathname === "/api/domain/catalog-match" && req.method === "POST") {
        const body = await readJsonBody(req);
        const result = verifyAndMatchSnapshot(body.snapshot, body.expectedSha256, body.policy);
        return sendResponse(res, result.ok ? 200 : 400, result);
      }

      if (pathname === "/api/export/envelope" && req.method === "POST") {
        const body = await readJsonBody(req);
        const level = body.level ?? "L1";
        const entities = await currentEntities();
        const st = store.getStatus();
        const projection = projectForLevel(entities, level, { allowSensitiveB9: Boolean(st.b9Unlocked) });
        const html = renderEnvelopeHtml(projection);
        let qrSvg = null;
        if (level === "L0") {
          const firstContact = (projection.emergencyContacts ?? [])[0];
          const qrText = firstContact?.telefonAwaryjny
            ? `ARCA-L0|ICE:${firstContact.telefonAwaryjny}|${String(firstContact.etykieta ?? "Kontakt").slice(0, 32)}`
            : "ARCA-L0|NO-SECRETS";
          try { qrSvg = generateQrSvg(qrText, { label: "Kod QR karty alarmowej L0" }).svg; } catch { qrSvg = null; }
        }
        return sendResponse(res, 200, { level, projection, html, qrSvg });
      }

      if (pathname === "/api/export/brief-v1" && req.method === "POST") {
        const entities = await currentEntities();
        const policies = (entities.Polisa ?? [])
          .filter((p) => p.status !== "zastapiona" && !p.renewedByPolicyId)
          .map((p) => ({
            kategoriaProduktu: p.kategoriaProduktu ?? null,
            typProduktu: p.typProduktu ?? null,
            forma: p.forma ?? "indywidualna",
            ubezpieczycielNazwa: p.ubezpieczycielNazwa ?? null,
            owuSymbol: p.owuSymbol ?? null,
            owuVersionDate: p.owuVersionDate ?? null,
            okres: p.okres ? { poczatek: p.okres.poczatek ?? null, koniec: p.okres.koniec ?? null } : null,
            skladka: p.skladka ? { kwota: p.skladka.kwota ?? null, czestotliwosc: p.skladka.czestotliwosc ?? null } : null,
            zakres: Array.isArray(p.zakres)
              ? p.zakres.map((z) => ({ ryzyko: z.ryzyko, suma: z.suma ?? null, waluta: z.waluta ?? "PLN", swiadczenie: z.swiadczenie ?? "jednorazowe" }))
              : [],
            pojazd: p.pojazd ? { markaModel: p.pojazd.markaModel ?? null, rokProdukcji: p.pojazd.rokProdukcji ?? null } : null,
          }));
        return sendResponse(res, 200, {
          schema: "arca-brief/v1",
          generatedAt: clock().toISOString(),
          piiIncluded: false,
          policies,
        });
      }

      if (pathname === "/api/export/deadlines-ics" && req.method === "POST") {
        const body = await readJsonBody(req);
        const entities = await currentEntities();
        const timeline = buildExpiryTimeline(entities, clock());
        const ics = buildDeadlinesIcs(timeline.items, { includeDetails: Boolean(body.includeDetails) });
        return sendResponse(res, 200, {
          filename: "arca-tutela-terminy.ics",
          count: timeline.items.length,
          counts: timeline.counts,
          ics,
        });
      }

      if (pathname === "/api/export/age" && req.method === "POST") {
        const body = await readJsonBody(req);
        if (typeof body.archivePassphrase !== "string" || body.archivePassphrase.length < 12) {
          return sendError(res, 400, "WEAK_PASSPHRASE", "Hasło eksportu age musi mieć co najmniej 12 znaków.");
        }
        const logN = body.logN ?? DEFAULT_AGE_SCRYPT_LOG_N;
        let result;
        if (demoSession) {
          const exportedAt = clock().toISOString();
          const ageBuffer = buildArchivalPackage(
            { vaultRevision: demoSession.vaultRevision, records: demoSession.entities },
            body.archivePassphrase,
            { exportedAt, logN },
          );
          result = { ageBuffer, vaultRevision: demoSession.vaultRevision, exportedAt };
        } else {
          result = await store.exportAgeArchive({ archivePassphrase: body.archivePassphrase, logN });
        }
        return sendResponse(res, 200, {
          filename: `arca-tutela-backup-r${result.vaultRevision}.age`,
          vaultRevision: result.vaultRevision,
          exportedAt: result.exportedAt,
          ageBase64: result.ageBuffer.toString("base64"),
          instructionTxt: "Odszyfruj bez aplikacji komendą: age -d arca-tutela-backup.age > archiwum.json",
        });
      }

      if (pathname === "/api/export/import-age" && req.method === "POST") {
        if (demoSession) {
          return sendError(res, 403, "DEMO_READ_ONLY", "Tryb Demo nie pozwala nadpisywać danych na dysku.");
        }
        const body = await readJsonBody(req);
        const ageBuffer = Buffer.from(String(body.ageBase64 ?? ""), "base64");
        const imported = await store.importAgeArchive({
          ageBuffer,
          archivePassphrase: body.archivePassphrase,
        });
        return sendResponse(res, 200, imported);
      }

      if (pathname === "/api/export/recovery-split" && req.method === "POST") {
        const body = await readJsonBody(req);
        const rk = Buffer.from(String(body.recoveryKeyHex ?? "").trim(), "hex");
        if (body.mode === "kofn") {
          const threshold = Number(body.threshold ?? 3);
          const total = Number(body.total ?? 5);
          const shares = splitRecoveryKofN(rk, threshold, total);
          const shareQrSvgs = shares.map((s, idx) => {
            try { return generateQrSvg(s, { label: `Udział odzyskiwania ${idx + 1}` }).svg; } catch { return null; }
          });
          return sendResponse(res, 200, { mode: "kofn", threshold, total, shares, shareQrSvgs });
        }
        const mode = body.mode === "2of2" ? "2of2" : "2of3";
        const shares = mode === "2of2" ? splitRecovery2of2(rk) : splitRecovery2of3(rk);
        const shareQrSvgs = shares.map((s, idx) => {
          try { return generateQrSvg(s, { label: `Udział odzyskiwania ${idx + 1}` }).svg; } catch { return null; }
        });
        return sendResponse(res, 200, { mode, shares, shareQrSvgs });
      }

      if (pathname === "/api/export/medical-card" && req.method === "POST") {
        await readJsonBody(req);
        const entities = await currentEntities();
        const st = store.getStatus();
        const allowSensitiveB9 = Boolean(demoSession) || Boolean(st.b9Unlocked);
        const card = projectWalletMedicalCard(entities, { allowSensitiveB9 });
        return sendResponse(res, 200, { card, html: renderMedicalCardHtml(card) });
      }

      if (pathname === "/api/export/rehearsal-ics" && req.method === "POST") {
        const body = await readJsonBody(req);
        const ics = buildRehearsalIcs(body.startDate);
        return sendResponse(res, 200, { filename: "przeglad-domowy.ics", ics });
      }

      return sendError(res, 404, "NOT_FOUND", `Nieznana ścieżka: ${pathname}`);
    } catch (err) {
      if (
        err instanceof VaultSafetyError ||
        err instanceof SecretForbiddenError ||
        err instanceof SchemaError ||
        err instanceof CryptoPolicyError ||
        err instanceof AgeFormatError ||
        err instanceof AztecDecodeError ||
        err instanceof OcrPolicyError ||
        err instanceof VaultStoreError
      ) {
        const status =
          err.statusCode ??
          (err.code === "ACCESS_DENIED_B9"
            ? 403
            : err instanceof SecretForbiddenError || err instanceof SchemaError || err instanceof AgeFormatError || err instanceof CryptoPolicyError
              ? 400
              : 500);
        return sendError(res, status, err.code ?? "DOMAIN_ERROR", err.message);
      }
      return sendError(res, 500, "INTERNAL", "Wewnętrzny błąd serwera lokalnego.");
    }
  });

  async function start() {
    await assertSafeVaultDir(vaultDir);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => {
        const addr = server.address();
        boundPort = typeof addr === "object" && addr ? addr.port : port;
        resolve();
      });
    });
    return {
      host,
      port: boundPort,
      url: `http://${host}:${boundPort}`,
      vaultDir,
      close: () =>
        new Promise((resolve) => {
          clearSession();
          server.close(() => resolve());
          server.closeAllConnections?.();
        }),
    };
  }

  return { start, server, store };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = createArcaTutelaApp();
  app
    .start()
    .then((info) => {
      console.log(`Arca Tutela dziala lokalnie pod adresem ${info.url}/ (sejf: ${info.vaultDir})`);
    })
    .catch((err) => {
      console.error(`BLAD STARTU ARCA TUTELA [${err.code ?? "ERR"}]: ${err.message}`);
      process.exit(1);
    });
}

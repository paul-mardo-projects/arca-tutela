import crypto from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildArchivalPackage, parseArchivalPackage, DEFAULT_AGE_SCRYPT_LOG_N } from "./age.mjs";
import {
  CryptoPolicyError,
  decryptRecord,
  deriveKeyArgon2id,
  deriveLayerKeys,
  encryptRecord,
  DEFAULT_ARGON2_MEMORY_KIB,
  DEFAULT_ARGON2_PARALLELISM,
  DEFAULT_ARGON2_PASSES,
  splitRecovery2of2,
  splitRecovery2of3,
  unwrapKey,
  wrapKey,
} from "./crypto.mjs";
import { appendAuditEntry, verifyAuditChain } from "./audit-log.mjs";
import { assertSafeVaultDir } from "./git-guard.mjs";
import { rozpoznajTyp } from "./policy-ocr.mjs";
import {
  ENTITY_TYPES,
  partitionRecordByLayers,
  SchemaError,
  validateEntityClassification,
  validatePolicyRecord,
} from "./schema.mjs";

const PASSPHRASE_SLOT_AAD = "arca-tutela/v1/slot-passphrase";
const RECOVERY_SLOT_AAD = "arca-tutela/v1/slot-recovery";

/** Error thrown by vault store operations with HTTP-friendly statusCode. */
export class VaultStoreError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.name = "VaultStoreError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function emptyRecordsByEntity() {
  const out = {};
  for (const t of ENTITY_TYPES) out[t] = [];
  return out;
}

function zeroBuffer(buf) {
  if (Buffer.isBuffer(buf)) buf.fill(0);
}

/**
 * Encrypted local vault manager enforcing Git Remote Guard, layered HKDF subkeys (A/B/B9/ART10),
 * monotonic vaultRevision, immutable policy renewals, and age v1 archive export/import.
 * @param {{ vaultDir: string, clock?: () => Date }} config
 */
export function createVaultStore({ vaultDir, clock = () => new Date() }) {
  let state = {
    initialized: false,
    unlocked: false,
    b9Unlocked: false,
    masterKey: null,
    layers: null,
    vaultRevision: 0,
    auditSummary: { valid: true, count: 0, headHash: null, lastEventAt: null },
  };

  function metaPath(dir) {
    return path.join(dir, "vault.meta.json");
  }

  function auditPath(dir) {
    return path.join(dir, "audit.chain.json");
  }

  async function readAuditEntries(dir) {
    try {
      return JSON.parse(await readFile(auditPath(dir), "utf8"));
    } catch {
      return [];
    }
  }

  async function recordAudit(dir, eventType, entityType, vaultRevision, meta = {}) {
    if (!state.layers?.AUDIT_HMAC) return;
    const entries = await readAuditEntries(dir);
    const next = appendAuditEntry(entries, state.layers.AUDIT_HMAC, { eventType, entityType, vaultRevision, ts: clock().toISOString(), meta });
    await writeFile(auditPath(dir), JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
    state.auditSummary = verifyAuditChain(next, state.layers.AUDIT_HMAC);
  }

  function recordsDir(dir) {
    return path.join(dir, "records");
  }

  function attachmentsDir(dir) {
    return path.join(dir, "attachments");
  }

  async function readMeta(dir) {
    try {
      const raw = await readFile(metaPath(dir), "utf8");
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async function writeMeta(dir, meta) {
    await writeFile(metaPath(dir), JSON.stringify(meta, null, 2), { encoding: "utf8", mode: 0o600 });
  }

  function requireUnlocked({ requireB9 = false } = {}) {
    if (!state.unlocked || !state.masterKey || !state.layers) {
      throw new VaultStoreError("VAULT_LOCKED", "Sejf jest zablokowany. Odblokuj go hasłem.", 401);
    }
    if (requireB9 && !state.b9Unlocked) {
      throw new VaultStoreError("B9_LOCKED", "Dostęp do warstwy B9 / art. 10 wymaga jawnego odblokowania.", 403);
    }
  }

  function setActiveKeys(masterKey, { unlockB9 = false, vaultRevision }) {
    lock();
    const layers = deriveLayerKeys(masterKey);
    if (!unlockB9) {
      zeroBuffer(layers.B9);
      zeroBuffer(layers.ART10);
    }
    state.masterKey = masterKey;
    state.layers = layers;
    state.unlocked = true;
    state.b9Unlocked = unlockB9;
    state.initialized = true;
    state.vaultRevision = vaultRevision;
  }

  function lock() {
    zeroBuffer(state.masterKey);
    if (state.layers) {
      zeroBuffer(state.layers.A);
      zeroBuffer(state.layers.B);
      zeroBuffer(state.layers.B9);
      zeroBuffer(state.layers.ART10);
      zeroBuffer(state.layers.AUDIT_HMAC);
    }
    state.masterKey = null;
    state.layers = null;
    state.unlocked = false;
    state.b9Unlocked = false;
  }

  async function isInitialized() {
    const safeDir = await assertSafeVaultDir(vaultDir);
    const meta = await readMeta(safeDir);
    state.initialized = Boolean(meta);
    if (meta) state.vaultRevision = meta.vaultRevision ?? 1;
    return state.initialized;
  }

  async function init({ passphrase, unlockB9 = true }) {
    const safeDir = await assertSafeVaultDir(vaultDir);
    const existing = await readMeta(safeDir);
    if (existing) {
      throw new VaultStoreError("ALREADY_INITIALIZED", "Sejf w tym katalogu już istnieje.", 409);
    }
    if (typeof passphrase !== "string" || passphrase.length < 12) {
      throw new VaultStoreError("WEAK_PASSPHRASE", "Hasło sejfu musi mieć co najmniej 12 znaków.", 400);
    }

    await mkdir(safeDir, { recursive: true, mode: 0o700 });
    await mkdir(recordsDir(safeDir), { recursive: true, mode: 0o700 });
    await mkdir(attachmentsDir(safeDir), { recursive: true, mode: 0o700 });

    const salt = crypto.randomBytes(16);
    const kdfParams = {
      alg: "argon2id",
      salt: salt.toString("base64"),
      memory: DEFAULT_ARGON2_MEMORY_KIB,
      passes: DEFAULT_ARGON2_PASSES,
      parallelism: DEFAULT_ARGON2_PARALLELISM,
    };
    const kek = deriveKeyArgon2id(passphrase, salt, kdfParams);
    const masterKey = crypto.randomBytes(32);
    const recoveryKey = crypto.randomBytes(32);

    const meta = {
      schemaVersion: 1,
      vaultRevision: 1,
      createdAt: clock().toISOString(),
      kdf: kdfParams,
      passphraseSlot: wrapKey(kek, masterKey, PASSPHRASE_SLOT_AAD),
      recoverySlot: wrapKey(recoveryKey, masterKey, RECOVERY_SLOT_AAD),
    };
    zeroBuffer(kek);
    await writeMeta(safeDir, meta);

    setActiveKeys(masterKey, { unlockB9, vaultRevision: 1 });
    await recordAudit(safeDir, "VAULT_INIT", null, 1, { kdfMemoryKiB: kdfParams.memory, kdfPasses: kdfParams.passes });
    return {
      vaultRevision: 1,
      recoveryKeyHex: recoveryKey.toString("hex"),
      recoveryShares2of2: splitRecovery2of2(recoveryKey),
      recoveryShares2of3: splitRecovery2of3(recoveryKey),
    };
  }

  async function unlock({ passphrase, unlockB9 = false }) {
    const safeDir = await assertSafeVaultDir(vaultDir);
    const meta = await readMeta(safeDir);
    if (!meta) {
      throw new VaultStoreError("VAULT_NOT_INITIALIZED", "Sejf nie został jeszcze zainicjowany.", 404);
    }
    if (typeof passphrase !== "string" || !passphrase) {
      throw new VaultStoreError("WRONG_PASSPHRASE", "Podaj hasło sejfu.", 401);
    }
    const salt = Buffer.from(meta.kdf.salt, "base64");
    const kek = deriveKeyArgon2id(passphrase, salt, meta.kdf);
    let masterKey;
    try {
      masterKey = unwrapKey(kek, meta.passphraseSlot, PASSPHRASE_SLOT_AAD);
    } catch {
      throw new VaultStoreError("WRONG_PASSPHRASE", "Nieprawidłowe hasło sejfu.", 401);
    } finally {
      zeroBuffer(kek);
    }
    setActiveKeys(masterKey, { unlockB9, vaultRevision: meta.vaultRevision ?? 1 });
    state.auditSummary = verifyAuditChain(await readAuditEntries(safeDir), state.layers.AUDIT_HMAC);
    return { vaultRevision: state.vaultRevision, b9Unlocked: state.b9Unlocked, auditSummary: state.auditSummary };
  }

  async function rotatePassphrase({ currentPassphrase, newPassphrase }) {
    const safeDir = await assertSafeVaultDir(vaultDir);
    const meta = await readMeta(safeDir);
    if (!meta) throw new VaultStoreError("VAULT_NOT_INITIALIZED", "Brak sejfu.", 404);
    if (typeof newPassphrase !== "string" || newPassphrase.length < 12) {
      throw new VaultStoreError("WEAK_PASSPHRASE", "Nowe hasło musi mieć co najmniej 12 znaków.", 400);
    }
    const oldSalt = Buffer.from(meta.kdf.salt, "base64");
    const oldKek = deriveKeyArgon2id(currentPassphrase, oldSalt, meta.kdf);
    let masterKey;
    try {
      masterKey = unwrapKey(oldKek, meta.passphraseSlot, PASSPHRASE_SLOT_AAD);
    } catch {
      throw new VaultStoreError("WRONG_PASSPHRASE", "Nieprawidłowe obecne hasło.", 401);
    } finally {
      zeroBuffer(oldKek);
    }

    const newSalt = crypto.randomBytes(16);
    const newKdf = { ...meta.kdf, salt: newSalt.toString("base64") };
    const newKek = deriveKeyArgon2id(newPassphrase, newSalt, newKdf);
    meta.kdf = newKdf;
    meta.passphraseSlot = wrapKey(newKek, masterKey, PASSPHRASE_SLOT_AAD);
    zeroBuffer(newKek);
    zeroBuffer(masterKey);
    await writeMeta(safeDir, meta);
    return { ok: true };
  }

  async function unlockWithRecoveryKey({ recoveryKeyHex, newPassphrase, unlockB9 = true }) {
    const safeDir = await assertSafeVaultDir(vaultDir);
    const meta = await readMeta(safeDir);
    if (!meta) throw new VaultStoreError("VAULT_NOT_INITIALIZED", "Brak sejfu.", 404);
    const rk = Buffer.from(String(recoveryKeyHex).trim(), "hex");
    if (rk.length !== 32) {
      throw new VaultStoreError("INVALID_RECOVERY_KEY", "Klucz odzyskiwania musi mieć 64 znaki hex (32 bajty).", 400);
    }
    let masterKey;
    try {
      masterKey = unwrapKey(rk, meta.recoverySlot, RECOVERY_SLOT_AAD);
    } catch {
      throw new VaultStoreError("WRONG_RECOVERY_KEY", "Nieprawidłowy klucz odzyskiwania.", 401);
    } finally {
      zeroBuffer(rk);
    }

    if (typeof newPassphrase === "string" && newPassphrase.length >= 12) {
      const newSalt = crypto.randomBytes(16);
      const newKdf = { ...meta.kdf, salt: newSalt.toString("base64") };
      const newKek = deriveKeyArgon2id(newPassphrase, newSalt, newKdf);
      meta.kdf = newKdf;
      meta.passphraseSlot = wrapKey(newKek, masterKey, PASSPHRASE_SLOT_AAD);
      zeroBuffer(newKek);
      await writeMeta(safeDir, meta);
    }
    setActiveKeys(masterKey, { unlockB9, vaultRevision: meta.vaultRevision ?? 1 });
    state.auditSummary = verifyAuditChain(await readAuditEntries(safeDir), state.layers.AUDIT_HMAC);
    return { vaultRevision: state.vaultRevision, b9Unlocked: state.b9Unlocked, auditSummary: state.auditSummary };
  }

  async function loadAllDecoded({ includeB9 = false } = {}) {
    requireUnlocked({ requireB9: false });
    const safeDir = await assertSafeVaultDir(vaultDir);
    const dir = recordsDir(safeDir);
    let entries = [];
    try {
      entries = await readdir(dir);
    } catch {
      return emptyRecordsByEntity();
    }

    const result = emptyRecordsByEntity();
    const wantB9 = includeB9 && state.b9Unlocked;

    for (const fileName of entries.sort()) {
      if (!fileName.endsWith(".enc")) continue;
      const filePath = path.join(dir, fileName);
      const raw = JSON.parse(await readFile(filePath, "utf8"));
      const fileId = fileName.slice(0, -4);
      const ab = decryptRecord(state.layers.B, raw.ab, { recordId: fileId, layer: "B" });
      const merged = { ...ab.data };
      if (wantB9 && raw.b9) {
        Object.assign(merged, decryptRecord(state.layers.B9, raw.b9, { recordId: fileId, layer: "B9" }));
      }
      if (wantB9 && raw.art10) {
        Object.assign(merged, decryptRecord(state.layers.ART10, raw.art10, { recordId: fileId, layer: "ART10" }));
      }
      if (result[ab.entityType]) {
        result[ab.entityType].push({ ...merged, _fileId: fileId });
      }
    }
    return result;
  }

  async function listRecords({ includeB9 = false } = {}) {
    const wantB9 = includeB9 && state.b9Unlocked;
    const all = await loadAllDecoded({ includeB9: wantB9 });
    const clean = emptyRecordsByEntity();
    for (const entityType of ENTITY_TYPES) {
      clean[entityType] = all[entityType].map(({ _fileId, ...rec }) => rec);
    }
    return clean;
  }

  async function writeEncryptedRecord(safeDir, fileId, entityType, fullRecord) {
    const { AB, B9, ART10 } = partitionRecordByLayers(entityType, fullRecord);
    if ((B9 || ART10) && !state.b9Unlocked) {
      throw new VaultStoreError(
        "B9_LOCKED",
        "Zapis pól medycznych (B9) lub art. 10 wymaga odblokowania warstwy wrażliwej.",
        403,
      );
    }
    let prevRaw = null;
    if (!state.b9Unlocked && (!B9 || !ART10)) {
      try {
        prevRaw = JSON.parse(await readFile(path.join(recordsDir(safeDir), `${fileId}.enc`), "utf8"));
      } catch {
        prevRaw = null;
      }
    }
    const wrapper = {
      v: 1,
      ab: encryptRecord(state.layers.B, { entityType, data: AB }, { recordId: fileId, layer: "B" }),
      b9: B9 ? encryptRecord(state.layers.B9, B9, { recordId: fileId, layer: "B9" }) : (!state.b9Unlocked && prevRaw?.b9 ? prevRaw.b9 : null),
      art10: ART10
        ? encryptRecord(state.layers.ART10, ART10, { recordId: fileId, layer: "ART10" })
        : (!state.b9Unlocked && prevRaw?.art10 ? prevRaw.art10 : null),
    };
    await writeFile(path.join(recordsDir(safeDir), `${fileId}.enc`), JSON.stringify(wrapper), {
      encoding: "utf8",
      mode: 0o600,
    });
  }

  async function bumpRevision(safeDir) {
    const meta = await readMeta(safeDir);
    meta.vaultRevision = (meta.vaultRevision ?? 1) + 1;
    await writeMeta(safeDir, meta);
    state.vaultRevision = meta.vaultRevision;
    return meta.vaultRevision;
  }

  async function putRecord(entityType, payload) {
    requireUnlocked();
    const safeDir = await assertSafeVaultDir(vaultDir);
    const nowIso = clock().toISOString();
    const id = typeof payload?.id === "string" && payload.id ? payload.id : crypto.randomUUID();
    const fullRecord = {
      schemaVersion: 1,
      createdAt: nowIso,
      ...payload,
      id,
      entityType,
      updatedAt: nowIso,
    };
    validateEntityClassification(entityType, fullRecord);

    const existingAll = await loadAllDecoded({ includeB9: state.b9Unlocked });
    if (entityType === "Polisa") {
      validatePolicyRecord(fullRecord, existingAll.Polisa.map(({ _fileId, ...r }) => r));
    }
    const existingItem = existingAll[entityType].find((r) => r.id === id);
    const fileId = existingItem?._fileId ?? crypto.randomUUID();
    if (existingItem && entityType === "Polisa" && existingItem.renewedByPolicyId) {
      throw new VaultStoreError(
        "IMMUTABLE_RENEWED_POLICY",
        "Odnowiona polisa archiwalna jest niezmienna — utwórz kolejną wersję zamiast nadpisywać.",
        409,
      );
    }

    await writeEncryptedRecord(safeDir, fileId, entityType, fullRecord);
    const vaultRevision = await bumpRevision(safeDir);
    await recordAudit(safeDir, "RECORD_UPSERT", entityType, vaultRevision, { action: existingItem ? "update" : "create" });
    return { record: fullRecord, vaultRevision };
  }

  async function renewPolicy(previousPolicyId, newPolicyPatch) {
    requireUnlocked();
    const safeDir = await assertSafeVaultDir(vaultDir);
    const all = await loadAllDecoded({ includeB9: state.b9Unlocked });
    const prev = all.Polisa.find((p) => p.id === previousPolicyId);
    if (!prev) {
      throw new VaultStoreError("POLICY_NOT_FOUND", `Nie znaleziono polisy do odnowienia: ${previousPolicyId}`, 404);
    }
    if (prev.renewedByPolicyId) {
      throw new VaultStoreError("ALREADY_RENEWED", "Ta polisa została już wcześniej odnowiona.", 409);
    }

    const nowIso = clock().toISOString();
    const newId = newPolicyPatch?.id ?? crypto.randomUUID();
    const prevClean = { ...prev };
    delete prevClean._fileId;

    const updatedPrev = {
      ...prevClean,
      status: "zastapiona",
      renewedByPolicyId: newId,
      updatedAt: nowIso,
    };
    const nextPolicy = {
      ...prevClean,
      ...newPolicyPatch,
      id: newId,
      entityType: "Polisa",
      previousPolicyId: prev.id,
      renewedByPolicyId: null,
      status: newPolicyPatch?.status ?? "aktywna",
      ciagloscOchrony: newPolicyPatch?.ciagloscOchrony ?? "tak",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const existingList = all.Polisa.map(({ _fileId, ...r }) => r);
    validatePolicyRecord(updatedPrev, existingList);
    validatePolicyRecord(nextPolicy, [...existingList, updatedPrev]);

    await writeEncryptedRecord(safeDir, prev._fileId, "Polisa", updatedPrev);
    await writeEncryptedRecord(safeDir, crypto.randomUUID(), "Polisa", nextPolicy);
    const vaultRevision = await bumpRevision(safeDir);
    await recordAudit(safeDir, "POLICY_RENEW", "Polisa", vaultRevision, { continuity: nextPolicy.ciagloscOchrony });
    return { previousPolicy: updatedPrev, newPolicy: nextPolicy, vaultRevision };
  }

  async function exportAgeArchive({ archivePassphrase, logN = DEFAULT_AGE_SCRYPT_LOG_N }) {
    requireUnlocked({ requireB9: true });
    const records = await listRecords({ includeB9: true });
    const exportedAt = clock().toISOString();
    const ageBuffer = buildArchivalPackage(
      { vaultRevision: state.vaultRevision, records },
      archivePassphrase,
      { exportedAt, logN },
    );
    await recordAudit(await assertSafeVaultDir(vaultDir), "AGE_EXPORT", null, state.vaultRevision, { logN });
    return { ageBuffer, vaultRevision: state.vaultRevision, exportedAt };
  }

  async function importAgeArchive({ ageBuffer, archivePassphrase }) {
    requireUnlocked({ requireB9: true });
    const safeDir = await assertSafeVaultDir(vaultDir);
    const parsed = parseArchivalPackage(ageBuffer, archivePassphrase);
    const meta = await readMeta(safeDir);
    if ((parsed.vaultRevision ?? 0) < (meta.vaultRevision ?? 0)) {
      throw new VaultStoreError(
        "VERSION_CONFLICT",
        `Odrzucono import starszej kopii (rewizja ${parsed.vaultRevision} < obecna ${meta.vaultRevision}).`,
        409,
      );
    }

    for (const entityType of ENTITY_TYPES) {
      const arr = Array.isArray(parsed.records?.[entityType]) ? parsed.records[entityType] : [];
      for (const rec of arr) {
        if (entityType === "Polisa") validatePolicyRecord(rec, arr);
        else validateEntityClassification(entityType, rec);
      }
    }

    const existingFiles = await readdir(recordsDir(safeDir)).catch(() => []);
    for (const entityType of ENTITY_TYPES) {
      const arr = Array.isArray(parsed.records?.[entityType]) ? parsed.records[entityType] : [];
      for (const rec of arr) {
        await writeEncryptedRecord(safeDir, crypto.randomUUID(), entityType, rec);
      }
    }
    const { unlink } = await import("node:fs/promises");
    for (const oldFile of existingFiles) {
      if (oldFile.endsWith(".enc")) await unlink(path.join(recordsDir(safeDir), oldFile)).catch(() => {});
    }

    meta.vaultRevision = Math.max(meta.vaultRevision ?? 1, parsed.vaultRevision ?? 1) + 1;
    await writeMeta(safeDir, meta);
    state.vaultRevision = meta.vaultRevision;
    return { vaultRevision: state.vaultRevision, importedRevision: parsed.vaultRevision };
  }

  function getStatus() {
    return {
      initialized: state.initialized,
      unlocked: state.unlocked,
      b9Unlocked: state.b9Unlocked,
      vaultRevision: state.vaultRevision,
      auditSummary: state.auditSummary,
    };
  }

  const ATTACHMENT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  /**
   * Encrypts and persists a PDF/PNG/JPEG policy attachment in layer B under `attachments/<uuid>.att.enc`.
   * @param {{ filename?: string, mimeType?: string, buffer: Buffer }} input
   */
  async function putAttachment({ filename, mimeType, buffer }) {
    requireUnlocked();
    if (!state.layers?.B) {
      throw new VaultStoreError("VAULT_LOCKED", "Sejf jest zablokowany.", 401);
    }
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new VaultStoreError("EMPTY_ATTACHMENT", "Plik załącznika jest pusty.", 400);
    }
    const detectedMime = rozpoznajTyp(buffer, mimeType);
    const safeDir = await assertSafeVaultDir(vaultDir);
    await mkdir(attachmentsDir(safeDir), { recursive: true, mode: 0o700 });

    const id = crypto.randomUUID();
    const fallbackExt = detectedMime === "application/pdf" ? "pdf" : detectedMime === "image/png" ? "png" : "jpg";
    const cleanName =
      path
        .basename(String(filename || `polisa.${fallbackExt}`))
        .replace(/[^\w.\- ()]/g, "_")
        .slice(0, 120) || `polisa.${fallbackExt}`;
    const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
    const uploadedAt = clock().toISOString();

    const envelope = encryptRecord(
      state.layers.B,
      {
        id,
        filename: cleanName,
        mimeType: detectedMime,
        sha256,
        sizeBytes: buffer.length,
        uploadedAt,
        dataBase64: buffer.toString("base64"),
      },
      { recordId: `att-${id}`, layer: "B" },
    );

    const filePath = path.join(attachmentsDir(safeDir), `${id}.att.enc`);
    await writeFile(filePath, JSON.stringify(envelope, null, 2), { encoding: "utf8", mode: 0o600 });

    const meta = await readMeta(safeDir);
    if (meta) {
      meta.vaultRevision = (meta.vaultRevision ?? state.vaultRevision ?? 1) + 1;
      await writeMeta(safeDir, meta);
      state.vaultRevision = meta.vaultRevision;
    }

    return {
      id,
      filename: cleanName,
      mimeType: detectedMime,
      sha256,
      sizeBytes: buffer.length,
      uploadedAt,
      vaultRevision: state.vaultRevision,
    };
  }

  /**
   * Decrypts an encrypted policy attachment by strict UUID. Prevents path traversal.
   * @param {string} attachmentId
   */
  async function getAttachment(attachmentId) {
    requireUnlocked();
    if (!state.layers?.B) {
      throw new VaultStoreError("VAULT_LOCKED", "Sejf jest zablokowany.", 401);
    }
    const id = String(attachmentId ?? "").trim();
    if (!ATTACHMENT_UUID_RE.test(id)) {
      throw new VaultStoreError("INVALID_ATTACHMENT_ID", "Nieprawidłowy identyfikator załącznika (wymagany UUID).", 400);
    }
    const safeDir = await assertSafeVaultDir(vaultDir);
    let raw;
    try {
      raw = await readFile(path.join(attachmentsDir(safeDir), `${id}.att.enc`), "utf8");
    } catch {
      throw new VaultStoreError("ATTACHMENT_NOT_FOUND", `Nie znaleziono załącznika ${id}.`, 404);
    }
    const envelope = JSON.parse(raw);
    const payload = decryptRecord(state.layers.B, envelope, { recordId: `att-${id}`, layer: "B" });
    return {
      id: payload.id,
      filename: payload.filename,
      mimeType: payload.mimeType,
      sha256: payload.sha256,
      sizeBytes: payload.sizeBytes,
      uploadedAt: payload.uploadedAt,
      buffer: Buffer.from(payload.dataBase64, "base64"),
    };
  }

  return {
    isInitialized,
    init,
    unlock,
    lock,
    rotatePassphrase,
    unlockWithRecoveryKey,
    putRecord,
    renewPolicy,
    listRecords,
    putAttachment,
    getAttachment,
    exportAgeArchive,
    importAgeArchive,
    getStatus,
    inspectMetaUnsafe: () => stat(metaPath(vaultDir)),
  };
}

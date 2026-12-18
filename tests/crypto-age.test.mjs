import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  CryptoPolicyError,
  decryptRecord,
  deriveKeyArgon2id,
  deriveLayerKeys,
  encryptRecord,
  MIN_ARGON2_MEMORY_KIB,
  MIN_ARGON2_PASSES,
  splitRecovery2of2,
  combineRecovery2of2,
  splitRecovery2of3,
  combineRecovery2of3,
  splitRecoveryKofN,
  combineRecoveryKofN,
} from "../server/vault/crypto.mjs";
import {
  AgeFormatError,
  buildArchivalPackage,
  decryptAgeScrypt,
  DEFAULT_AGE_SCRYPT_LOG_N,
  encryptAgeScrypt,
  MIN_AGE_SCRYPT_LOG_N,
  parseArchivalPackage,
} from "../server/vault/age.mjs";
import { createVaultStore, VaultStoreError } from "../server/vault/store.mjs";

test("Argon2id enforces OWASP minimum floor and rejects weak parameters", () => {
  const salt = crypto.randomBytes(16);
  assert.throws(
    () => deriveKeyArgon2id("bezpieczne-haslo-123", salt, { memory: MIN_ARGON2_MEMORY_KIB - 1, passes: 2, parallelism: 1 }),
    (err) => err instanceof CryptoPolicyError && err.code === "KDF_TOO_WEAK",
  );
  assert.throws(
    () => deriveKeyArgon2id("bezpieczne-haslo-123", salt, { memory: MIN_ARGON2_MEMORY_KIB, passes: MIN_ARGON2_PASSES - 1, parallelism: 1 }),
    (err) => err instanceof CryptoPolicyError && err.code === "KDF_TOO_WEAK",
  );
  assert.throws(
    () => deriveKeyArgon2id("bezpieczne-haslo-123", Buffer.alloc(8)),
    (err) => err instanceof CryptoPolicyError && err.code === "INVALID_SALT",
  );

  const key = deriveKeyArgon2id("bezpieczne-haslo-rodzinne-2026", salt);
  assert.equal(key.length, 32);
  key.fill(0);
});

test("AES-256-GCM layer isolation binds recordId and layer AAD", () => {
  const master = crypto.randomBytes(32);
  const { B: abKey, B9: b9Key } = deriveLayerKeys(master);
  const envAb = encryptRecord(abKey, { numerPolisy: "POL-123" }, { recordId: "rec-1", layer: "AB" });
  const envB9 = encryptRecord(b9Key, { kartaZgonuNotatka: "kod" }, { recordId: "rec-1", layer: "B9" });

  assert.deepEqual(decryptRecord(abKey, envAb, { recordId: "rec-1", layer: "AB" }), { numerPolisy: "POL-123" });
  assert.throws(() => decryptRecord(abKey, envB9, { recordId: "rec-1", layer: "AB" }), (err) => err instanceof CryptoPolicyError);
  assert.throws(() => decryptRecord(b9Key, envB9, { recordId: "other-rec", layer: "B9" }), (err) => err instanceof CryptoPolicyError);

  abKey.fill(0);
  b9Key.fill(0);
  master.fill(0);
});

test("Recovery key splits 2-of-2 and Shamir GF(256) 2-of-3 reconstruct exact key", () => {
  const key = crypto.randomBytes(32);
  const s2 = splitRecovery2of2(key);
  assert.equal(combineRecovery2of2(s2[0], s2[1]).equals(key), true);

  const s3 = splitRecovery2of3(key);
  assert.equal(s3.length, 3);
  assert.equal(combineRecovery2of3([s3[0], s3[1]]).equals(key), true);
  assert.equal(combineRecovery2of3([s3[0], s3[2]]).equals(key), true);
  assert.equal(combineRecovery2of3([s3[1], s3[2]]).equals(key), true);
  assert.throws(() => combineRecovery2of3([s3[0]]), (err) => err instanceof CryptoPolicyError);

  const s3of5 = splitRecoveryKofN(key, 3, 5);
  assert.equal(s3of5.length, 5);
  assert.equal(combineRecoveryKofN([s3of5[0], s3of5[2], s3of5[4]]).equals(key), true);
  assert.equal(combineRecoveryKofN([s3of5[1], s3of5[3], s3of5[4]]).equals(key), true);
  assert.throws(() => combineRecoveryKofN([s3of5[0], s3of5[1]]), (err) => err instanceof CryptoPolicyError);
  assert.throws(
    () => combineRecoveryKofN([s3of5[0], s3of5[0], s3of5[1]]),
    (err) => err instanceof CryptoPolicyError && err.code === "DUPLICATE_SHARE",
  );

  const s5of10 = splitRecoveryKofN(key, 5, 10);
  assert.equal(s5of10.length, 10);
  assert.equal(combineRecoveryKofN([s5of10[1], s5of10[3], s5of10[5], s5of10[7], s5of10[9]]).equals(key), true);
  assert.throws(() => splitRecoveryKofN(key, 1, 3), (err) => err instanceof CryptoPolicyError);
  assert.throws(() => splitRecoveryKofN(key, 6, 5), (err) => err instanceof CryptoPolicyError);
});

test("age v1 scrypt enforces logN >= 14, uses default logN 17, and round-trips strictly", () => {
  assert.equal(DEFAULT_AGE_SCRYPT_LOG_N, 17);
  assert.throws(
    () => encryptAgeScrypt("{}", "haslo-eksport-1234", { logN: MIN_AGE_SCRYPT_LOG_N - 1 }),
    (err) => err instanceof AgeFormatError && err.code === "INVALID_LOG_N",
  );

  const archivePass = "silne-haslo-archiwum-age-2026";
  const payload = { vaultRevision: 3, records: { Polisa: [{ id: "p1", typProduktu: "terminowe-zycie" }] } };
  const pkgDefault = buildArchivalPackage(payload, archivePass, { exportedAt: "2026-12-17T10:00:00.000Z" });
  const text = pkgDefault.toString("utf8");
  assert.match(text, /^age-encryption\.org\/v1\n-> scrypt /);

  const parsed = parseArchivalPackage(pkgDefault, archivePass);
  assert.equal(parsed.vaultRevision, 3);
  assert.equal(parsed.records.Polisa[0].id, "p1");

  assert.throws(
    () => parseArchivalPackage(pkgDefault, "zle-haslo-archiwum-2026"),
    (err) => err instanceof AgeFormatError,
  );

  const fastAge = encryptAgeScrypt("hello-age", archivePass, { logN: MIN_AGE_SCRYPT_LOG_N });
  assert.equal(decryptAgeScrypt(fastAge, archivePass).toString("utf8"), "hello-age");
});

test("VaultStore separates B9 access and prevents age rollback imports", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "arcatutela-store-test-"));
  t.after(async () => {
    await fs.rm(tmp, { recursive: true, force: true });
  });

  const store = createVaultStore({ vaultDir: tmp, clock: () => new Date("2026-12-17T10:00:00.000Z") });
  await store.init({ passphrase: "haslo-startowe-sejfu-2026", unlockB9: true });
  await store.putRecord("Polisa", {
    id: "pol-b9",
    typProduktu: "terminowe-zycie",
    grupa: "zycie_dochod",
    forma: "indywidualna",
    ubezpieczycielNazwa: "TU Test",
    numerPolisy: "B-001",
    ankietaZdrowia: "TYLKO_DLA_B9",
    status: "aktywna",
  });

  const archivePass = "eksport-haslo-2026";
  const oldArchive = await store.exportAgeArchive({ archivePassphrase: archivePass, logN: 14 });
  await store.putRecord("Osoba", { id: "os-1", etykieta: "Osoba A", isEmergencyContact: true, telefonAwaryjny: "500-000-000" });

  store.lock();
  await store.unlock({ passphrase: "haslo-startowe-sejfu-2026", unlockB9: false });
  const withoutB9 = await store.listRecords({ includeB9: false });
  assert.equal(withoutB9.Polisa[0].numerPolisy, "B-001");
  assert.equal(withoutB9.Polisa[0].ankietaZdrowia, undefined);

  await store.unlock({ passphrase: "haslo-startowe-sejfu-2026", unlockB9: true });
  const withB9 = await store.listRecords({ includeB9: true });
  assert.equal(withB9.Polisa[0].ankietaZdrowia, "TYLKO_DLA_B9");

  await assert.rejects(
    () => store.importAgeArchive({ ageBuffer: oldArchive.ageBuffer, archivePassphrase: archivePass }),
    (err) => err instanceof VaultStoreError && err.code === "VERSION_CONFLICT",
  );
});

import { appendAuditEntry, verifyAuditChain } from "../server/vault/audit-log.mjs";
import { DEFAULT_ARGON2_MEMORY_KIB, DEFAULT_ARGON2_PASSES } from "../server/vault/crypto.mjs";

test("Argon2id normalizes passphrase via NFKC and defaults to 64 MiB / 3 passes while supporting 19 MiB floor", () => {
  assert.equal(DEFAULT_ARGON2_MEMORY_KIB, 65_536);
  assert.equal(DEFAULT_ARGON2_PASSES, 3);
  const salt = crypto.randomBytes(16);
  const nfc = "zażółć-hasło-123".normalize("NFC");
  const nfd = "zażółć-hasło-123".normalize("NFD");
  assert.notEqual(nfc, nfd);
  const k1 = deriveKeyArgon2id(nfc, salt);
  const k2 = deriveKeyArgon2id(nfd, salt);
  assert.deepEqual(k1, k2);
  const legacy = deriveKeyArgon2id("test-passphrase-12", salt, { memory: MIN_ARGON2_MEMORY_KIB, passes: MIN_ARGON2_PASSES, parallelism: 1 });
  assert.equal(legacy.length, 32);
});

test("Keyed-HMAC audit log hash chain verifies intact log and rejects tampering/deletion", () => {
  const master = crypto.randomBytes(32);
  const keys = deriveLayerKeys(master);
  let entries = [];
  entries = appendAuditEntry(entries, keys.AUDIT_HMAC, { eventType: "VAULT_INIT", vaultRevision: 1, ts: "2026-12-18T10:00:00.000Z", meta: { kdfMemoryKiB: 65536 } });
  entries = appendAuditEntry(entries, keys.AUDIT_HMAC, { eventType: "RECORD_UPSERT", entityType: "Polisa", vaultRevision: 2, ts: "2026-12-18T10:05:00.000Z", meta: { action: "create" } });
  assert.equal(verifyAuditChain(entries, keys.AUDIT_HMAC).valid, true);
  assert.equal(verifyAuditChain(entries, keys.AUDIT_HMAC).count, 2);

  const tampered = structuredClone(entries);
  tampered[1].eventType = "POLICY_RENEW";
  assert.equal(verifyAuditChain(tampered, keys.AUDIT_HMAC).valid, false);
  assert.equal(verifyAuditChain([entries[1]], keys.AUDIT_HMAC).valid, false);
  assert.equal(verifyAuditChain(entries, crypto.randomBytes(32)).valid, false);
});

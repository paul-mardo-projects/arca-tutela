import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assertSafeVaultDir, defaultSafeVaultDir, VaultSafetyError } from "../server/vault/git-guard.mjs";

test("git-guard rejects vault inside any .git repository tree", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "arcatutela-git-guard-"));
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  await fs.mkdir(path.join(root, ".git"));
  const insideRepo = path.join(root, "nested", "vault");

  await assert.rejects(
    () => assertSafeVaultDir(insideRepo),
    (err) => err instanceof VaultSafetyError && err.code === "VAULT_IN_GIT_REPO",
  );

  await assert.rejects(
    () => assertSafeVaultDir(path.join(root, ".git")),
    (err) => err instanceof VaultSafetyError && err.code === "VAULT_IN_GIT_REPO",
  );
});

test("git-guard rejects symlink pointing into a .git repository", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "arcatutela-symlink-guard-"));
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const fakeRepo = await fs.realpath(root);
  const repoDir = path.join(fakeRepo, "repo");
  const targetVault = path.join(repoDir, "vault-target");
  await fs.mkdir(path.join(repoDir, ".git"), { recursive: true });
  await fs.mkdir(targetVault, { recursive: true });

  const aliasPath = path.join(fakeRepo, "outside-symlink");
  await fs.symlink(targetVault, aliasPath, "dir");

  await assert.rejects(
    () => assertSafeVaultDir(aliasPath),
    (err) => err instanceof VaultSafetyError && err.code === "VAULT_IN_GIT_REPO",
  );
});

test("git-guard allows clean directory outside Git and provides safe default path", async (t) => {
  const cleanRoot = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "arcatutela-clean-vault-")));
  t.after(async () => {
    await fs.rm(cleanRoot, { recursive: true, force: true });
  });

  const vaultDir = path.join(cleanRoot, "sejf");
  await fs.mkdir(vaultDir, { recursive: true });
  const resolved = await assertSafeVaultDir(vaultDir);
  assert.equal(resolved, await fs.realpath(vaultDir));

  const def = defaultSafeVaultDir();
  assert.equal(def.includes(".git"), false);
});

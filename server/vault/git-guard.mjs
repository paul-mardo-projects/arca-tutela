import { access, realpath } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/** Error thrown when vault path fails safety checks. */
export class VaultSafetyError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = "VaultSafetyError";
    this.code = code;
  }
}

/**
 * Default vault location strictly outside any source repository.
 * @returns {string}
 */
export function defaultSafeVaultDir() {
  return path.join(os.homedir(), ".arca-tutela-vault");
}

async function exists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function resolveWithSymlinks(targetPath) {
  let current = path.resolve(targetPath);
  const tail = [];
  while (!(await exists(current))) {
    const parent = path.dirname(current);
    if (parent === current) break;
    tail.unshift(path.basename(current));
    current = parent;
  }
  const realBase = (await exists(current)) ? await realpath(current) : current;
  return tail.length ? path.join(realBase, ...tail) : realBase;
}

/**
 * Fail-closed guard refusing to store or read vault data inside any Git working tree.
 * Protects families against accidental push of encrypted or decrypted policies to public Git repositories.
 * @param {string} vaultDir
 * @returns {Promise<string>}
 */
export async function assertSafeVaultDir(vaultDir) {
  if (typeof vaultDir !== "string" || !vaultDir.trim()) {
    throw new VaultSafetyError("INVALID_VAULT_DIR", "Ścieżka katalogu sejfu nie może być pusta.");
  }
  const resolved = await resolveWithSymlinks(vaultDir);
  let current = resolved;
  while (true) {
    if (await exists(path.join(current, ".git"))) {
      throw new VaultSafetyError(
        "VAULT_IN_GIT_REPO",
        `Odmowa uruchomienia: katalog sejfu (${resolved}) leży wewnątrz repozytorium Git (${current}). Ustaw ARCA_TUTELA_VAULT_DIR poza repozytorium, np. w $HOME/.arca-tutela-vault.`,
      );
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return resolved;
}

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TAXONOMY_PATH = path.resolve(HERE, "../../catalog/product-taxonomy.v1.json");
const TAXONOMY = Object.freeze(JSON.parse(readFileSync(TAXONOMY_PATH, "utf8")));
const PRODUCTS_BY_ID = new Map(TAXONOMY.products.map((p) => [p.id, Object.freeze(p)]));

const TYP_DLA_RYZYKA = Object.freeze({ pz: "ci", lzg: "lzg" });
const TYP_DLA_WARIANTU_NDP = Object.freeze(TAXONOMY.ndpVariants);
const TYP_ZGONU_DLA_KATEGORII = Object.freeze({
  terminowe: "life_term",
  grupy_otwarte: "life_open_group",
});

function fromMap(mapObj, key) {
  return typeof key === "string" && Object.hasOwn(mapObj, key) ? mapObj[key] : null;
}

/**
 * Returns the canonical product taxonomy catalog (`25` products across `4` groups & `9` product categories).
 * @returns {typeof TAXONOMY}
 */
export function getTaxonomy() {
  return TAXONOMY;
}

/**
 * Returns the closed enum list of `9` canonical product categories.
 */
export function getProductCategories() {
  return TAXONOMY.productCategories ?? [];
}

/**
 * Finds a canonical product definition by id or returns `null`.
 * @param {string} id
 */
export function findProductById(id) {
  return PRODUCTS_BY_ID.get(id) ?? null;
}

/**
 * Deterministic fail-closed product classifier.
 * Never infers product type from free-text product/contract names.
 * @param {{ ryzyko?: string | null, kategoria?: string | null, podstawowa?: boolean, wariantNdp?: string | null }} input
 * @returns {string | null}
 */
export function typProduktuVm({ ryzyko, kategoria, podstawowa, wariantNdp } = {}) {
  if (ryzyko === "zgon") return podstawowa ? fromMap(TYP_ZGONU_DLA_KATEGORII, kategoria) : null;
  if (ryzyko === "ndp") return fromMap(TYP_DLA_WARIANTU_NDP, wariantNdp);
  return fromMap(TYP_DLA_RYZYKA, ryzyko);
}

/**
 * Strict contract allowlist validator (rejects unknown/extra keys instead of silently ignoring them).
 * @param {Record<string, unknown>} obj
 * @param {string[]} allowedKeys
 * @returns {{ ok: boolean, extraKeys: string[] }}
 */
export function validateNoExtraKeys(obj, allowedKeys) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return { ok: false, extraKeys: ["<non-object>"] };
  }
  const allowed = new Set(allowedKeys);
  const extraKeys = Object.keys(obj).filter((k) => !allowed.has(k));
  return { ok: extraKeys.length === 0, extraKeys };
}

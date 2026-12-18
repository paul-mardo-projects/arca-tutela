import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ENTITY_TYPES, FIELD_CLASSIFICATION } from "../server/vault/schema.mjs";
import { getTaxonomy } from "../server/domain/taxonomy.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

function check(cond, msg) {
  if (!cond) errors.push(msg);
}

// 1. Zero runtime/dev dependencies & package metadata in package.json
const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
check(pkg.name === "arca-tutela", "package.json must set name=arca-tutela");
check(pkg.type === "module", "package.json must set type=module");
check(pkg.private === false, "package.json must allow public repository download (private: false)");
check(pkg.license === "SEE LICENSE IN LICENSE", "package.json must reference custom LICENSE");
check(!pkg.dependencies && !pkg.devDependencies && !pkg.optionalDependencies, "Arca Tutela must remain strictly zero-dependency");

// 2. Canonical taxonomy invariants (9 product categories, 25 products across 4 groups, 9 personal risk types, 7 vehicle risk types)
const taxonomy = getTaxonomy();
check(Array.isArray(taxonomy.groups) && taxonomy.groups.length === 4, "Taxonomy must contain exactly 4 groups");
check(Array.isArray(taxonomy.productCategories) && taxonomy.productCategories.length === 9, `Taxonomy must contain 9 productCategories (got ${taxonomy.productCategories?.length})`);
check(Array.isArray(taxonomy.riskTypes) && taxonomy.riskTypes.length === 9, `Taxonomy must contain 9 riskTypes (got ${taxonomy.riskTypes?.length})`);
check(Array.isArray(taxonomy.vehicleRiskTypes) && taxonomy.vehicleRiskTypes.length === 7, `Taxonomy must contain 7 vehicleRiskTypes (got ${taxonomy.vehicleRiskTypes?.length})`);
check(Array.isArray(taxonomy.products) && taxonomy.products.length === 25, `Taxonomy must contain 25 products (got ${taxonomy.products?.length})`);
const uniqueIds = new Set(taxonomy.products.map((p) => p.id));
check(uniqueIds.size === 25, "Taxonomy product IDs must be unique");
const catIds = new Set((taxonomy.productCategories ?? []).map((c) => c.id));
const allowedTracks = new Set(taxonomy.allKnowledgeTracks);
for (const prod of taxonomy.products) {
  check(catIds.has(prod.productCategory), `Missing/unknown productCategory "${prod.productCategory}" in product "${prod.id}"`);
  for (const track of prod.knowledgeTracks ?? []) {
    check(allowedTracks.has(track), `Unknown knowledgeTrack "${track}" in product "${prod.id}"`);
  }
}

// 3. Schema classification completeness & fail-closed B9/ART10 non-egress invariant
check(ENTITY_TYPES.length === 10, `Expected 10 entity types in schema (got ${ENTITY_TYPES.length})`);
const VALID_KLASA = new Set(["A", "B", "B9", "ART10"]);
const VALID_EGRESS = new Set(["none", "enum", "uuid"]);
for (const entityType of ENTITY_TYPES) {
  const fields = FIELD_CLASSIFICATION[entityType];
  check(fields && typeof fields === "object", `Missing FIELD_CLASSIFICATION for ${entityType}`);
  if (!fields) continue;
  for (const [field, meta] of Object.entries(fields)) {
    check(VALID_KLASA.has(meta.xKlasa), `Invalid xKlasa "${meta.xKlasa}" on ${entityType}.${field}`);
    check(VALID_EGRESS.has(meta.xEgress), `Invalid xEgress "${meta.xEgress}" on ${entityType}.${field}`);
    if ((meta.xKlasa === "B9" || meta.xKlasa === "ART10" || meta.xKlasa === "B") && meta.xEgress !== "none") {
      errors.push(`PII/Special category field ${entityType}.${field} (${meta.xKlasa}) must never egress (${meta.xEgress})`);
    }
  }
}

// 4. Service Worker shell-only cache invariant (never cache /api/ or vault payloads)
const swSrc = readFileSync(path.join(ROOT, "public/pwa/sw.js"), "utf8");
const shellMatch = swSrc.match(/const PUBLIC_SHELL = new Set\(\[([\s\S]*?)\]\)/);
check(Boolean(shellMatch), "Service Worker must define explicit PUBLIC_SHELL Set");
if (shellMatch) {
  check(!shellMatch[1].includes("/api/"), "PUBLIC_SHELL must never contain /api/ entries");
  check(!shellMatch[1].includes("vault"), "PUBLIC_SHELL must never contain vault data entries");
}
check(swSrc.includes('url.pathname.startsWith("/api/")') && swSrc.includes("!PUBLIC_SHELL.has(url.pathname)"), "Service Worker must bypass non-PUBLIC_SHELL and /api/ routes");

// 5. Public docs & demo Zero-PII static check (no raw @, no 11-digit PESELs, no real-looking IBANs)
const docAndDemoFiles = [
  "README.md",
  "PRIVACY.md",
  "THREAT_MODEL.md",
  "SECURITY.md",
  "LICENSE",
  "samples/demo-vault.mjs",
];
for (const rel of docAndDemoFiles) {
  const content = readFileSync(path.join(ROOT, rel), "utf8");
  check(!content.includes("@"), `Zero-PII invariant failed: raw "@" found in ${rel}`);
  check(!/\b\d{11}\b/.test(content), `Zero-PII invariant failed: 11-digit sequence found in ${rel}`);
  check(!/\+48[\s-]?\d{3}[\s-]?\d{3}[\s-]?\d{3}/.test(content), `Zero-PII invariant failed: +48 9-digit phone pattern found in ${rel}`);
  const contentWithoutUuids = content.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, " ");
  check(!/(?<![0-9a-fA-F])(?:\d{4}(?:[\s-]\d{4}){3}|\d{16})(?![0-9a-fA-F])/.test(contentWithoutUuids), `Zero-PII invariant failed: 16-digit card number pattern found in ${rel}`);
  check(!/\bPL\s?\d{2}(?:\s?\d{4}){6}\b/i.test(content), `Zero-PII invariant failed: 26-digit PL IBAN found in ${rel}`);
}

// 6. GitHub Actions pinned SHA invariant
const ciYml = readFileSync(path.join(ROOT, ".github/workflows/ci.yml"), "utf8");
const usesLines = ciYml.match(/uses:\s+[^\s]+/g) ?? [];
check(usesLines.length >= 2, "CI workflow must declare actions");
for (const u of usesLines) {
  check(/@[0-9a-f]{40}$/.test(u.trim()), `CI action must be pinned by 40-char commit SHA: ${u}`);
}

if (errors.length > 0) {
  console.error("ARCA-TUTELA STATIC CHECK FAILED:");
  for (const err of errors) console.error(` - ${err}`);
  process.exit(1);
}

console.log(`check-invariants OK: 0 errors (${taxonomy.products.length} products, ${ENTITY_TYPES.length} entities, ${docAndDemoFiles.length} Zero-PII files verified).`);

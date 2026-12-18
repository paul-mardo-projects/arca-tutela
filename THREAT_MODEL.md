# Model Zagrożeń (THREAT_MODEL.md)

| # | Zagrożenie | Zastosowana kontrola techniczna | Test weryfikujący (`npm test`) |
|---|---|---|---|
| 1 | Wypchnięcie prywatnych polis do publicznego repozytorium Git | `Git Remote Guard` odmawia startu, gdy `VAULT_DIR` leży wewnątrz repozytorium Git; oddzielne `.gitignore` | `tests/git-guard.test.mjs` |
| 2 | Atak ze strony WWW (CSRF / DNS rebinding) na `127.0.0.1:3090` | Nasłuch wyłącznie `127.0.0.1`, walidacja `Host` i `Origin`, token `X-ArcaTutela-Token` (`401` bez tokenu), zakaz mutacji przez `GET`, brak CORS | `tests/http-security.test.mjs` |
| 3 | Wyciek odszyfrowanych danych przez Service Worker / cache | Jawna lista `PUBLIC_SHELL` w `public/pwa/sw.js` (brak `/api/*`), `Cache-Control: no-store`, `CSP frame-ancestors 'none'` | `tools/check-invariants.mjs` + `tests/http-security.test.mjs` |
| 4 | Zbyt słabe wyprowadzanie klucza (brute-force offline) | Natywny `Argon2id` (`Node >= 24.7`, minimum `19456 KiB`, `passes >= 2`, `parallelism >= 1`) i `scrypt N=2^17` | `tests/crypto-age.test.mjs` |
| 5 | Manipulacja rekordem lub podmiana warstw `A <-> B9` | `AES-256-GCM` z losowym 12B `nonce` i `AAD` wiążącym `recordId:layer` + osobne podklucze `HKDF` | `tests/crypto-age.test.mjs` |
| 6 | Brak możliwości odszyfrowania archiwum za 15 lat | Eksport archiwalny w standardzie `age-encryption.org/v1` (`scrypt` + STREAM `ChaCha20-Poly1305`) + instrukcja TXT | `tests/crypto-age.test.mjs` |
| 7 | Wyciek danych medycznych `B9` lub PII do wydruku `L0/L1` lub egressu | Izolacja podklucza `B9`, projektor `projectForLevel` i `projectCatalogEgress` z `additionalProperties: false` | `tests/canary-zero-pii.test.mjs` |
| 8 | Zapis haseł bankowych / PIN / 2FA i nielegalne logowanie po zgonie | Walidator `assertNoForbiddenSecrets` blokuje hasła przed zapisem i szyfrowaniem | `tests/canary-zero-pii.test.mjs` |
| 9 | Nadpisanie nowszych danych sejfu starym eksportem | Monotoniczny `vaultRevision`; import starszej migawki zwraca `409 VERSION_CONFLICT` | `tests/http-security.test.mjs` |
| 10 | Błędy domenowe / naruszenie KNF IDD / MiFID lub zaszyfrowany PDF z wstrzyknięciem | Deterministyczne reguły `FAIL-CLOSED`, lint słownikowy IDD, walidacja magic bytes PDF/PNG/JPEG, odrzucanie `/Encrypt`, ostrzeżenia prompt-injection oraz lint prostego języka (`<= 15 słów`, zero `—`/`–`) | `tests/domain-fail-closed.test.mjs` + `tests/ux-grief-lint.test.mjs` + `tests/ocr-pdf-attachments.test.mjs` |

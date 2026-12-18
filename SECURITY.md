# Polityka Bezpieczeństwa (SECURITY.md)

## Zakres i zasady zgłaszania podatności

- **NIGDY nie wklejaj prywatnych polis, numerów PESEL, IBAN, skanów dokumentów medycznych ani szyfrogramów w zgłoszeniach GitHub Issues ani Pull Requestach.**
- Zgłoszenia dotyczące bezpieczeństwa (np. kryptografii `AES-256-GCM`, `Argon2id`, `age v1`, CSRF, `Host/Origin`, wycieku danych między warstwami `A/B/B9` czy parsera PDF) opisuj wyłącznie na danych syntetycznych (`TestowyRekord_01`, fałszywe wartości).
- Rdzeń **Arca Tutela** (twórca: **Paul Mardo** — `paulmardo.pl` | `plan.paulmardo.pl`) działa wyłącznie na interfejsie lokalnym `127.0.0.1` i ma `0` zewnętrznych zależności runtime (`package.json`), co eliminuje podatności łańcucha dostaw paczek `npm`.

## Krytyczne zabezpieczenia wbudowane

1. **Git Remote Guard (`server/vault/git-guard.mjs`):** Aplikacja odmawia startu, jeżeli katalog sejfu `ARCA_TUTELA_VAULT_DIR` leży wewnątrz drzewa repozytorium Git.
2. **Hardened Loopback (`server/app.mjs`):** Walidacja nagłówków `Host` i `Origin`, wymagany losowy token sesyjny `X-ArcaTutela-Token` w pamięci RAM, zakaz mutacji przez `GET`, brak CORS, nagłówki `CSP` i `Cache-Control: no-store`.
3. **Zero Bank Passwords (`server/vault/schema.mjs`):** System twardo odrzuca zapis haseł bankowych, PIN-ów, kodów 2FA, seedów kryptowalutowych i kluczy prywatnych.
4. **Bezpieczne przetwarzanie i szyfrowanie PDF (`server/vault/policy-ocr.mjs`, `server/vault/store.mjs`):** Weryfikacja sygnatur binarnych PDF/PNG/JPEG, limit `10 MiB`, odrzucanie zaszyfrowanych PDF-ów (`/Encrypt`), izolacja podprocesów i szyfrowanie załączników w warstwie `B` (`UUID` walidowane przeciw path traversal).
5. **Offline Archival Recovery (`server/vault/age.mjs`):** Eksport `age-encryption.org/v1` (`scrypt` + `ChaCha20-Poly1305`) umożliwia odczyt danych za 15 lat niezależnym narzędziem CLI bez uruchamiania Node.js.

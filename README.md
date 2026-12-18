# Arca Tutela — Sejf Ubezpieczeniowy i Rodzinny (Local-First, Zero-Dep ESM + PWA)

**Arca Tutela** to bezpłatne, działające wyłącznie lokalnie (`http://127.0.0.1:3090/`) narzędzie stworzone przez **Paula Mardo** ([paulmardo.pl](https://paulmardo.pl) | [plan.paulmardo.pl](https://plan.paulmardo.pl)), obejmujące **10 rejestrów rodzinnych**: polisy ubezpieczeniowe (w 9 kategoriach i 25 produktach — z lokalnym odczytem PDF bez użycia tokenów AI oraz szyfrowanym archiwum załączników PDF), pożyczki i kredyty wpisywane ręcznie (*zobowiązania i wierzytelności*), osoby i kontakty z rolami, dokumenty prawne (*testament z wykonawcą, pełnomocnictwa, zarząd sukcesyjny JDG z osobą zapasową, umowy spółek i kartę etatu*), aktywa (*ZUS/OFE, IKE, IKZE, OIPE, PPK, TFI, lokaty, maklerzy XTB/IBKR/mBank/BOŚ, fintechy poza KIR, krypto bez seeda*), życie cyfrowe (*Google/Apple/Proton/Meta/Microsoft/Bitwarden/self-hosting*), zlecenia stałe, majątek fizyczny (*pojazdy, nieruchomości, kolekcje, broń*) oraz instrukcję obsługi domu i zwierząt („Czerwona Teczka 2.0”).

- **Lokalny OCR PDF (0 tokenów AI) i załączniki PDF:** odczyt polisy z pliku PDF/PNG/JPG wyłącznie lokalnie na komputerze użytkownika (`pdftotext` lub wbudowany parser `zlib` + opcjonalnie lokalny `tesseract`) z jawnym wskazaniem rozpoznanych pól i braków, automatycznym uzupełnieniem formularza oraz zapisem zaszyfrowanego pliku PDF do pobrania w dowolnym momencie.
- **Tryb „Coś się stało” (5 scenariuszy):** śmierć, śpiączka, jednoczesna śmierć obojga rodziców, zaginięcie (`art. 29-31 KC`) oraz utrata pamięci/trauma — z regułą pierwszej minuty **AFU/BFU** (podłączenie telefonu do ładowarki, zakaz amatorskich serwisów GSM) i ostrzeżeniem przed halucynacjami AI w prawie.
- **Karta Medyczna do portfela (Warstwa B9):** wydruk bezpieczny (`grupaKrwi`, alergie, leki, dawstwo, lekarz, kontakty ICE — bez PESEL, IBAN i kwot polis).

---

## Twórca i licencja (bezpłatny użytek własny, bez zgody na rozpowszechnianie)

- **Twórca programu:** **Paul Mardo** — [paulmardo.pl](https://paulmardo.pl) | [plan.paulmardo.pl](https://plan.paulmardo.pl)
- **Zasady korzystania ([LICENSE](LICENSE)):** Program **Arca Tutela** jest **bezpłatny** do dowolnego pobrania na własny komputer, uruchamiania lokalnie oraz korzystania na użytek własny (prywatny i rodzinny). **Bez uprzedniej pisemnej zgody twórcy zabronione jest jakiekolwiek dalsze rozpowszechnianie programu, publikowanie kopii lub wersji zmodyfikowanych, udostępnianie osobom trzecim oraz wykorzystanie komercyjne.**

---

> **Zanim pobierzesz kod i uruchomisz program lokalnie:**
> 1. **NIGDY nie trzymaj katalogu danych sejfu wewnątrz sklonowanego repozytorium Git** (nawet zaszyfrowanego). Domyślną i jedyną bezpieczną lokalizacją jest katalog poza Gitem, np. `$HOME/.arca-tutela-vault` lub zmienna środowiskowa `ARCA_TUTELA_VAULT_DIR`. Wbudowany strażnik startowy blokuje uruchomienie serwera, jeśli wykryje `.git` nad katalogiem danych.
> 2. **Reguła Zero Bank Passwords:** Arca Tutela nie przechowuje haseł bankowych, kodów PIN ani 2FA (po śmierci logowanie się jako zmarły narusza prawo i regulaminy banków — zamiast tego przygotuj poduszkę finansową na osobnym koncie małżonka, `art. 56` Prawa bankowego i listę zleceń stałych).
> 3. **Neutralność KNF / IDD / MiFID II:** Narzędzie nie jest doradcą finansowym ani dystrybutorem ubezpieczeń — nie tworzy rankingów towarzystw, nie wskazuje „najlepszej polisy” ani nie zastępuje opinii prawnej czy notarialnej.

## Wymagania i szybki start (zero instalacji paczek `npm`)

- Wymagany **Node.js `>= 24.7.0`** (wykorzystuje natywne `crypto.argon2` oraz wbudowane moduły `node:*`).

```bash
git clone https://github.com/paul-mardo-projects/arca-tutela.git
cd arca-tutela
ARCA_TUTELA_VAULT_DIR="$HOME/.arca-tutela-vault" npm start
```

Po uruchomieniu otwórz w przeglądarce `http://127.0.0.1:3090/`. Możesz zacząć bez tworzenia pliku od **Trybu Demo (0 PII)** lub zainicjować własny szyfrowany sejf.

## Architektura bezpieczeństwa i odzysk za 15 lat (`age v1`)

- **Warstwa robocza:** `AES-256-GCM` z losowymi nazwami plików rekordów i rozdzielonymi podkluczami `HKDF` dla warstw `A` (metadane), `B` (dane rodzinne i dokumenty), `B9` (medyczne / `karta zgonu`) oraz `ART10` (zaświadczenie o braku zakazów zarządcy sukcesyjnego). Załączniki PDF szyfrowane są osobno w warstwie `B`.
- **Eksport archiwalny `age v1`:** Każda kopia archiwalna korzysta ze standardu `age-encryption.org/v1` (`scrypt` + `ChaCha20-Poly1305`), dzięki czemu za 15 lat rodzina odszyfruje paczkę standardowym narzędziem `age -d` nawet bez Node.js i kodu Arca Tutela:
  ```bash
  age -d sejf-archiwum.age > archiwum.json
  ```
- **Odzysk klucza i koperta `L0/L1/L2`:** Kreator generuje niezależny klucz odzyskiwania (do podziału w schemacie `2-z-2`, `2-z-3` lub parametrycznym `K-z-N` Shamira, np. `3-z-5` czy `5-z-10`, w tym możliwość depozytu nośnika u notariusza z `art. 106–107` Prawa o notariacie) oraz kopertę papierową `L0/L1` czytelną w <= 15 minut bez komputera.

## Testy i weryfikacja integralności

```bash
npm run validate
```

Zobacz także [PRIVACY.md](PRIVACY.md), [THREAT_MODEL.md](THREAT_MODEL.md), [SECURITY.md](SECURITY.md) oraz [LICENSE](LICENSE).

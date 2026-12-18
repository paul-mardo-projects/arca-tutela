# Prywatność i RODO (PRIVACY.md)

## 1. Pozycja prawna użytkownika i twórcy programu

1. **Użytkownik prywatny / domowy (`art. 2 ust. 2 lit. c RODO`, motyw 18):** Korzystanie z **Arca Tutela** lokalnie na `127.0.0.1:3090` dla spraw własnych i domowych korzysta z wyłączenia domowego, dopóki dane nie opuszczają gospodarstwa domowego ani nie są publikowane osobom nieokreślonym (`TSUE C-101/01` Lindqvist, `C-212/13` Ryneš, `C-25/17` Jehovan todistajat, `C-345/17` Buivids).
2. **Rola twórcy oprogramowania (**Paul Mardo** — `paulmardo.pl` | `plan.paulmardo.pl`, `EDPB 07/2020`, `Dyrektywa PLD 2024/2853`, `CRA 2024/2847`):** Twórca oprogramowania nie hostuje bazy danych, nie odbiera telemetrii, nie uruchamia chmurowego OCR ani nie zbiera zgłoszeń z danymi użytkowników — w tym zakresie nie staje się administratorem ani podmiotem przetwarzającym treści sejfu. Ponadto licencja ([LICENSE](LICENSE)) dopuszcza wyłącznie bezpłatne pobranie programu do użytku własnego, bez zgody na dalsze rozpowszechnianie lub świadczenie usług osobom trzecim.

## 2. Gwarancja braku telemetrii i braku AI po stronie chmury

- Aplikacja nigdy nie wykonuje wychodzących połączeń HTTP z danymi sejfu ani z treścią odczytywanych polis PDF (lokalny OCR działa w `0` tokenach AI).
- Token sesji `X-ArcaTutela-Token` przebywa wyłącznie w ulotnej pamięci JavaScript otwartej karty przeglądarki i znika po zamknięciu karty lub zablokowaniu sejfu.
- `Service Worker` (`public/pwa/sw.js`) buforuje wyłącznie jawną, statyczną powłokę aplikacji (`PUBLIC_SHELL`) — żadna odpowiedź `/api/*` ani dane polisy nie trafiają do pamięci podręcznej.

## 3. Warstwy klasyfikacji danych (`x-klasa`)

- **Warstwa A:** Metadane strukturalne (typ produktu, kategoria produktu, grupa, status, daty, kwoty składek/sum — w sieci nigdy nie opuszczają maszyny daty ani sumy).
- **Warstwa B:** Dane identyfikujące osoby, numery polis, załączniki PDF, IBAN, cesje, testamenty, wskazówki cyfrowe (nigdy nie opuszczają sejfu; niedostępne w karcie `L0/L1`).
- **Warstwa B9 i Art. 10:** Dokumentacja medyczna, ankiety zdrowia, wyłączenia, `karta zgonu` z przyczyną, psycholodzy dzieci, relacje wrażliwe, oświadczenia zarządcy sukcesyjnego o braku zakazów — przechowywane pod odrębnym podkluczem HKDF (`arca-tutela/v1/layer-B9`, `arca-tutela/v1/layer-ART10`).
- **ZAKAZANE (`Zero Bank Passwords`):** Hasła bankowe, PIN-y, kody 2FA i seedy kryptowalutowe są odrzucane przed zapisem.

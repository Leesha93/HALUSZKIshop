# HALUSZKIshop

Interaktywny sklep i konfigurator zamówień stworzeń do gry ARK: Survival Ascended na serwerze **Mroczne Zakamarki** (HTML5, Tailwind CSS, Vue 3).

## Funkcje

- **Wyszukiwanie i filtry** w jednym przyklejonym pasku u góry: nazwa, kategorie (Wszystkie, Nowości, Mutowane, Bojowe, Użytkowe, Latające, Wodne, Towarzysze), suwak ceny maksymalnej (maksimum = najwyższa cena bazowa, czyli „Dowolna”) oraz sortowanie.
- **3-kolumnowy konfigurator**: portret i opcje (płeć, postać, kastrat z rabatem -20%), warianty katalogowe i statystyki z mutacjami, przyklejone podsumowanie zamówienia z poziomem, dostępnością i ceną.
- **Gotowe zestawy 1 klik** oraz ręczny wybór mutacji dla każdej z 6 statystyk. Cena pochodzi z katalogu albo z wyceny indywidualnej; cen pojedynczych mutacji nie wyliczamy.
- **Linki do konfiguracji**: `/d/<slug>/#b1/hp98-stam98/k` (baza, mutacje, kastrat). Ten sam link trafia do skopiowanego zamówienia jako „Podgląd”, a odnośnik wklejony na Discordzie ma kartę podglądu (Open Graph).
- **Koszyk**: panel z prawej, do 10 sztuk. „Zamów” wysyła listę do funkcji Supabase `zamowienie`, która liczy ceny, pilnuje limitów i wysyła priv od bota z przyciskami „Przygotowane”, „Zrealizowane” i „Anuluj zamówienie” (`discord-przycisk`). „Przygotowane” i anulowanie (po potwierdzeniu) wysyłają powiadomienie pozostałym z tribu; na stałe w bazie zostaje dopiero zrealizowane zamówienie. Privy dostają wszyscy aktywni członkowie tribu.
- **Kopiowanie zamówienia**: sformatowany tekst gotowy do wklejenia na Discordzie.
- **Responsywny interfejs**: dolny pasek z ceną i przyciskiem kopiowania na telefonach, przyklejone podsumowanie na desktopie.

## Struktura projektu

- `index.html` – szkielet interfejsu i metatagi Open Graph / Twitter
- `app.js` – logika Vue 3 (filtry, kalkulator, routing `/d/<slug>/`, generator zamówienia)
- `style.css` – motyw, animacje, paski przewijania
- `supabase_data.js` – pobieranie ofert z Supabase
- `shop_list_data.js` – kopia zapasowa ofert (`SHOP_LIST_DATA`), **generowana przy publikacji**, nie edytuj ręcznie
- `ark_data.js` – rejestr cen minimalnych i specyfikacji wariantów (`DINO_REGISTRY`)
- `icon_mapping.js` – powiązania nazw stworzeń z ikonami
- `tribe/` – Strefa tribu, tylko dla osób z tabeli `czlonkowie` (logowanie przez Discorda, Supabase Auth). Goście (tabela `goscie`, `supabase/goscie.sql`) widzą to samo, ale niczego nie zmieniają
  - `lacznik/` – odczyt zrzutów, łączenie i wycena, wspólne dla tribu (tabela `dino`, `w_laczniku`)
  - `lista/` – oferty sklepiku pogrupowane po gatunku, edycja z wyceną z kalkulatora sklepiku (tabela `oferty`) oraz gatunki, warianty i ceny bazowe (tabela `gatunki`)
  - `common.js`, `app.css` – części wspólne; `supabase-js.min.js` to kopia biblioteki 2.121.0
- `supabase/functions/cena/` – funkcja Supabase, która pyta kalkulator serwera o cenę (wdrożona z `verify_jwt = false`, sama sprawdza członkostwo)
- `ico/` – ikony portretowe gatunków
- `ui/` – grafiki interfejsu (logo `raw.png`, ikony statystyk `30px-*.webp`)
- `.github/scripts/generate_previews.js` – generuje strony podglądu `d/<slug>/` dla każdego stworzenia (uruchamiany w GitHub Actions)
- `.github/workflows/deploy.yml` – budowa i publikacja na GitHub Pages
- `aktualizuj_sklep.bat`, `generuj_screeny.bat` – pomocnicze skrypty lokalne (poza repozytorium)

## Aktualizacja oferty

Oferty są w tabeli `oferty` w Supabase. Edytuje się je w Strefie tribu (Oferty sklepiku) albo w panelu: **Table Editor → oferty**. Sklepik pokazuje zmiany po odświeżeniu strony.

- Nowa oferta: **Insert → Insert row**. Pola `id` i `lvl` zostaw puste, wypełniają się same.
- `typ`: `gryzak`, `wodny`, `zbieracz`, `latacz` albo `pet`.
- Puste statystyki i mutacje po prostu zostaw puste.

Podglądy linków (Discord) i kopia zapasowa `shop_list_data.js` odświeżają się przy publikacji strony, raz dziennie albo ręcznie (Actions → Deploy GitHub Pages → Run workflow).

Strukturę tabeli i pierwszy import zawiera `supabase/oferty.sql`.

## Uruchomienie lokalne

Otwórz `index.html` w przeglądarce (działa też z `file://`, linki używają wtedy samego hasha `#slug/...`) albo uruchom lokalny serwer HTTP.

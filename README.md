# HALUSZKIshop

Interaktywny sklep i konfigurator zamówień stworzeń do gry ARK: Survival Ascended na serwerze **Mroczne Zakamarki** (HTML5, Tailwind CSS, Vue 3).

## Funkcje

- **Wyszukiwanie i filtry** w jednym przyklejonym pasku u góry: nazwa, kategorie (Wszystkie, Nowości, Mutowane, Bojowe, Użytkowe, Latające, Wodne, Towarzysze), suwak ceny maksymalnej (maksimum = najwyższa cena bazowa, czyli „Dowolna”) oraz sortowanie.
- **3-kolumnowy konfigurator**: portret i opcje (płeć, postać, kastrat z rabatem -20%), warianty katalogowe i statystyki z mutacjami, przyklejone podsumowanie zamówienia z poziomem, dostępnością i ceną.
- **Gotowe zestawy 1 klik** oraz ręczny wybór mutacji dla każdej z 6 statystyk. Cena pochodzi z katalogu albo z wyceny indywidualnej; cen pojedynczych mutacji nie wyliczamy.
- **Linki do konfiguracji**: `/d/<slug>/#b1/hp98-stam98/k` (baza, mutacje, kastrat). Ten sam link trafia do skopiowanego zamówienia jako „Podgląd”, a odnośnik wklejony na Discordzie ma kartę podglądu (Open Graph).
- **Kopiowanie zamówienia**: sformatowany tekst gotowy do wklejenia na Discordzie.
- **Responsywny interfejs**: dolny pasek z ceną i przyciskiem kopiowania na telefonach, przyklejone podsumowanie na desktopie.

## Struktura projektu

- `index.html` – szkielet interfejsu i metatagi Open Graph / Twitter
- `app.js` – logika Vue 3 (filtry, kalkulator, routing `/d/<slug>/`, generator zamówienia)
- `style.css` – motyw, animacje, paski przewijania
- `shop_list_data.js` – baza stworzeń i wariantów (`SHOP_LIST_DATA`), **generowana automatycznie**, nie edytuj ręcznie
- `ark_data.js` – rejestr cen minimalnych i specyfikacji wariantów (`DINO_REGISTRY`)
- `icon_mapping.js` – powiązania nazw stworzeń z ikonami
- `ico/` – ikony portretowe gatunków
- `ui/` – grafiki interfejsu (logo `raw.png`, ikony statystyk `30px-*.webp`)
- `.github/scripts/generate_previews.js` – generuje strony podglądu `d/<slug>/` dla każdego stworzenia (uruchamiany w GitHub Actions)
- `.github/workflows/deploy.yml` – budowa i publikacja na GitHub Pages
- `update_shop.py` / `update_shop.bat` – aktualizacja oferty (patrz niżej)
- `aktualizuj_sklep.bat`, `generuj_screeny.bat` – pomocnicze skrypty lokalne (poza repozytorium)

## Aktualizacja oferty

Źródłem danych jest lokalny plik `shop_list.xlsx` (arkusz `SELL`, poza repozytorium).

1. Edytuj `shop_list.xlsx` i zapisz go (zamknij Excela).
2. Uruchom `update_shop.bat` (albo `python update_shop.py`). Skrypt zamienia arkusz na `shop_list_data.js`, a jeśli dane się zmieniły, robi commit i push na GitHuba.
3. Samo wygenerowanie pliku bez wysyłania: `python update_shop.py --no-push`. Inna ścieżka do xlsx: `python update_shop.py "C:\sciezka\shop_list.xlsx"`.

Po pushu GitHub Actions generuje podglądy stworzeń i publikuje stronę.

## Uruchomienie lokalne

Otwórz `index.html` w przeglądarce (działa też z `file://`, linki używają wtedy samego hasha `#slug/...`) albo uruchom lokalny serwer HTTP.

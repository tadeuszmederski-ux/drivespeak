# DriveSpeak — Angielski w aucie (PWA Hands-Free)

Aplikacja **PWA** na telefon (**Pixel 9 Pro** / Android / Chrome) oraz komputer do nauki mówionego angielskiego w trakcie jazdy samochodem — zaprojektowana tak, aby **maksymalnie zwolnić ręce i wzrok kierowcy**.

## Najważniejsze funkcje Hands-Free
- **3 tryby pracy w trasie** (przełączane jednym dotknięciem przed ruszeniem):
  1. **🎙️ Trener (Aktywny)** — lektor czyta zdanie po polsku → sygnał dźwiękowy → mówisz po angielsku → rozpoznawanie mowy ocenia odpowiedź (uwzględnia skróty `I'm / I am`, liczby i synonimy) → w razie błędu lub ciszy (np. manewr na drodze) podaje wzorzec i daje szansę na natychmiastowe powtórzenie.
  2. **🗣️ Powtarzaj (Shadowing)** — polskie znaczenie → angielski wzorzec → powtarzasz na głos za lektorem.
  3. **📻 Radio (Bez mikrofonu)** — polskie zdanie → pauza na przetłumaczenie w myślach → dwukrotny angielski wzorzec (normalnie i wolniej).
- **Powtórki interwałowe SRS (algorytm SM-2 + kolejka śród-sesyjna)**:
  - Trudne lub pominięte zdania wracają automatycznie po ~2,5 minuty jeszcze podczas tej samej trasy.
  - Opanowane zdania wydłużają interwały (`1 dzień → 3 dni → 7+ dni`).
- **Proponowanie czasu lekcji + licznik trasy**:
  - Przed ruszeniem aplikacja proponuje optymalną długość lekcji (np. `10`, `15`, `20`, `30 min` lub `Bez limitu`) na podstawie zaległych powtórek SRS oraz wyników ostatniego testu — można wybrać jednym dotknięciem lub odpowiedzieć głosem (`🎙️ Zapytaj mnie głosem`).
  - Po upływie czasu dokańcza bieżące zdanie i podaje głosowe podsumowanie trasy z opcją `+5 min`.
- **Okresowy moduł Testu Postępów + automatyczna adaptacja ćwiczeń**:
  - Co określoną liczbę lekcji (domyślnie co 3 lekcje, a także w dowolnej chwili pod ikoną `🎯`) DriveSpeak proponuje krótki **Test Postępów** (6–10 zdań bez podpowiedzi, łączący sprawdzenie pamięci SRS z nowymi zdaniami `A2–C1`).
  - Na podstawie wyniku testu aplikacja szacuje mówiony poziom (`A2–C1`), pokazuje progres względem poprzednich testów i **automatycznie dostosowuje ćwiczenia**: zwiększa priorytet słabszych kategorii (`2.6×`), dobiera poziom trudności, tempo lektora EN, czas na odpowiedź, a przy niższym wyniku włącza rozgrzewkę Shadowing i automatyczne podpowiedzi pierwszych słów.
- **4 sposoby sterowania bez patrzenia na ekran**:
  1. **Zero dotyku**: pełna pętla głosowa działa sama od naciśnięcia `START JAZDY`.
  2. **Komendy głosowe** (gdy mikrofon słucha): powiedz `repeat` (powtórz), `hint` (podpowiedź pierwszych słów), `skip` (następne), `slower` (wolniej) lub `pause` (pauza).
  3. **Przyciski na kierownicy (Bluetooth Media Session)**: `⏭` następne zdanie, `⏮` powtórz, `⏯` pauza/wznów + wyświetlanie aktualnego zdania na ekranie radia/auta.
  4. **Gesty na ślepo po ekranie**: przesuń w prawo `→` (dalej), w lewo `←` (powtórz), w górę `↑` (podpowiedź), dotknij dużego koła (pauza/wznów).
- **Blokada wygaszania ekranu (Wake Lock API)** + ciemny interfejs **OLED** nieoślepiający w nocy.
- **80+ gotowych praktycznych zdań** (Podróż i droga, Codzienne rozmowy, Praca i spotkania, Audyty i wizyty w zakładzie, Idiomy/Phrasal Verbs) + **dodawanie i hurtowy import własnych zwrotów** + kopia zapasowa JSON.

## Uruchomienie na komputerze (Windows)
1. Kliknij dwukrotnie `start_drivespeak.bat` (lub uruchom `python server.py`).
2. Otworzy się przeglądarka pod adresem `http://localhost:8085` (w Chrome działa zarówno lektor PL/EN, jak i mikrofon).

## Instalacja jako PWA na Pixel 9 Pro (identycznie jak Goodroad)
Przeglądarka Chrome na Androidzie wymaga **HTTPS**, aby dać aplikacji PWA stały dostęp do mikrofonu, pracy offline i instalacji na ekranie głównym:
1. Opublikuj folder na **GitHub Pages** (plik `.nojekyll` jest już gotowy — dokładnie tak samo jak dla `Goodroad`).
2. Otwórz link `https://...github.io/drivespeak/` w **Chrome na Pixel 9 Pro**.
3. Kliknij menu `⋮` → **Dodaj do ekranu głównego / Zainstaluj aplikację** i przy pierwszym starcie zezwól na mikrofon (**Zawsze zezwalaj**).

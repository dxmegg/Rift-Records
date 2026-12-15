# Rift Records

Aplikacja na Windows (Electron, React, TypeScript, better-sqlite3) trzymająca lokalnie historię meczów LoL i statystyki. Najważniejszy jest ARAM Mayhem. Repo jest publiczne.

## Język

- Rozmawiaj po polsku. Kod, komentarze, commity, CHANGELOG, README i teksty w interfejsie pisz po angielsku.

## Gdzie co jest

- Start: [mapa programu](docs/program-map.md) wskazuje, który kod, jakie sprawdzenia i jaka dokumentacja należą do zadania.
- `src/main`: proces główny (`db/` baza i statystyki, `lcu/` klient League, `riot-api.ts`).
- `src/preload`, `src/shared/api.ts`: most IPC; nowa metoda wymaga zmian w obu i w `ipc-handlers.ts`.
- `src/renderer`: interfejs. `scripts/check-*.mjs`: testy.

## Szczegółowe zasady (czytaj przed pracą w danym obszarze)

- `.claude/rules/dane-baza.md`: baza, migracje, eksport/import, Riot API, LCU (`src/main`, `scripts`).
- `.claude/rules/interfejs.md`: widoki i komponenty (`src/renderer`).
- `.claude/rules/kod.md`: TypeScript, IPC, bezpieczeństwo, zakazane wzorce (`src`).
- Claude ładuje te pliki sam po ścieżkach edytowanych plików; w innych narzędziach (Codex) przeczytaj właściwy plik na to wskazanie.

## Oszczędność tokenów i testy

- Czytaj tylko fragment wokół szukanego symbolu (`offset`/`limit`); cały plik tylko, gdy to konieczne.
- Plan: najpierw jego stan, potem tylko sekcja o bieżącym etapie; cały plan tylko na moją prośbę albo gdy bez niego nie da się zdecydować.
- Zapytania do SQLite: konkretne kolumny i zawsze `LIMIT`; nigdy `SELECT *` ani zrzut `raw_gz`.
- Pomijaj szum: `data/*.db`, `dist/`, `node_modules/`, lockfile, zrzuty ekranu, makiety HTML i obrazy, chyba że wskażę plik.
- Testy: tylko niezbędne asercje (logika i przypadki brzegowe) dopisane do istniejącego `scripts/check-*.mjs`, najlepiej zwartymi przypadkami tabelarycznymi. Nowego pliku testowego nie twórz bez mojej decyzji.
- Sprawdzenie robisz raz na końcu, w zakresie z sekcji Komendy; wynik wykorzystaj ponownie przy commicie tej samej wersji.
- Na koniec etapu: lista zmienionych plików i tylko krytyczne uwagi lub następny krok.

## Komendy

- `npm run dev -- --remoteDebuggingPort 9222`: aplikacja deweloperska; zawsze z tą flagą.
- Dobierz jedno sprawdzenie do rodzaju zmiany (ta sama zasada przed commitem):
  - wygląd: wystarczy sprawdzenie w devce przez port 9222;
  - logika: jeden celowany test, np. `node --no-warnings --test scripts/check-<obszar>.mjs`;
  - pełny zestaw (`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`) tylko na moje polecenie.
- `npm run format`: formatowanie (oxfmt, nie Prettier).
- Kod bazy poza aplikacją (testy, pomiary): `better-sqlite3` jest pod Electrona, więc buduj Vite'em i uruchamiaj w Node Electrona (`ELECTRON_RUN_AS_NODE=1`), wzór: `scripts/check-transfer.mjs`.
- Zmiana w `src/main` wymaga restartu dev (ubij procesy na portach 9222 i 5173/5174, odpal dev ponownie); drugi start przy żyjącej instancji kończy się sam.
- Po uruchomieniu dev potwierdź, że aplikacja odpowiada na porcie 9222. Gdy padnie albo nie wstanie, pokaż ostatnie linie logu.

## Zasady pracy

- Zacznij od plików wskazanych przez mapę programu zamiast szerokiego przeszukiwania; niezależne odczyty i polecenia uruchamiaj w jednym przebiegu; poszerz zakres, gdy wynik może zmienić decyzję. Po zmianie sprawdź zmienione zachowanie i miejsca, które od niego zależą.
- Jedna sesja pisząca na folder, gałąź `redesign`. `main` służy wyłącznie do wydań; merge wymaga osobnego polecenia.
- Commit i push to dwa osobne polecenia (push po commicie); nigdy nie łącz ich w jedną domyślną czynność.
- Plany prowadź poza repozytorium; nie twórz ani nie aktualizuj ich w żadnym folderze repo (też w `docs/superpowers/`). Jeśli planu nie ma w kontekście, zapytaj o jego lokalizację.
- Nowa logika dostaje małe asercje w istniejącym `scripts/check-*.mjs` (zob. wyżej).
- Instalator buduj tylko do wydania lub gdy coś działa wyłącznie w spakowanym programie.

## Decyzje i skille

- Zapytaj przed zmianą zakresu, architektury, schematu danych, źródła danych, przypisania kolejki, gałęzi, merge, publikacji, instalacją zależności albo wyborem nowego pluginu. Nie zgaduj decyzji, która może zmienić dane lub publiczne repozytorium.
- `brainstorming` przed nową funkcją lub zmianą zachowania z niedomkniętymi wymaganiami. `writing-plans` przy planie wieloetapowym (plan zapisz poza repo). `executing-plans` dopiero po akceptacji planu. `codebase-design` przy projektowaniu interfejsu modułu.
- `riot-api-lcu-data-specialist` przy danych LCU, Riot API, mapowaniu payloadów, schemacie i score. `frontend-design`, `impeccable` lub `ui-ux-pro-max` przy projektowaniu i audycie interfejsu; `product-design` tylko przy zadaniu projektowym.
- `ponytail` stosuj, gdy jest aktywny albo proszę o najmniejszą kompletną zmianę. Żaden skill nie zmienia gałęzi, miejsca planu, zasad danych ani wymaganej zgody.
- Przy większej funkcji najpierw przepytaj mnie (okienka wyboru: A, B, C i „Inne”, pytania zgrupowane), a po akceptacji zaproponuj wykonanie w nowej sesji z promptem przekazania (`/przekazanie`).

## Filozofia

- Rozwiązuj zgłoszony problem. Bez refaktorów przy okazji; istniejący kod niezgodny z tymi zasadami zostaje, dopóki nie poproszę.
- Błąd zauważony po drodze: mały i w zakresie zadania napraw i napisz o tym; resztę tylko zgłoś. Poprawka nie może zepsuć programu.
- Przy błędzie napraw przyczynę we wspólnym kodzie, najmniejszym diffem, który załatwia ją w pełni, i sprawdź wszystkie miejsca, które go wołają. Bez zakomentowanego kodu.
- Przed usunięciem „martwego” kodu sprawdź wszystkie użycia, też w `scripts/` i kanałach IPC. Wydane migracje i obsługa starych formatów importu to nie martwy kod.
- Nie dodawaj sprawdzeń na wszelki wypadek; sprawdzaj dane z zewnątrz i to, co chroni przed utratą danych.
- Wspólną funkcję wydziel przy trzecim użyciu, a od razu, gdy logika musi działać wszędzie tak samo. Najpierw użyj istniejących funkcji i komponentów (np. `src/renderer/lib/format.ts`).
- Nowe ustawienie domyślnie zachowuje dotychczasowe działanie.
- Nie dodawaj nowych bibliotek bez pytania. Wyjątek: elementy shadcn i Tremor są mile widziane; gdy pasuje gotowy komponent (przełącznik, suwak, dialog, tabela, wykres), użyj go zamiast własnego. Dodawaj przez `npx shadcn@latest add <nazwa>` do `src/renderer/components/ui` i dostosuj do motywu.

## Ostrożnie

- Praca idzie na bazie deweloperskiej `data\matches.db`: to prawdziwe dane, części nie da się pobrać ponownie. Testy, które coś zmieniają, rób na kopii.
- Zainstalowany program ma własną bazę w `%APPDATA%\rift-records\data`; nie używaj jej, wolno ją tylko czytać do porównania baz.
- Hook `.claude/hooks/guard-data.mjs` blokuje zapisy w `data\` (poza `archiwum`), ale nie wyłapie każdego sposobu. Nie edytuj ani nie kopiuj danych z `data\`; kopię `matches.db` do testu (np. `%TEMP%\rr-bench\data\`) robię ja i usuwam po teście.
- Jeśli lokalnie skonfigurowano MCP SQLite dla `data\matches.db`, używaj go tylko do odczytu.
- Migracje startują same przy uruchomieniu; nowej nie odpalaj na prawdziwej bazie bez zgody.
- Przed usunięciem danych, publikacją na zewnątrz lub nadpisaniem historii gita zapytaj.
- Aplikację możesz restartować także w trakcie mojej gry.
- Repo jest publiczne: żadnych kluczy, danych z bazy ani Riot ID (cudzych i własnych) w commitach.

## Commity i PR

- Format commita: `typ — co się zmieniło`; typy: `feat`, `fix`, `chore`, `polish`, `docs`, `refactor`, `test`, `perf`, `revert`.
- Nie otwieraj PR-ów ani issue bez pytania.

## Wydania

- Tylko na polecenie, przez skill `/release`. Tag to `v` + wersja z `package.json`. Bez sekcji „Unreleased”; zrzuty ekranu tylko na prośbę.

## Pamięć Codexa

- Jeśli istnieje lokalny plik `.codex/memory/MEMORY.md`, przed większą pracą zapoznaj się z nim i plikami, do których odsyła. To archiwum kontekstu; aktualny stan potwierdź w kodzie i plikach projektu.

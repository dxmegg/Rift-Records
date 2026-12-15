# Rift Records

## Token & Test Discipline

- **Targeted reads:** Read only the line range (`offset`/`limit`) around the target symbol. Load a whole file only when strictly necessary.
- **Lean DB queries:** When inspecting SQLite, select specific columns and always use `LIMIT`. Never run `SELECT *` or dump `raw_gz`.
- **Ignore noise:** Skip `data/*.db`, `dist/`, `node_modules/`, lockfiles, screenshots, and HTML or image mockups unless the user names a specific file.
- **Minimal, consolidated tests:** Add only essential assertions for core behavior and edge cases to existing tests. Do not create new test files. Prefer compact table-driven cases to repetitive tests.
- **Verify once at the end:** Check the completed change using the scope in the Komendy section. Reuse the result when committing the same revision.
- **Terse handoff:** At the end of each stage, list the modified files and only the critical notes or next steps.

Aplikacja na Windows (Electron, React, TypeScript, better-sqlite3) trzymająca lokalnie historię meczów LoL i statystyki. Najważniejszy jest ARAM Mayhem. Repo jest publiczne.

# Język

- Rozmawiaj po polsku. Kod, komentarze, commity, CHANGELOG i README pisz po angielsku.

# Gdzie co jest

- Start with the [Rift Records program map](docs/program-map.md) to find the owning code, checks and detailed technical documentation.
- `src/main`: proces główny (`db/` baza i statystyki, `lcu/` klient League, `riot-api.ts`).
- `src/preload`, `src/shared/api.ts`: most IPC; nowa metoda wymaga zmian w obu i w `ipc-handlers.ts`.
- `src/renderer`: interfejs. `scripts/check-*.mjs`: testy.

# Komendy

- `npm run dev -- --remoteDebuggingPort 9222`: aplikacja deweloperska.
- Dobierz jedno sprawdzenie do rodzaju zmiany. Ta sama zasada obowiązuje przed commitem.
  - Przy zmianie wyglądu wystarczy sprawdzenie w devce przez port 9222.
  - Przy zmianie logiki wystarczy jeden celowany test, np. `node --no-warnings --test scripts/check-<obszar>.mjs`.
  - Pełny zestaw (`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`) uruchamiaj tylko na moje polecenie.
- `npm run format`: formatowanie (oxfmt, nie Prettier).
- Kod bazy poza aplikacją (testy, pomiary): `better-sqlite3` jest pod Electrona, więc buduj Vite'em i uruchamiaj w Node Electrona (`ELECTRON_RUN_AS_NODE=1`), wzór: `scripts/check-transfer.mjs`.
- Zmiana w `src/main` wymaga restartu dev (ubij procesy na portach 9222 i 5173/5174, odpal `npm run dev -- --remoteDebuggingPort 9222`); drugi start przy żyjącej instancji kończy się sam.
- Po uruchomieniu dev potwierdź, że aplikacja naprawdę działa (odpowiada na porcie 9222). Gdy padnie albo nie wstanie, pokaż ostatnie linie logu.

# Zasady pracy

- Zacznij od plików bezpośrednio związanych z zadaniem, wskazanych przez mapę programu,
  zamiast szerokiego przeszukiwania. Niezależne odczyty i polecenia uruchamiaj
  w jednym przebiegu. Poszerz zakres, gdy wynik może zmienić decyzję. Po zmianie
  sprawdź zmienione zachowanie i miejsca, które od niego zależą.

- **Główna sesja Kodowanie** pracuje w głównym checkoutcie na gałęzi `redesign`.
- **Codex** pracuje wyłącznie w worktree `%USERPROFILE%\.codex\worktrees\codex\MayhemRecords` na gałęzi `codex`. Nie zmieniaj gałęzi ani worktree samodzielnie. Jeśli bieżący checkout nie pasuje do roli sesji, zatrzymaj pracę i zapytaj.
- `main` służy wyłącznie do wydań i merge wymaga osobnego polecenia. Commit wykonuj tylko po osobnym poleceniu. Push wykonuj wyłącznie po osobnym poleceniu, po commicie. Nigdy nie łącz commita i pusha w jedną domyślną czynność.
- Nie dopisuj żadnego agenta jako współautora.
- Nowa logika dostaje małe asercje w istniejącym odpowiednim `scripts/check-*.mjs`. Nowego pliku testowego nie twórz bez decyzji użytkownika.
- Na czas pracy nad logiką w `queues.ts` i `filters.ts` wyłącz serwery MCP `shadcn` i `opgg` w `~/.codex/config.toml`, jeśli są tam aktywne. Przywróć ich poprzednie ustawienia przy etapie UI.
- Instalator buduj tylko do wydania.
- Plany prowadź poza publicznym repozytorium, w biurze użytkownika. Nie twórz ani nie aktualizuj planu w `data\Baza Planów\`, `docs/superpowers/` ani innym folderze repo. Jeśli planu nie ma w przekazanym kontekście, zapytaj o jego lokalizację lub przekaż potrzebę do biura.
- Pliki tymczasowe usuwaj od razu, gdy nie są potrzebne.
- Nie uruchamiaj podagentów ani dodatkowych sesji bez prośby.
- Mów wprost, czego nie sprawdziłeś i co się nie udało.

## Decyzje i skille

- Zapytaj przed zmianą zakresu, architektury, schematu danych, źródła danych, przypisania kolejki, gałęzi, merge, publikacji, instalacją zależności albo wyborem nowego pluginu. Nie zgaduj decyzji, która może zmienić dane lub publiczne repozytorium.
- `brainstorming` stosuj przed nową funkcją albo zmianą zachowania, gdy wymagania nie są domknięte. `writing-plans` stosuj przy planie wieloetapowym, ale zapisz plan w biurze zgodnie z poleceniem użytkownika.
- Przy większej funkcji najpierw przepytaj użytkownika (jedno pytanie naraz), a po akceptacji zaproponuj wykonanie w nowej sesji z promptem przekazania (`/przekazanie`).
- `executing-plans` stosuj dopiero po akceptacji planu, gdy implementację wykonujesz w bieżącej sesji.
- `codebase-design` stosuj przy projektowaniu interfejsu modułu, seamów i testowalnej odpowiedzialności.
- `riot-api-lcu-data-specialist` stosuj przy danych LCU, Riot API, mapowaniu payloadów, schemacie i score.
- `frontend-design`, `impeccable` lub `ui-ux-pro-max` stosuj przy projektowaniu i audycie interfejsu. `product-design` tylko przy zadaniu projektowym lub audycie produktu.
- `ponytail` stosuj, gdy jest aktywny albo użytkownik prosi o najmniejszą kompletną zmianę lub przegląd. Skill nie może zmienić gałęzi, miejsca planu, zasad danych ani wymaganej zgody.
- Skill wydania `release` uruchamiaj tylko na osobne polecenie wydania. Nie dodawaj pluginów ani skilli na zapas.

# Filozofia

- Rozwiązuj zgłoszony problem. Bez refaktorów przy okazji; istniejący kod niezgodny z tymi zasadami zostaje, dopóki nie poproszę.
- Błąd zauważony po drodze napraw i napisz, co naprawiłeś; poprawka nie może zepsuć programu. Gdy poprawka rusza dane w bazie lub więcej niż 3 pliki, najpierw zapytaj.
- Przy błędzie napraw przyczynę we wspólnym kodzie, najmniejszym diffem, który załatwia ją w pełni,
  i sprawdź wszystkie miejsca, które go wołają. Bez zakomentowanego kodu.
- Przed usunięciem "martwego" kodu sprawdź wszystkie użycia, też w `scripts/` i kanałach IPC. Wydane migracje i obsługa starych formatów importu to nie martwy kod.
- Nie dodawaj sprawdzeń na wszelki wypadek. Sprawdzaj dane z zewnątrz i to, co chroni przed utratą danych.
- Wspólną funkcję wydziel przy trzecim użyciu, a od razu, gdy logika musi działać wszędzie tak samo.
- Najpierw użyj istniejących funkcji i komponentów (np. `src/renderer/lib/format.ts`).
- Nowe ustawienie domyślnie zachowuje dotychczasowe działanie.
- Gdy prośbę da się zrozumieć na dwa sposoby, zapytaj przed zmianą.
- Nie dodawaj nowych bibliotek bez pytania; elementy shadcn i Tremor są dozwolone.
- Elementy shadcn i Tremor są mile widziane: gdy pasuje gotowy komponent (przełącznik, suwak, dialog, tabela, wykres itd.), użyj go zamiast pisać własny. Dodawaj przez `npx shadcn@latest add <nazwa>` do `src/renderer/components/ui` i dostosuj do motywu.

# TypeScript

- W nowym kodzie nie używaj `any`, `!`, `@ts-ignore` ani `as unknown as`. Istniejących miejsc nie przerabiaj bez prośby.

# IPC

- Zmieniając nazwę kanału, argumenty lub wynik, popraw i sprawdź obie strony: miejsce w procesie głównym i każde użycie w interfejsie.

# Baza

- Zmiana schematu: nowy `migrateToVN`, podbity `SCHEMA_VERSION`, aktualne `createTables`.
- Nie edytuj wydanych migracji.
- Pełny eksport przenosi wszystko, co dotyczy League of Legends: po imporcie na nowym komputerze są wszystkie mecze i dane o grze. Nowe takie dane dodaj do eksportu i importu w `db/transfer.ts`.
- Ustawienia zależne od komputera (start z Windows, foldery bazy i backupów itp.) po imporcie zostają domyślne.
- Starsze pliki eksportu muszą się dalej importować.
- Długa operacja pokazuje postęp i nie zamraża okna.
- Nowa funkcja, która usuwa lub przepisuje dane, najpierw proponuje backup.
- Nowe zapytanie do bazy sprawdź na kopii prawdziwej bazy, czy nie zacina programu.
- Po większej zmianie eksportu, importu lub schematu zrób próbę na kopii prawdziwej bazy.

# Dane (Riot API, LCU)

- Brak lub nowy klucz po patchu nie może wywracać importu.
- Brakującej wartości nie zastępuj po cichu zerem i nie nadpisuj nią dobrych danych.
- Nie wypisuj, nie zapisuj ani nie loguj tokenów, hasła lobby i `spectatorKey`.
- Statystyki danego trybu liczą tylko jego mecze (tryb Mayhem liczy Mayhem).
- W obrębie trybu remake'i, ukryte kolejki i konta licz wszędzie tak samo, wspólnymi filtrami.
- Zapisane mecze muszą być widoczne bez internetu i bez włączonego League.
- Nowe pobieranie danych o innych graczach tylko po uzgodnieniu.
- Dane bierz z klienta League i serwerów Riota, a grafiki i opisy z Data Dragon i CommunityDragon. Nowe źródło tylko po uzgodnieniu.
- Repo jest publiczne: żadnych kluczy, danych z bazy ani Riot ID (cudzych i własnych) w commitach.

# Interfejs

- Zmiany wyglądu (czcionka, kolory, odstępy) stosuj tylko do wskazanego panelu lub komponentu, w całej aplikacji tylko na polecenie. Gdy zakres jest niejasny, zapytaj. Po zmianie układu sprawdź wąskie i szerokie okno: kolumny równe, nic się nie rozsypuje.
- Mayhem to tryb główny i domyślny; nowe widoki projektuj przede wszystkim pod niego. Inne tryby mogą mieć inną kolorystykę.
- Widok pokazuje tylko dane, które mają sens w danym trybie (np. w Mayhem nie ma smoków ani baronów).
- Zmiana nie może zepsuć żadnego trybu, obecnego ani przyszłego. Kolory akcentów pozostają bez zmian do osobnej rewizji.
- W nowym kodzie kolory bierz ze wspólnych zmiennych motywu, nie wpisuj ich na sztywno. Tryb zmienia zmienne, a nie pojedyncze widoki.
- Kilka stałych opcji pokazuj jako przyciski (`FilterChip`), a długą lub rosnącą listę jako rozwijaną (`FilterSelect`).
- Ten sam rodzaj rzeczy wygląda wszędzie tak samo: panele, kafle, filtry i nagłówki buduj z istniejących komponentów (`Panel`, `StatCard`, `Tile`, `FilterChip`, `SplashHero`). Są dwa `Tile`: `components/Tile.tsx` i `components/trends/shared.tsx` (kafel z tytułem, `?` i `note`, używany w widokach Trends).
- Strony szczegółów mają wspólny układ jak czempion, item i augment. Gdy potrzebny jest nowy wygląd, najpierw zapytaj.
- Nie dodawaj skrótów klawiszowych bez prośby. Istniejącą obsługę klawiszem Tab zachowaj.
- Nowy widok ma stan ładowania, pusty i błędu (np. `EmptyState`).
- Przy procentach pokazuj liczbę gier.
- Teksty w interfejsie pisz po angielsku.
- Zmiany widoków sprawdź w działającej aplikacji przez port 9222. Weryfikuję je też sam, chyba że stwierdzę inaczej: napisz mi, co i gdzie obejrzeć.
- Przy większej zmianie widoku najpierw zapisz krótką listę, co ma być widać (dane, zakresy, ile przewijania), i poczekaj na akceptację.
- Przed „gotowe” sprawdź: każda liczba w widoku z zakresem dat go respektuje, etykiety nie są obcięte w wąskim oknie, hover pokazuje pełne dane.

# Bezpieczeństwo

- Interfejs dostaje dane tylko przez `preload`.
- Nie osłabiaj zabezpieczeń ani CSP bez pytania.

# Zakazane w nowym kodzie

- `catch` połykający błąd bez komentarza, dlaczego to bezpieczne.
- Pollowanie, gdy źródło daje niezawodne zdarzenia. Istniejącego pollowania LCU nie przerabiaj bez prośby.

# Commity i PR

- Format commita: `typ — co się zmieniło`; typy: `feat`, `fix`, `chore`, `polish`, `docs`, `refactor`, `test`, `perf`, `revert`.
- Nie otwieraj PR-ów ani issue bez pytania.

# Ostrożnie

- Pracujemy na bazie wersji deweloperskiej: `data\matches.db`. To prawdziwe dane, części nie da
  się pobrać ponownie. Testy, które coś zmieniają, rób na kopii.
- Zainstalowany program (z releases) ma własną bazę w `%APPDATA%\rift-records\data`. Nie używaj
  jej; wolno ją tylko czytać, gdy trzeba porównać bazy.
- Hook Codex blokuje zapisy poleceniami powłoki w `data\`, ale nie przechwytuje bezpośrednich edycji plików. Nie edytuj ani nie kopiuj danych z `data\`; kopię `matches.db` do testu (np. `%TEMP%\rr-bench\data\`) robi użytkownik i usuwa ją po teście.
- Jeśli lokalnie skonfigurowano MCP SQLite dla `data\matches.db`, używaj go tylko do odczytu.
- Migracje startują same przy uruchomieniu; nowej nie odpalaj na prawdziwej bazie bez zgody.
- Przed usunięciem danych, publikacją na zewnątrz lub nadpisaniem historii gita zapytaj.
- Użytkownik często gra: nie steruj myszą ani klawiaturą. Aplikację możesz restartować także w trakcie gry.

# Wydania

- Tylko na polecenie, przez skill `/release`. Tag to `v` + wersja z `package.json`.
- Bez sekcji "Unreleased"; zrzuty ekranu tylko na prośbę.

## Zmigrowana pamięć Claude

Jeśli istnieje lokalny plik `.codex/memory/MEMORY.md`, przed większą pracą zapoznaj się z nim i plikami, do których odsyła. To archiwum kontekstu projektu; aktualny stan zawsze potwierdź w kodzie i plikach projektu.

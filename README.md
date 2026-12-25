# Co na obiad

Planowanie obiadów i wspólna lista zakupów. Aplikacja PWA: działa w przeglądarce, na telefonie i bez internetu.

## Co jest w tej wersji (PoC)

- lista zakupów z działami sklepu, odhaczaniem, edycją i cofaniem usunięcia,
- instalacja na telefonie i praca offline,
- wspólna lista kilku osób przez jeden plik na Google Drive.

Ekrany Plan, Dania i Zapasy są na razie puste.

## Uruchomienie na GitHub Pages

1. W repozytorium: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Wypchnij zmiany na `main` albo uruchom ręcznie **Actions → Publikacja na GitHub Pages → Run workflow**.

Adres: `https://<konto>.github.io/co-na-obiad/`. Bez konfiguracji Google aplikacja działa, ale lista jest tylko w jednym telefonie.

## Włączenie wspólnej listy (Google Cloud)

W [Google Cloud Console](https://console.cloud.google.com/):

1. Utwórz projekt, np. „Co na obiad”.
2. **APIs & Services → Library**: włącz **Google Drive API** i **Google Picker API**.
3. **Google Auth Platform**: podaj nazwę aplikacji i e-mail, typ odbiorców **External**. W **Audience → Test users** dodaj adresy Google wszystkich domowników.
4. **Clients → Create client → Web application**. W **Authorized JavaScript origins** dodaj `https://<konto>.github.io` (bez nazwy repozytorium i bez ukośnika na końcu). Skopiuj **Client ID**. Client secret nie jest potrzebny.
5. **APIs & Services → Credentials → Create credentials → API key**. Ogranicz klucz do witryny `https://<konto>.github.io/*` i do Google Picker API.

W repozytorium na GitHubie, **Settings → Secrets and variables → Actions → Variables**, dodaj:

| Nazwa | Wartość |
|---|---|
| `GOOGLE_CLIENT_ID` | Client ID z kroku 4 |
| `GOOGLE_API_KEY` | klucz z kroku 5 |

Potem uruchom publikację jeszcze raz. Obie wartości trafiają do kodu strony i są widoczne dla każdego. Przed użyciem na innych stronach chronią je ograniczenia z kroków 4 i 5.

## Próba na dwóch telefonach

1. Telefon A: **Udostępnij → Utwórz wspólną listę**, potem udostępnij plik na Dysku drugiej osobie jako „Edytujący” i wyślij jej link.
2. Telefon B: otwórz link i wybierz **Dołącz do listy**.
3. Dodaj produkt na A i odhacz go na B.
4. Włącz na B tryb samolotowy, odhacz coś, wyłącz go i sprawdź A.
5. Zainstaluj aplikację na ekranie początkowym i powtórz logowanie. Na iPhonie zainstalowana aplikacja może mieć osobne dane niż Safari, więc trzeba ją wtedy połączyć od nowa przyciskiem **Wybierz udostępniony plik**.

## Jak działa synchronizacja

Każdy telefon ma pełną kopię danych (IndexedDB). Wymiana to: pobranie pliku, połączenie rekord po rekordzie (wygrywa nowsza zmiana) i odesłanie wyniku. Gdy dwa telefony zapiszą plik jednocześnie, nadpisana zmiana jest nadal w telefonie i wraca do pliku przy następnej wymianie. Pliku uszkodzonego, obcego lub z nowszej wersji aplikacja nie nadpisuje.

Dostęp do Google wygasa po krótkim czasie. Odnawia go dotknięcie **Połącz z Google**. Token leży w pamięci przeglądarki wspólnej dla wszystkich stron na `<konto>.github.io`.

## Praca nad kodem

```
npm install
npm run dev        # http://localhost:5173/co-na-obiad/
npm test           # testy łączenia zmian
npm run test:e2e   # dwa „telefony” z udawanym Dyskiem, wymaga Chrome
```

Lokalnie identyfikatory Google podaje się w `.env.local` jako `VITE_GOOGLE_CLIENT_ID` i `VITE_GOOGLE_API_KEY`, a `http://localhost:5173` trzeba dopisać do Authorized JavaScript origins.

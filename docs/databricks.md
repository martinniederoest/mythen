# Mythen auf Azure Databricks

Stand 16.12.2026. Mythen läuft dort als **Databricks App** mit **Lakebase** (verwaltetes Postgres) als Datenbank.
Es ist derselbe Code wie auf agadi.ch: Drei Einstellungen schalten auf Databricks um.

| Einstellung | agadi.ch / PC / Mac mini | Databricks |
|---|---|---|
| `MYTHEN_DB_BACKEND` | `sqlite` (Standard, Datei `/data/mythen.db`) | `postgres` (Lakebase, Verbindung aus `PGHOST` usw.) |
| `MYTHEN_AUTH` | `local` (eigene Passwörter) | `databricks` (Entra-SSO über den Databricks-Proxy, Header `X-Forwarded-Email`) |
| Sicherungen | App sichert selbst nach `/data/backups` | Lakebase (Point-in-Time-Restore, Branches); App-Sicherungen aus |

Ausgerollt wird aus GitHub: `databricks.yml` (Bundle) und `.github/workflows/databricks.yml`.

- Nach jedem grünen CI-Lauf auf `main` geht der Stand automatisch in die **Testumgebung** (App `mythen-test`, roter
  Balken, eigener Lakebase-Branch `test`).
- In die **Produktion** (App `mythen`) nur von Hand: GitHub → Actions → **Databricks** → *Run workflow* → Ziel `prod`.
- Das CI prüft jeden Stand auch gegen Postgres (Job `test-postgres`, Python 3.11 wie auf Databricks).

## Was die App auf Databricks anders macht

- **Anmeldung:** Wer die App öffnen darf, regelt Databricks (Recht `CAN USE` für eine Entra-Gruppe). Mythen liest die
  E-Mail aus dem Header und legt das Konto beim ersten Besuch an, zunächst ohne Mandant. Rollen je Mandant vergeben
  Admins wie gewohnt. Wer in `MYTHEN_SYSTEM_ADMINS` steht, wird Systemadmin. Passwörter, Einmalpasswörter,
  «Abmelden» und «Passwort zurücksetzen» gibt es nicht mehr; Sperren geht weiterhin.
  Der Modus startet nur innerhalb einer Databricks App (`DATABRICKS_APP_NAME`), weil die Header sonst fälschbar wären.
- **Datenbank:** Tabellen im Schema `mythen`. Gross/klein bei Benutzer- und Mandantennamen zählt wie bisher nicht
  (ICU-Kollation `nocase`). Das Passwort ist ein Lakebase-Token, das jede neue Verbindung frisch holt (gilt 1 Stunde).
- **Sicherungen:** Menü *Sicherungen* zeigt den Hinweis auf Lakebase und das Formular für die Datenübernahme.

## Einmalige Einrichtung

Braucht jemanden mit Admin-Rechten im Azure-Databricks-Workspace und in der Databricks-Account-Konsole.

### 1. Lakebase (Workspace → Lakebase / Postgres)

1. Projekt **`mythen`** anlegen (Autoscaling, Postgres 17, Region wie der Workspace).
2. Im Branch **`production`** eine Datenbank **`mythen`** anlegen. Notieren: die **Datenbank-ID** (`db-…`) und die
   **Endpunkt-ID** des Lese-Schreib-Endpunkts (oft `primary`).
3. Vom Branch `production` einen Branch **`test`** abzweigen (für die Testumgebung). Datenbank- und Endpunkt-ID
   müssen dort gleich heissen; sonst die Variablen in `databricks.yml` je Ziel anpassen.

### 2. Service Principal für GitHub (Account-Konsole)

1. Service Principal **`mythen-github`** anlegen und dem Workspace zuweisen (Recht, Apps anzulegen; `CAN MANAGE`
   auf das Lakebase-Projekt).
2. Federation Policy für GitHub Actions eintragen, je Ziel eine:
   - Issuer: `https://token.actions.githubusercontent.com`
   - Subject: `repo:martinniederoest@313526301/mythen@1324319640:environment:databricks-test` bzw.
     `…:environment:databricks-prod` (Repos ab 15.07.2026 haben dieses Format mit IDs; schlägt die Anmeldung fehl,
     zeigt der Workflow-Log den tatsächlichen `sub`).
   - Audience: leer lassen (= Account-ID).
3. Die **Application ID** des Service Principals notieren.

Anleitung von Microsoft:
[Workload Identity Federation für GitHub Actions](https://learn.microsoft.com/azure/databricks/dev-tools/auth/provider-github).

### 3. GitHub (Repo mythen → Settings)

1. *Environments*: `databricks-test` und `databricks-prod` anlegen. Bei `databricks-prod` unter *Required reviewers*
   Martin eintragen – dann wartet jedes Ausrollen in die Produktion auf deine Freigabe.
2. *Secrets and variables → Actions → Variables* (keine Secrets nötig):

| Variable | Beispiel |
|---|---|
| `DATABRICKS_HOST` | `https://adb-1234567890123456.7.azuredatabricks.net` |
| `DATABRICKS_CLIENT_ID` | Application ID von `mythen-github` |
| `MYTHEN_SYSTEM_ADMINS` | `martin@firma.ch, christian@firma.ch` |
| `MYTHEN_USER_GROUP` | `EA-Architektur` |
| `LAKEBASE_PROJECT` | `mythen` (Standard) |
| `LAKEBASE_DATABASE` | `db-xxxx-yyyyyyyy` |
| `LAKEBASE_ENDPOINT` | `primary` (Standard) |

Sobald `DATABRICKS_HOST` gesetzt ist, rollt der nächste Merge auf `main` in die Testumgebung aus.

## Daten von agadi.ch übernehmen (einmal, beim Umzug)

1. Auf agadi.ch eine frische Sicherung machen und auf den PC holen (PowerShell, `scp` statt `>`, damit die Datei
   nicht verändert wird):
   ```powershell
   ssh deploy@62.238.120.22 'cd ~/agadi-app && f=$(docker compose exec -T mythen python -m app.cli backup | sed -n "s/^Gesichert: //p") && docker compose cp "mythen:$f" ~/mythen-umzug.db'
   scp deploy@62.238.120.22:mythen-umzug.db .
   ```
2. In Databricks die **Produktion** öffnen (du bist dank `MYTHEN_SYSTEM_ADMINS` Systemadmin) → *System* →
   *Sicherungen* → **Daten aus einer Mythen-Sicherung übernehmen**.
3. Datei `mythen-umzug.db` wählen und die Benutzernamen auf E-Mail-Adressen umstellen, eine Zeile je Konto:
   ```
   martin=martin@firma.ch
   christian=christian@firma.ch
   ```
4. *Sicherung übernehmen*. Mandanten, Konten, Rollen, Daten, Verlauf, Protokoll und Szenarien sind danach da.

Die Übernahme geht nur, solange in der Databricks-Datenbank noch nichts erfasst wurde. Danach lehnt die App sie ab
(409). Für die Testumgebung: Branch `test` neu von `production` abzweigen, dann hat sie dieselben Daten.
Alternative ohne Browser (z. B. aus einem Notebook-Terminal mit Lakebase-Zugang):
`python -m app.cli import-sqlite mythen-umzug.db zuordnung.txt`.

## Lokal gegen Postgres testen

```bash
MYTHEN_TEST_PG_DSN="host=localhost user=postgres password=postgres dbname=mythen" python -m pytest -q
```

# Betrieb

## agadi.ch/mythen

Läuft als Container `mythen` auf dem Agadi-Server (Hetzner), eingebunden über das Repo `agadi-app`
(`docker-compose.prod.yml`, `Caddyfile`, `deploy/mythen-deploy.sh`, Abschnitt «MythenApp» in dessen `docs/betrieb.md`).

Ablauf einer Änderung: Branch → Pull Request → Tests grün → Merge auf `main` → GitHub baut das Image
`ghcr.io/martinniederoest/mythen:<commit>` und `:latest` → Job `deploy` ruft per eingeschränktem SSH-Schlüssel
`~/bin/mythen-deploy <commit>` auf → Healthcheck, sonst Rücksprung auf das vorherige Image.

Solange die Secrets `MYTHEN_DEPLOY_SSH_KEY`, `MYTHEN_DEPLOY_HOST` und `MYTHEN_DEPLOY_KNOWN_HOSTS` fehlen, baut die CI
nur das Image und überspringt das Ausrollen.

## Testumgebung agadi.ch/mythen-test (seit 11.12.2026)

Jeder Pull Request aus diesem Repo wird nach grünen Tests in die Testumgebung ausgerollt (Job `deploy-test`,
`~/bin/mythen-deploy test <commit>`), bevor er gemergt wird. Dort lässt er sich mit echten Daten ausprobieren.

- Eigener Container `mythen-test` mit eigener Datenbank; ein roter Balken «TESTUMGEBUNG» steht oben auf jeder Seite
  (Umgebungsvariable `MYTHEN_ENV_LABEL`). Änderungen dort gehen nie ins echte Mythen.
- Beim allerersten Start bekommt sie eine Kopie der echten Daten inkl. Konten (gleiche Anmeldung wie im echten Mythen).
  Frische Kopie: `ssh deploy@<server> 'SSH_ORIGINAL_COMMAND=test-refresh ~/bin/mythen-deploy'`.
- Es gibt nur eine Testumgebung: laufen zwei Pull Requests gleichzeitig, zeigt sie den zuletzt ausgerollten.
- Pull Requests aus Forks werden weder gebaut noch ausgerollt.

### Freigabe-Knopf «Auf Produktion übernehmen» (seit 11.12.2026)

Systemadmins sehen im roten Balken der Testumgebung den Knopf. Er startet den Ablauf `.github/workflows/freigabe.yml`
mit dem Commit, den die Testumgebung zeigt. Der Ablauf läuft mit dem Code von `main` und prüft selbst:

1. Ein offener Pull Request aus diesem Repo hat genau diesen Stand (kein neuerer Push, `main` nicht weitergelaufen).
2. `test`, `e2e` und `deploy-test` sind grün; der Pull Request lässt sich mergen.

Dann merged er (Commit-Text nennt, wer freigegeben hat) und startet die CI auf `main`, die wie immer ausrollt.
Lehnt er ab, steht der Grund in GitHub unter Actions → Freigabe. In der App steht der Klick im Protokoll
(`release_requested`).

Der Token `MYTHEN_RELEASE_TOKEN` liegt nur im Container `mythen-test` und darf nur Abläufe starten (fine-grained,
nur Repo mythen, «Actions: Read and write»), nicht mergen und keinen Code lesen. Den Commit kennt das Image aus dem
Build (`MYTHEN_COMMIT`). Fehlt eines davon, zeigt der Balken «Freigabe nicht möglich» mit Grund.

### Einmalige Einrichtung (Reihenfolge)

1. Repo `mythen`: erster Push auf `main` → CI baut das Image.
2. Server (als `deploy`): `docker login ghcr.io -u martinniederoest` mit einem Token nur für `read:packages`,
   dann `docker pull ghcr.io/martinniederoest/mythen:latest`.
3. PR in `agadi-app` mergen (Dienst `mythen` + Caddy-Weiterleitung) → normaler Agadi-Deploy.
4. Ersten Admin anlegen: `ssh deploy@<server> 'cd ~/agadi-app && docker compose exec -T mythen python -m app.cli create-admin martin'`
5. Optional automatisches Ausrollen: Schlüssel + forced command wie in `agadi-app/docs/betrieb.md` beschrieben.

### Einstellungen (Umgebungsvariablen)

| Variable | Standard | Bedeutung |
|---|---|---|
| `MYTHEN_DB` | `data/mythen.db` (Docker: `/data/mythen.db`) | SQLite-Datei |
| `MYTHEN_BASE_PATH` | leer | Pfad hinter dem Proxy, z. B. `/mythen`; begrenzt das Anmelde-Cookie darauf |
| `MYTHEN_COOKIE_SECURE` | `true` | Cookie nur über HTTPS; lokal ohne HTTPS `false` |
| `MYTHEN_RELEASE_TOKEN` | leer | Nur Testumgebung: Token für den Freigabe-Knopf (nur Abläufe starten) |
| `MYTHEN_COMMIT` | vom Build | Commit des Images (CI setzt ihn), für den Freigabe-Knopf |
| `MYTHEN_ENV_LABEL` | leer | Name der Umgebung, z. B. `TESTUMGEBUNG`: roter Balken oben, steht auch in `/healthz` |
| `MYTHEN_SESSION_DAYS` | `14` | Dauer einer Anmeldung |
| `MYTHEN_MAX_UPLOAD_MB` | `10` | Grösste Excel-Datei |

## Mac mini

Der Mac mini läuft zurzeit nicht. Sobald er wieder läuft, zwei Varianten:

**A – wie die übrigen Apps im app-launcher (ohne Docker):**

```bash
cd ~/github && git clone git@github.com:martinniederoest/mythen.git
cd mythen && ./scripts/start-local.sh create-admin martin
./scripts/start-local.sh            # http://localhost:8642
```

Im `app-launcher` den Eintrag `mythenapp` auf `~/github/mythen/scripts/start-local.sh` umstellen (Port 8642 bleibt).

**B – mit Docker:** `docker compose up -d` im Repo-Ordner (gleiches Image wie agadi.ch).

Die Daten auf dem Mac mini sind getrennt von agadi.ch. Übertragen: auf der einen Seite *Excel → Aktuelle Daten als
Excel*, auf der anderen hochladen.

## Gleichzeitig arbeiten und Updates (seit 11.12.2026)

- **Mehrere Personen gleichzeitig:** Speichert jemand auf einem älteren Stand, führt der Server die Änderungen Feld
  für Feld mit dem aktuellen Stand zusammen (Grundlage: die letzten 50 Stände im Verlauf). Nur wenn zwei dasselbe Feld
  desselben Objekts ändern, gilt die zuletzt gespeicherte Eingabe; die App zeigt beide Werte, der andere Stand bleibt
  im Verlauf. Offene Browser fragen alle 30 Sekunden nach und übernehmen fremde Änderungen («… hat Änderungen
  gespeichert – Ansicht aktualisieren»), ohne ein offenes Formular zu stören.
- **Updates im laufenden Betrieb:** Während des Neustarts (einige Sekunden) wiederholt der Browser das Speichern
  selbst (2 s, 4 s … bis 30 s) und meldet erst nach einer Minute einen Fehler; die Änderungen bleiben im Browser.
  Anmeldungen bleiben über ein Update erhalten (in der Datenbank). Läuft neuer Code, zeigt jeder offene Browser
  «Eine neue Version der App ist da» (Kennung `build` in `/healthz`).

## Sicherungen

Die App sichert sich selbst, mit der SQLite-Backup-Funktion (vollständig auch im laufenden Betrieb), in den Ordner
`backups/` neben der Datenbank (Docker: `/data/backups` im Volume, PC: `data\backups`):

| Art | Wann | Aufbewahrt |
|---|---|---|
| `taeglich` | jede Nacht ab 01:00 UTC (bzw. beim nächsten Start) | 14 |
| `woechentlich` | sonntags | 8 |
| `vor-update` | beim Start mit neuem Code, **bevor** die Datenbank angepasst wird | 10 |
| `manuell` | System › Sicherungen › «Jetzt sichern» oder `python -m app.cli backup` | 10 |
| `vor-wiederherstellung` | automatisch vor jedem Zurückspielen | 10 |

Ansehen: System › *Sicherungen* (nur Systemadmins) oder `python -m app.cli list-backups`.
Herunterladen und Zurückspielen gibt es bewusst nicht im Browser (eine Sicherung enthält alle Konten).

**Zurückspielen** (der aktuelle Stand wird vorher selbst gesichert; die App kann dabei weiterlaufen):

```bash
ssh deploy@<server>
cd ~/agadi-app
docker compose exec -T mythen python -m app.cli list-backups
docker compose exec -T mythen python -m app.cli restore mythen-taeglich-2026-12-12.db
```

Danach die Benutzer die Seite neu laden lassen. Einzelne Mandanten lassen sich feiner über *Verlauf & Protokoll*
(letzte 50 Stände je Mandant) zurückholen.

Die Sicherungen liegen auf demselben Server. Eine Kopie ausser Haus (z. B. Hetzner Storage Box) ist der nächste
Schritt (Paket D/E).

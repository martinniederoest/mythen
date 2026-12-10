# Betrieb

## agadi.ch/mythen

Läuft als Container `mythen` auf dem Agadi-Server (Hetzner), eingebunden über das Repo `agadi-app`
(`docker-compose.prod.yml`, `Caddyfile`, `deploy/mythen-deploy.sh`, Abschnitt «MythenApp» in dessen `docs/betrieb.md`).

Ablauf einer Änderung: Branch → Pull Request → Tests grün → Merge auf `main` → GitHub baut das Image
`ghcr.io/martinniederoest/mythen:<commit>` und `:latest` → Job `deploy` ruft per eingeschränktem SSH-Schlüssel
`~/bin/mythen-deploy <commit>` auf → Healthcheck, sonst Rücksprung auf das vorherige Image.

Solange die Secrets `MYTHEN_DEPLOY_SSH_KEY`, `MYTHEN_DEPLOY_HOST` und `MYTHEN_DEPLOY_KNOWN_HOSTS` fehlen, baut die CI
nur das Image und überspringt das Ausrollen.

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

## Backup

Die ganze App steckt in einer Datei (`mythen.db`). Sichern im laufenden Betrieb mit der SQLite-Backup-Funktion (siehe
`agadi-app/docs/betrieb.md`). Zusätzlich hält die App die letzten 50 Datenstände (Admin → Verlauf & Protokoll).

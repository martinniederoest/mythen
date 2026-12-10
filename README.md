# MythenApp – EA Manager

Werkzeug für Enterprise- und Domänen-Architektur: Capability Map, Applikationen, Projekte, Epics, Roadmap,
Zielbild, TIME-Matrix, Kritikalität, Redundanz, Obsoleszenz, Risiken, Abhängigkeiten, Kosten, Vendoren.

Hervorgegangen aus [mythenapp](https://github.com/martinniederoest/mythenapp) (Stand `28b93cd`, rein im Browser mit
localStorage). Neu:

- **Server mit gemeinsamer Datenbank** (SQLite) statt Browser-Speicher – alle sehen dieselben Daten.
- **Benutzerverwaltung** mit Rollen: *Admin* (alles inkl. Benutzer, Verlauf), *Bearbeiter* (Daten ändern, Excel
  hochladen), *Leser* (nur ansehen). Neue Konten bekommen ein Einmalpasswort, das bei der ersten Anmeldung geändert
  werden muss. Fehlversuche werden gebremst (5 je 15 Minuten).
- **Excel:** leere Vorlage (mit Anleitung und Auswahllisten) und aktuelle Daten herunterladen; ausgefüllte Datei
  hochladen → die App prüft alles und zeigt Fehler mit Blatt und Zeile → *Übernehmen* ersetzt die Daten.
- **Verlauf:** die letzten 50 Datenstände bleiben erhalten und lassen sich wiederherstellen; Protokoll aller
  Anmeldungen und Änderungen.
- Gleichzeitige Änderungen werden erkannt (Versionsnummer), nichts wird still überschrieben.

## Wo sie läuft

| Ort | Adresse | Wie |
|---|---|---|
| agadi.ch | https://agadi.ch/mythen | Container `mythen` im Agadi-Server, siehe [docs/betrieb.md](docs/betrieb.md) |
| Mac mini | http://localhost:8642 | `docker compose up -d` oder `./scripts/start-local.sh` |

## Lokal starten

```bash
./scripts/start-local.sh create-admin martin   # zeigt ein Einmalpasswort
./scripts/start-local.sh                       # http://localhost:8642
```

Tests: `python -m pytest -q` (nach `pip install -r requirements.txt -r requirements-dev.txt`).

## Aufbau

- `app/` – FastAPI-Server: `main.py` (API), `auth.py` (Konten, Sitzungen), `excel.py` (Import/Export), `db.py`, `cli.py`
- `web/` – Browser-App (Vanilla JS, ohne Build). `js/store.js` hält die Daten und speichert über `api/data`.
- `tests/` – API-, Rechte- und Excel-Tests.
- Docker-Image: `ghcr.io/martinniederoest/mythen`, gebaut von `.github/workflows/ci.yml`.
